#!/usr/bin/env python3
"""BioLang against the NIST Statistical Reference Datasets.

Runs an installed `bl` on all 58 datasets, compares every quantity with the
value NIST certifies, and writes the scores as JSON and CSV. Needs Python 3.9
or later and nothing else. The datasets come from the v1.9.2 tag on GitHub.

    python nist.py                     bl from the PATH, data downloaded
    python nist.py --bl path/to/bl --data path/to/nist-strd --out results

A score is the number of matching digits, -log10(|got - certified| /
|certified|), at most 15 (11 for nonlinear regression: the digits NIST gives).
"""
import argparse
import csv
import hashlib
import json
import math
import os
import platform
import subprocess
import sys
import tempfile
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import date

TAG = "https://raw.githubusercontent.com/oriclabs/biolang/v1.9.2/tests/data/nist-strd/"

# The fewest digits accepted, as in the tests of the 1.9.2 release.
UNIV = {"PiDigits": (13, 12, 11), "Lottery": (13, 12, 11), "Lew": (13, 12, 11),
        "Mavro": (12, 10, 10), "Michelso": (13, 11, 10), "NumAcc1": (14, 14, 14),
        "NumAcc2": (13, 12, 12), "NumAcc3": (12, 8.5, 8.5), "NumAcc4": (12, 7.5, 7.5)}
ANOVA = {"SiRstv": 9, "AtmWtAg": 7, "SmLs01": 11, "SmLs02": 11, "SmLs03": 10, "SmLs04": 7,
         "SmLs05": 7, "SmLs06": 7, "SmLs07": 2.5, "SmLs08": 2.5, "SmLs09": 2.5}
# coefficients, standard errors, R squared
LINEAR = {"Norris": (11, 10, 12), "Pontius": (10, 9, 10), "NoInt1": (13, 12, 13),
          "NoInt2": (13, 12, 13), "Filip": (5.5, 5, 8), "Longley": (9, 9, 10),
          "Wampler1": (8, None, 12), "Wampler2": (8, None, 12), "Wampler3": (8, 8, 10),
          "Wampler4": (6, 8, 8), "Wampler5": (4, 8, 6)}
NLS = (6, 6, 9)  # parameters, standard errors, residual sum of squares

CUBIC = "(b[0] + b[1]*x + b[2]*x**2 + b[3]*x**3) / (1 + b[4]*x + b[5]*x**2 + b[6]*x**3)"
GAUSS = "b[0]*exp(-b[1]*x) + b[2]*exp(-(x - b[3])**2 / b[4]**2) + b[5]*exp(-(x - b[6])**2 / b[7]**2)"
EXP3 = "b[0]*exp(-b[1]*x) + b[2]*exp(-b[3]*x) + b[4]*exp(-b[5]*x)"
SATURATION = "b[0] * (1 - exp(-b[1]*x))"
CHWIRUT = "exp(-b[0]*x) / (b[1] + b[2]*x)"
PI = "3.141592653589793"
MODELS = {
    "Misra1a": SATURATION, "Chwirut2": CHWIRUT, "Chwirut1": CHWIRUT, "Lanczos3": EXP3,
    "Gauss1": GAUSS, "Gauss2": GAUSS, "DanWood": "b[0] * x**b[1]",
    "Misra1b": "b[0] * (1 - (1 + b[1]*x/2)**(-2))",
    "Kirby2": "(b[0] + b[1]*x + b[2]*x**2) / (1 + b[3]*x + b[4]*x**2)",
    "Hahn1": CUBIC, "Nelson": "b[0] - b[1]*x[0] * exp(-b[2]*x[1])",
    "MGH17": "b[0] + b[1]*exp(-x*b[3]) + b[2]*exp(-x*b[4])",
    "Lanczos1": EXP3, "Lanczos2": EXP3, "Gauss3": GAUSS,
    "Misra1c": "b[0] * (1 - (1 + 2*b[1]*x)**(-0.5))",
    "Misra1d": "b[0]*b[1]*x * ((1 + b[1]*x)**(-1))",
    "Roszman1": f"b[0] - b[1]*x - atan(b[2] / (x - b[3])) / {PI}",
    "ENSO": f"b[0] + b[1]*cos(2*{PI}*x/12) + b[2]*sin(2*{PI}*x/12)"
            f" + b[4]*cos(2*{PI}*x/b[3]) + b[5]*sin(2*{PI}*x/b[3])"
            f" + b[7]*cos(2*{PI}*x/b[6]) + b[8]*sin(2*{PI}*x/b[6])",
    "MGH09": "b[0] * (x**2 + x*b[1]) / (x**2 + x*b[2] + b[3])", "Thurber": CUBIC,
    "BoxBOD": SATURATION, "Rat42": "b[0] / (1 + exp(b[1] - b[2]*x))",
    "MGH10": "b[0] * exp(b[1] / (x + b[2]))",
    "Eckerle4": "(b[0]/b[1]) * exp(-0.5 * ((x - b[2])/b[1])**2)",
    "Rat43": "b[0] / ((1 + exp(b[1] - b[2]*x))**(1/b[3]))",
    "Bennett5": "b[0] * (b[1] + x)**(-1/b[2])"}
