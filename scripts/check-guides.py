#!/usr/bin/env python3
"""Follows the SDK guides in docs/tools as a reader would: takes the install commands, the first
example and the small analysis from the page, runs them in an empty folder with empty package
caches, and checks that the output has what the page's comments promise.

    python scripts/check-guides.py [python r javascript dotnet go dart c]

It installs the published packages. C runs on Linux (on Windows, through WSL). Go on Windows uses
the Windows library and needs BIOLANG_LIBRARY; the same for R's RSCRIPT, if Rscript is not on PATH.
"""
import html, os, pathlib, re, shutil, subprocess, sys, tempfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
WINDOWS = os.name == "nt"


def blocks(page):
    """(heading, language, code) of each code block."""
    text, heading, out = (ROOT / "docs" / "tools" / f"{page}.html").read_text(encoding="utf-8"), "", []
    for m in re.finditer(r'<h[23][^>]*>(.*?)</h[23]>|<pre><code class="language-(\w+)">(.*?)</code></pre>', text, re.S):
        if m[1] is not None:
            heading = re.sub("<[^>]+>", "", m[1])
        else:
            out.append((heading, m[2], html.unescape(m[3]).replace("\r\n", "\n")))
    return out


def find(page, heading, lang):
    found = [c for h, l, c in blocks(page) if h == heading and l == lang]
    if not found:
        raise SystemExit(f"{page}: no {lang} block under '{heading}'")
    return found[0]


def promised(code):
    """What the comments say is printed: the one after a printing line, and the comment lines at the end."""
    want = []
    for line in code.split("\n"):
        m = re.match(r"\s*(?!//|#)(\S.*?)\s{1,}(?://|#) (.+)$", line)
        if m and re.search(r"print|Print|WriteLine|console\.log|bl\$|bl_version", m[1]):
            want.append(re.split(r", an? |:? \(", m[2])[0].strip().strip('"'))
    tail = []
    for line in reversed(code.rstrip().split("\n")):
        m = re.match(r"\s*(?://|#)\s+(.*)$", line)
        if not m:
            break
        tail.append(m[1])
    return want + tail[::-1]


def run(command, cwd, env, shell=False):
    if isinstance(command, str) and not shell:
        command = command.split()
    if isinstance(command, list) and WINDOWS:
        command = [shutil.which(command[0], path=env.get("PATH")) or command[0], *command[1:]]
    done = subprocess.run(command, cwd=cwd, env=env, capture_output=True, text=True, encoding="utf-8", errors="replace", shell=shell)
    if done.returncode:
        raise RuntimeError(f"{command}\n{(done.stdout + done.stderr)[-1500:]}")
    return done.stdout


def shell(commands, cwd, env):
    """A block of commands, one at a time, following cd and leaving out what is after a #."""
    for line in commands.split("\n"):
        line = re.sub(r"\s+#.*$", "", line).strip()
        if line.startswith("cd "):
            cwd = cwd / line[3:]
        elif line.startswith("mkdir "):
            (cwd / line[6:]).mkdir()
        elif line:
            run(line, cwd, env)
    return cwd


def check(name, code, output):
    squash = lambda t: " ".join(t.split())
    want = promised(code)
    if not want:
        raise RuntimeError(f"{name}: the page's code has no comment that says what it prints")
    missing = [w for w in want if squash(w) not in squash(output)]
    if missing:
        raise RuntimeError(f"not printed: {missing}\n--- output\n{output[-1500:]}")
    print(f"ok    {name}: {len(want)} lines as the page says")


def both(page, lang, first="A first example"):
    return find(page, first, lang), find(page, "A small analysis", lang)


def python(tmp, env):
    run([sys.executable, "-m", "venv", "venv"], tmp, env)
    here = tmp / "venv" / ("Scripts" if WINDOWS else "bin")
    env = dict(env, PATH=str(here) + os.pathsep + env["PATH"])
    run(["python", "-m", *find("python", "From PyPI", "bash").split()], tmp, env)
    first, second = both("python", "python")
    (tmp / "hello.py").write_text(first, encoding="utf-8")
    check("python, first example", first, run("python hello.py", tmp, env))
    run("python -m pip install pandas", tmp, env)
    (tmp / "analysis.py").write_text(second, encoding="utf-8")
    check("python, small analysis", second, run("python analysis.py", tmp, env))