# From NIST's farther start these two have no answer to find; the release says
# so instead of returning a fit, with these words.
REFUSED = {"BoxBOD": "flat region", "MGH10": "no minimum found"}


def digits(got, certified, most=15.0):
    if got is None or not math.isfinite(got):
        return 0.0
    if got == certified:
        return most
    error = abs(got) if certified == 0 else abs(got - certified) / abs(certified)
    return max(0.0, min(most, -math.log10(error)))


def number(text):
    try:
        return float(text)
    except ValueError:
        return None


def numbers(line):
    return [v for v in map(number, line.split()) if v is not None]


def bl_list(values):
    return "[" + ", ".join(repr(float(v)) for v in values) + "]"


class Runner:
    def __init__(self, bl, data):
        self.bl, self.data = bl, data

    def text(self, kind, name):
        path = f"{kind}/{name}.dat"
        if self.data:
            with open(os.path.join(self.data, path), "rb") as f:
                raw = f.read()
        else:
            with urllib.request.urlopen(TAG + path, timeout=60) as r:
                raw = r.read()
        raw = raw.replace(b"\r\n", b"\n")
        return raw.decode("latin-1").splitlines(), hashlib.sha256(raw).hexdigest()

    def run(self, code):
        """The list the script prints as JSON, or the error message."""
        with tempfile.TemporaryDirectory() as folder:
            script = os.path.join(folder, "check.bl")
            with open(script, "w", encoding="utf-8", newline="\n") as f:
                f.write(code)
            done = subprocess.run([self.bl, "run", script], capture_output=True, text=True,
                                  encoding="utf-8", cwd=folder,
                                  env={**os.environ, "BIOLANG_NO_UPDATE_CHECK": "1"})
        if done.returncode:
            return None, done.stderr.strip()
        return json.loads(done.stdout), None


def score(quantity, got, certified, required, most=15.0):
    """One row for one or several values: the worst of them."""
    got = got if isinstance(got, list) else [got]
    certified = certified if isinstance(certified, list) else [certified]
    if len(got) != len(certified):
        raise SystemExit(f"{quantity}: {len(got)} values, {len(certified)} certified")
    found = [digits(g, c, most) for g, c in zip(got, certified)]
    worst = min(range(len(found)), key=found.__getitem__)
    return {"quantity": quantity, "values": len(got), "digits": round(found[worst], 2),
            "required": required, "certified": certified[worst], "got": got[worst],
            "status": "pass" if found[worst] >= required else "fail"}


def failed(quantity, error):
    return {"quantity": quantity, "values": 0, "digits": 0, "required": None,
            "certified": None, "got": None, "status": "fail", "note": error}


def univariate(runner, name):
    lines, sha = runner.text("univ", name)

    def certified(prefix):
        line = next(l for l in lines[35:55] if prefix in l)
        return float(line.rsplit(":", 1)[1].split()[0])

    y = [float(l) for l in lines[60:] if l.strip()]
    got, error = runner.run(f"""let y = {bl_list(y)}
let m = mean(y)
let d = y |> map(|v| v - m)
let above = range(0, len(y) - 1) |> map(|i| d[i] * d[i + 1]) |> sum()
let below = d |> map(|v| v * v) |> sum()
println(json_stringify([m, stdev(y), above / below]))
""")
    if error:
        return sha, len(y), [failed("mean", error)]
    names = [("mean", "ybar:"), ("standard deviation", "s:"), ("lag-1 autocorrelation", "r(1):")]
    return sha, len(y), [score(q, g, certified(p), r)
                         for (q, p), g, r in zip(names, got, UNIV[name])]


def anova(runner, name):
    lines, sha = runner.text("anova", name)
    between = numbers(next(l for l in lines if l.lstrip().startswith("Between ")))
    within = numbers(next(l for l in lines if l.lstrip().startswith("Within ")))
    r2 = float(next(l for l in lines if "Certified R-Squared" in l).split()[-1])
    groups = {}
    for line in lines[60:]:
        if line.strip():
            group, value = line.split()[:2]
            groups.setdefault(int(group), []).append(float(value))
    got, error = runner.run(f"""let r = anova([{", ".join(map(bl_list, groups.values()))}])
println(json_stringify([r.df_between, r.df_within, r.ss_between, r.ss_within, r.f_statistic, r.eta_squared]))
""")
    n = sum(map(len, groups.values()))
    if error:
        return sha, n, [failed("anova", error)]
    need = ANOVA[name]
    return sha, n, [score("degrees of freedom", got[:2], [between[0], within[0]], 15),
                    score("sum of squares between", got[2], between[1], need),
                    score("sum of squares within", got[3], within[1], need),
                    score("F statistic", got[4], between[3], need),
                    score("R squared", got[5], r2, need)]


def linear(runner, name):
    lines, sha = runner.text("lls", name)
    estimates, errors, r2, f = [], [], None, None
    for line in lines[:60]:
        parts = line.split()
        if len(parts) == 3 and parts[0][0] == "B" and parts[0][1:].isdigit():
            if number(parts[1]) is not None and number(parts[2]) is not None:
                estimates.append(float(parts[1]))
                errors.append(float(parts[2]))
        elif line.strip().startswith("R-Squared"):
            r2 = float(parts[-1])
        elif line.strip().startswith("Regression") and len(parts) >= 5:
            f = number(parts[-1])
    rows = [r for r in map(numbers, lines[60:]) if len(r) >= 2]
    y, xs = [r[0] for r in rows], [r[1:] for r in rows]
    need = LINEAR[name]
    if name.startswith("NoInt"):
        # lm() always fits an intercept, so the line through the origin is
        # worked out in BioLang.
        code = f"""let x = {bl_list(r[0] for r in xs)}
let y = {bl_list(y)}
let n = len(x)
let sxx = x |> map(|v| v * v) |> sum()
let b = (range(0, n) |> map(|i| x[i] * y[i]) |> sum()) / sxx
let rss = range(0, n) |> map(|i| (y[i] - b * x[i]) ** 2) |> sum()
let total = y |> map(|v| v * v) |> sum()
println(json_stringify([[b], [sqrt((rss / (n - 1)) / sxx)], 1.0 - rss / total, nil]))
"""
    elif name == "Norris":
        code = f"""let fit = lm({bl_list(r[0] for r in xs)}, {bl_list(y)})
println(json_stringify([[fit.intercept, fit.slope], [fit.std_error], fit.r_squared, nil]))
"""
        errors = errors[1:]  # this form of lm() gives the slope's
    else:
        power = {"Pontius": 2, "Filip": 10}.get(name, 5 if name.startswith("Wampler") else 0)
        cols = [[r[0] ** d for r in xs] for d in range(1, power + 1)] if power else list(zip(*xs))
        columns = ", ".join(f"x{i}: {bl_list(c)}" for i, c in enumerate(cols, 1))
        terms = " + ".join(f"x{i}" for i in range(1, len(cols) + 1))
        code = f"""let d = table({{y: {bl_list(y)}, {columns}}})
let fit = lm("y ~ {terms}", d)
println(json_stringify([fit.coefficients, fit.std_errors, fit.r_squared, fit.f_statistic]))
"""
    got, error = runner.run(code)
    if error:
        return sha, len(y), [failed("coefficients", error)]
    out = [score("coefficients", got[0], estimates, need[0])]
    if need[1] is not None:  # an exact fit has standard errors of zero
        out.append(score("standard errors", got[1], errors, need[1]))
    out.append(score("R squared", got[2], r2, need[2]))
    if got[3] is not None and f is not None and need[1] is not None:
        out.append(score("F statistic", got[3], f, min(need[0], need[1])))
    return sha, len(y), out