def r(tmp, env):
    rscript = os.environ.get("RSCRIPT") or "Rscript"
    (tmp / "lib").mkdir()
    env = dict(env, R_LIBS=str(tmp / "lib"), R_LIBS_USER=str(tmp / "lib"))
    (tmp / "install.R").write_text(find("r", "From R-universe", "r"), encoding="utf-8")
    run([rscript, "install.R"], tmp, env)
    for what, code in zip(("first example", "small analysis"), both("r", "r")):
        (tmp / "hello.R").write_text(code, encoding="utf-8")
        check(f"r, {what}", code, run([rscript, "hello.R"], tmp, env))


def javascript(tmp, env):
    here = shell(find("javascript", "From npm", "bash"), tmp, env)
    for what, code in zip(("first example", "small analysis"), both("javascript", "javascript", "A first session")):
        (here / "hello.mjs").write_text(code if "import" in code else find("javascript", "A first session", "javascript") + "\n" + code, encoding="utf-8")
        check(f"javascript, {what}", code, run("node hello.mjs", here, env))


def dotnet(tmp, env):
    env = dict(env, NUGET_PACKAGES=str(tmp / "cache"), DOTNET_CLI_TELEMETRY_OPTOUT="1")
    commands = find("dotnet", "From NuGet", "bash").split("\n")
    here = shell("\n".join(commands[:-1]), tmp, env)
    run("dotnet new nugetconfig", here, env)  # this computer may have private sources
    shell(commands[-1], here, env)
    first, second = both("dotnet", "csharp")
    (here / "Program.cs").write_text(first + "\n" + second, encoding="utf-8")
    output = run("dotnet run", here, env)
    check("dotnet, first example", first, output)
    check("dotnet, small analysis", second, output)


def go(tmp, env):
    env = dict(env, GOMODCACHE=str(tmp / "cache"), GOFLAGS="-modcacherw")
    here = shell(find("go", "From the Go module proxy", "bash"), tmp, env)
    first, second = both("go", "go", "A first program")
    end = first.rstrip().rindex("}")
    (here / "main.go").write_text(first[:end] + "\n" + second + "\n}\n", encoding="utf-8")
    if not WINDOWS:
        shell(find("go", "The C library", "bash"), here, env)
        env["BIOLANG_LIBRARY"] = "biolang-c-linux-x64/lib/libbiolang.so"
    output = run("go run .", here, env)
    check("go, first example", first, output)
    check("go, small analysis", second, output)


def dart(tmp, env):
    env = {k: v for k, v in env.items() if k != "BIOLANG_LIBRARY"}
    env["PUB_CACHE"] = str(tmp / "cache")
    here = shell(find("dart", "From pub.dev", "bash"), tmp, env)
    first, second = both("dart", "dart")
    (here / "bin" / "hello.dart").write_text(first.replace("  session.close();", second + "\n  session.close();"), encoding="utf-8")
    output = run(find("dart", "Check that it works", "bash"), here, env)
    check("dart, first example", first, output)
    check("dart, small analysis", second, output)


def c(tmp, env):
    (tmp / "hello.c").write_text(find("c", "A first program", "c"), encoding="utf-8", newline="\n")
    script = "set -e\n" + find("c", "Downloading", "bash") + "\n" + find("c", "A first program", "bash")
    (tmp / "run.sh").write_text(script, encoding="utf-8", newline="\n")
    command = ["wsl.exe", "--cd", str(tmp), "bash", "run.sh"] if WINDOWS else ["bash", "run.sh"]
    output, want = run(command, tmp, env), find("c", "A first program", "text")
    if output.split() != want.split():
        raise RuntimeError(output)
    print("ok    c, first program: exactly as the page says")


def main():
    names = sys.argv[1:] or ["python", "r", "javascript", "dotnet", "go", "dart", "c"]
    failed = 0
    for name in names:
        tmp = pathlib.Path(tempfile.mkdtemp(prefix=f"guide-{name}-", dir=os.environ.get("GUIDES_TMP")))
        try:
            globals()[name](tmp, dict(os.environ))
        except (RuntimeError, SystemExit) as error:
            failed += 1
            print(f"FAIL  {name}: {error}")
        finally:
            shutil.rmtree(tmp, ignore_errors=True)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