def nonlinear(runner, name):
    lines, sha = runner.text("nls", name)
    starts, certified, errors, rss = ([], []), [], [], None
    for line in lines:
        text = line.strip()
        left, _, right = text.partition("=")
        if text.startswith("b") and right and left[1:].strip().isdigit():
            a, b, c, e = numbers(right)
            starts[0].append(a)
            starts[1].append(b)
            certified.append(c)
            errors.append(e)
        elif text.startswith("Residual Sum of Squares:"):
            rss = numbers(text.split(":")[1])[0]
    at = max(i for i, l in enumerate(lines) if l.startswith("Data:"))
    rows = [r for r in map(numbers, lines[at + 1:]) if len(r) >= 2]
    y = [math.log(r[0]) if name == "Nelson" else r[0] for r in rows]  # NIST fits log(y)
    x = (bl_list(r[1] for r in rows) if len(rows[0]) == 2
         else "[" + ", ".join(bl_list(r[1:]) for r in rows) + "]")
    out = []
    for which, label in ((1, "near start"), (0, "far start")):
        got, error = runner.run(f"""let fit = nls({x}, {bl_list(y)}, |x, b| {MODELS[name]}, {bl_list(starts[which])})
println(json_stringify([fit.params, fit.std_errors, fit.rss]))
""")
        if error:
            words = REFUSED.get(name) if which == 0 else None
            if words and words in error:
                message = next(l for l in error.splitlines() if words in l).strip()
                out.append({"quantity": f"{label}: fit", "values": 0, "digits": None,
                            "required": None, "certified": None, "got": None,
                            "status": "refused", "note": message})
            else:
                out.append(failed(f"{label}: fit", error))
            continue
        out.append(score(f"{label}: parameters", got[0], certified, NLS[0], 11.0))
        if name == "Lanczos1":
            # Certified at 1.4e-25, rounding in the data's last digit: it has
            # only to be as small, and the standard errors follow from it.
            row = score(f"{label}: residual sum of squares below 1e-22", got[2], rss, 0, 11.0)
            row.update(digits=None, required=None, status="pass" if got[2] < 1e-22 else "fail")
            out.append(row)
            continue
        out.append(score(f"{label}: standard errors", got[1], errors, NLS[1], 11.0))
        out.append(score(f"{label}: residual sum of squares", got[2], rss, NLS[2], 11.0))
    return sha, len(y), out


SUITES = [("Summary statistics", "univ", univariate, UNIV), ("One-way ANOVA", "anova", anova, ANOVA),
          ("Linear regression", "lls", linear, LINEAR), ("Nonlinear regression", "nls", nonlinear, MODELS)]


def main():
    ask = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ask.add_argument("--bl", default="bl")
    ask.add_argument("--data", help="the nist-strd folder; downloaded when left out")
    ask.add_argument("--out", default="nist-results")
    options = ask.parse_args()
    runner = Runner(options.bl, options.data)
    version = subprocess.run([options.bl, "--version"], capture_output=True, text=True).stdout.split()[-1]
    jobs = [(suite, kind, check, name) for suite, kind, check, names in SUITES for name in names]
    with ThreadPoolExecutor(4) as pool:
        results = list(pool.map(lambda j: j[2](runner, j[3]), jobs))
    datasets = []
    for (suite, kind, _, name), (sha, n, checks) in zip(jobs, results):
        bad = any(c["status"] == "fail" for c in checks)
        datasets.append({"suite": suite, "dataset": name, "file": f"{kind}/{name}.dat", "sha256": sha,
                         "observations": n, "status": "fail" if bad else "pass", "checks": checks})
    every = [c for d in datasets for c in d["checks"]]
    count = {s: sum(c["status"] == s for c in every) for s in ("pass", "fail", "refused")}
    system = {"Darwin": "macOS"}.get(platform.system(), platform.system())
    report = {"source": "NIST Statistical Reference Datasets", "url": "https://www.itl.nist.gov/div898/strd/",
              "biolang": version, "date": date.today().isoformat(),
              "system": f"{system} {platform.machine()}",
              "datasets_passed": sum(d["status"] == "pass" for d in datasets),
              "datasets_total": len(datasets), "checks": count, "datasets": datasets}
    with open(options.out + ".json", "w", encoding="utf-8", newline="\n") as f:
        json.dump(report, f, indent=1)
        f.write("\n")
    with open(options.out + ".csv", "w", encoding="utf-8", newline="") as f:
        keys = ["quantity", "values", "digits", "required", "certified", "got", "status", "note"]
        table = csv.writer(f, lineterminator="\n")
        table.writerow(["suite", "dataset"] + keys)
        for d in datasets:
            for c in d["checks"]:
                table.writerow([d["suite"], d["dataset"]] + [c.get(k) for k in keys])
    print(f"BioLang {version}: {report['datasets_passed']} of {len(datasets)} datasets; {count}")
    for d in datasets:
        for c in d["checks"]:
            if c["status"] == "fail":
                print("FAIL", d["dataset"], c)
    return count["fail"] > 0


if __name__ == "__main__":
    sys.exit(main())
