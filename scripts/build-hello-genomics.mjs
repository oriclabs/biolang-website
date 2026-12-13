#!/usr/bin/env node
/**
 * Writes the Hello Genomics tutorial for each SDK language, from the scripts
 * in oriclabs/biolang-samples, which that repository runs on every system and
 * compares with Biopython and Bioconductor. So the code on a page is the code
 * that was run; only the words around it are written here.
 *
 *   BIOLANG_SAMPLES=../biolang-samples node scripts/build-hello-genomics.mjs
 *   ... --check     fail if a page or download is out of date, write nothing
 *
 * Writes docs/tutorials/hello-genomics-<language>.html and the downloads in
 * docs/tutorials/scripts/. Commit both.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const samples = path.resolve(process.env.BIOLANG_SAMPLES ?? path.join(repo, "..", "biolang-samples"));
const check = process.argv.includes("--check");
const read = (...parts) => fs.readFileSync(path.join(samples, ...parts), "utf8").replace(/\r\n/g, "\n");
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const pre = (lang, code) => `<pre><code class="language-${lang}">${esc(code)}</code></pre>`;
const GITHUB = "https://github.com/oriclabs/biolang-samples/blob/main/";
const LIBRARY = `Go to the <a href="https://github.com/oriclabs/biolang/releases/latest">latest release</a> and download
          <code>biolang-c-windows-x64.zip</code>, <code>biolang-c-macos-arm64.tar.gz</code> or
          <code>biolang-c-linux-x64.tar.gz</code>. Unpack it next to your program.`;

const LANGUAGES = [
  { key: "python", name: "Python", hl: "python", source: "python/sequences/hello_genomics.py", download: "hello_genomics.py",
    needs: "You need Python 3.9 or later.",
    install: ["bash", "pip install biolang"], run: ["bash", "python hello_genomics.py"],
    notes: { 1: "A DNA sequence is a <code>bl.DNA</code>. Python's own <code>len()</code> works on it.",
      2: "<code>base_counts()</code> gives an ordinary dictionary and <code>gc_content()</code> an ordinary float.",
      9: "<code>concat()</code> joins two sequences and gives a new one." } },
  { key: "r", name: "R", hl: "r", source: "r/sequences/hello_genomics.R", download: "hello_genomics.R",
    needs: "You need R 4.5 or later.",
    install: ["r", 'install.packages("biolang",\n  repos = c("https://oriclabs.r-universe.dev", "https://cloud.r-project.org"))'], run: ["bash", "Rscript hello_genomics.R"],
    notes: { 1: "<code>bl_dna()</code> makes a DNA sequence, and <code>bl$</code> is in front of every BioLang function.",
      2: "<code>base_counts()</code> gives an ordinary named list and <code>gc_content()</code> an ordinary number.",
      6: "R normally counts from 1, but BioLang functions count from 0. The <code>L</code> in <code>5L</code> makes it a whole number.",
      8: "For the same reason, position 0 here is what R would call position 1.",
      9: "<code>concat()</code> joins two sequences and gives a new one." } },
  { key: "javascript", name: "JavaScript", hl: "javascript", source: "javascript/sequences/hello_genomics.mjs", download: "hello_genomics.mjs",
    needs: "You need Node.js 18 or later. It also works in TypeScript and in a web page.",
    install: ["bash", "npm install biolang"], run: ["bash", "node hello_genomics.mjs"],
    notes: { 1: "Function names are in camelCase here, so <code>gc_content</code> is <code>gcContent</code>. Putting a sequence in a template string gives its letters.",
      3: "Two sequence objects are never <code>===</code>, so compare their letters.",
      9: "<code>concat()</code> joins two sequences and gives a new one." } },
  { key: "csharp", name: "C#", hl: "csharp", source: "dotnet/Sequences/HelloGenomics.cs", download: "HelloGenomics.cs",
    needs: "You need the .NET 8 SDK or later.",
    install: ["bash", "dotnet new console -o hello-genomics\ncd hello-genomics\ndotnet add package BioLang"],
    run: ["bash", "dotnet run"], place: "Put the code in <code>Program.cs</code>, in place of what is there, and run it:",
    notes: { 1: "Function names are in PascalCase here, so <code>gc_content</code> is <code>GcContent</code>.",
      3: "<code>ReverseComplement</code> can return DNA or RNA, so it comes back as JSON. The small <code>Bases</code> function from the setup takes out the letters.",
      4: "<code>Transcribe</code> always returns RNA, so its result has a type of its own and prints its letters.",
      9: "<code>Concat</code> joins two sequences and gives a new one." } },
  { key: "go", name: "Go", hl: "go", source: "go/sequences/hello_genomics/main.go", download: "main.go",
    needs: "You need Go 1.22 or later and a C compiler, because the module uses cgo.",
    install: ["bash", "mkdir hello-genomics && cd hello-genomics\ngo mod init hello-genomics\ngo get github.com/oriclabs/biolang/sdk/go"],
    after: `Go also needs BioLang's C library. ${LIBRARY}`, place: "Save the program as <code>main.go</code> in that folder. Then run it, giving the path of the library:",
    run: ["bash", 'BIOLANG_LIBRARY=biolang-c-linux-x64/lib/libbiolang.so go run .\n# macOS: biolang-c-macos-arm64/lib/libbiolang.dylib\n# PowerShell: $env:BIOLANG_LIBRARY = "biolang-c-windows-x64\\lib\\biolang.dll"; go run .'],
    notes: { 1: "Function names are in CamelCase here, so <code>gc_content</code> is <code>GcContent</code>. Each one returns a value and an error, which <code>must</code> checks.",
      3: "<code>ReverseComplement</code> can return DNA or RNA, so its type is <code>any</code>.",
      9: "<code>Concat</code> joins two sequences and gives a new one." } },
  { key: "dart", name: "Dart", hl: "dart", source: "dart/bin/sequences/hello_genomics.dart", download: "hello_genomics.dart",
    needs: "You need Dart 3.10 or later, or a Flutter version that includes it.",
    install: ["bash", "dart create hello_genomics\ncd hello_genomics\ndart pub add biolang"],
    place: "Put the code in <code>bin/hello_genomics.dart</code>, in place of what is there, and run it. The first run downloads the engine:", run: ["bash", "dart run"],
    more: "Dart may write <code>Running build hooks...</code> in front of the first line. That is Dart getting the engine ready, not part of the program.",
    notes: { 1: "Function names are in camelCase here, so <code>gc_content</code> is <code>gcContent</code>. A DNA sequence is a <code>Dna</code>.",
      9: "<code>concat()</code> joins two sequences and gives a new one." } },
  { key: "c", name: "C", hl: "c", source: "c/sequences/hello_genomics.c", download: "hello_genomics.c",
    needs: "You need a C compiler.", after: LIBRARY,
    place: "Save the program as <code>hello_genomics.c</code>, compile it and run it. This is for Linux; on macOS use the macOS folder name:",
    run: ["bash", 'cc hello_genomics.c -Ibiolang-c-linux-x64/include -Lbiolang-c-linux-x64/lib -lbiolang \\\n   -Wl,-rpath,"$PWD/biolang-c-linux-x64/lib" -o hello_genomics\n./hello_genomics'],
    more: 'For Windows, see <a href="../tools/c.html">the C guide</a>.',
    notes: { 1: "Every function is called by its name, with the arguments as JSON. The <code>DNA</code> macro from the setup writes a sequence in that form.",
      3: "A value that came back can be passed on as it is, with <code>%s</code>.",
      10: "The two functions this step uses, <code>gc_content</code> and <code>starts_with_atg</code>, are in the setup, above <code>main</code>." } },
];

// The words are the same in every language; `lines` is how many lines of the output each step prints.
const STEPS = [
  ["Create your first DNA sequence", 3, "Start with a short piece of DNA, its length, and what kind of molecule it is. BioLang knows DNA, RNA and protein apart, and refuses letters that are not DNA codes."],
  ["Base composition and GC content", 3, "Count each base, then find the GC content: the share of bases that are G or C. It is a number from 0 to 1. The AT content is what is left."],
  ["Reverse complement", 2, "The two strands of DNA run in opposite directions. The reverse complement is the other strand: each base swapped for its partner (A with T, C with G), read backwards. Doing it twice brings you back to the start."],
  ["Transcription: DNA to RNA", 2, "Transcription copies DNA into RNA, where U takes the place of T."],
  ["Translation: RNA to protein", 2, "Translation reads the RNA three bases at a time. Each three, a codon, stands for one amino acid. It ends at the first stop codon, here UGA, which is not part of the protein."],
  ["Slicing", 3, "Take part of a sequence with a start and an end. Positions count from 0, and the end is left out, so 0 to 3 is the first codon."],
  ["Classifying a sequence", 2, "Use what you measured to make a decision. Genes usually start with the codon ATG, so check for that too."],
  ["Putting it together: a small report", 8, "Now a longer sequence. The report has its length, GC content and protein, where ATG appears, and a small bar chart of its bases. The sequence has 37 bases, so the last one is not a whole codon and is not translated."],
  ["Joining sequences", 1, "Build a sequence piece by piece."],
  ["A function of your own", 3, "Put the steps you repeat into a function, and use it on several sequences."],
];

/** The script in pieces: what comes before step 1, then the code of each step. */
function pieces(code, file) {
  const lines = code.trimEnd().split("\n");
  const at = [];
  lines.forEach((line, i) => {
    const m = /^\s*(?:#|\/\/|\/\*) Step (\d+)\b/.exec(line);
    if (m) at.push([i, Number(m[1])]);
  });
  if (at.length !== 10 || at.some(([, n], i) => n !== i + 1)) throw new Error(`${file}: its steps are not 1 to 10`);
  const dedent = (part) => {
    const depth = Math.min(...part.filter((l) => l.trim()).map((l) => /^\s*/.exec(l)[0].length));
    return part.map((l) => l.slice(depth)).join("\n").trim();
  };
  const steps = at.map(([i], k) => dedent(lines.slice(i + 1, at[k + 1]?.[0] ?? lines.length)
    .filter((l, n, all) => !(k === 9 && l === "}" && !all.slice(n + 1).some((x) => x.trim()) && /\.(go|dart|c)$/.test(file)))));
  return { setup: lines.slice(0, at[0][0]).join("\n").trim(), steps };
}

/** The C# sample is a class the samples project runs by name; a program of its own is its body. */
function csharpProgram(code) {
  const usings = code.match(/^using .*;$/gm).join("\n");
  const top = code.slice(0, code.indexOf("using ")).trim();
  const body = /public static void Run\(\)\n {4}\{\n([\s\S]*?)\n {4}\}\n/.exec(code)[1];
  return `${top}\n${usings}\n\n${body.split("\n").map((l) => l.replace(/^ {8}/, "")).join("\n")}\n`;
}

const expected = read("expected", "sequences", "hello_genomics.txt").trimEnd().split("\n");
if (expected.length !== STEPS.reduce((n, s) => n + s[1], 0)) throw new Error("the expected output does not have the lines STEPS says");
const references = [["Biopython", "python", "biopython/sequences/hello_genomics.py"], ["Bioconductor", "r", "bioconductor/sequences/hello_genomics.R"]]
  .map(([name, hl, file]) => {
    const p = pieces(read(file), file);
    // Their small helper functions go with the first step.
    const setup = p.setup.replace(/^#.*\n#.*\n/, "").trim();
    return { name, hl, steps: [`${setup}\n\n${p.steps[0]}`, ...p.steps.slice(1)] };
  });

const shell = fs.readFileSync(path.join(repo, "docs", "tutorials", "hello-genomics.html"), "utf8").replace(/\r\n/g, "\n");
const H2 = '<h2 class="text-2xl font-semibold text-white mt-10 mb-4">';
export const chooser = (current) => `<p>
          <strong>Choose your language:</strong>
          ${[{ key: "", name: "BioLang" }, ...LANGUAGES].map((l) => l.key === current ? `<strong>${l.name}</strong>`
            : `<a href="hello-genomics${l.key && "-" + l.key}.html">${l.name}</a>`).join(", ")}
        </p>`;

function page(lang, code) {
  const { setup, steps } = pieces(code, lang.download);
  let line = 0;
  const body = STEPS.map(([title, count, words], i) => {
    const output = expected.slice(line, line += count).join("\n");
    const panes = [{ name: lang.name, hl: lang.hl, code: steps[i] }, ...references.map((r) => ({ name: r.name, hl: r.hl, code: r.steps[i] }))]
      .map((p) => `          <div class="code-tab-pane" data-lang="${p.name}">
            ${pre(p.hl, p.code)}
          </div>`).join("\n");
    return `        ${H2}Step ${i + 1}: ${title}</h2>
        <p>${words}</p>
${lang.notes[i + 1] ? `        <p>${lang.notes[i + 1]}</p>\n` : ""}        <div class="code-tabs" data-verified-note="same output, tested" data-verified-href="${GITHUB}expected/sequences/hello_genomics.txt">
${panes}
        </div>
        <p>It prints:</p>
        ${pre("plaintext", output)}`;
  }).join("\n\n");

  const head = shell.slice(0, shell.indexOf('        <h1 class='))
    .replace("<title>Hello Genomics — BioLang</title>", `<title>Hello Genomics in ${lang.name} — BioLang</title>
  <meta name="description" content="Start bioinformatics in ${lang.name}: GC content, reverse complement, transcription and translation in ten short steps, checked against Biopython and Bioconductor.">`)
    .replace('data-active="tutorials/hello-genomics"', `data-active="tutorials/hello-genomics-${lang.key}"`)
    .replace('<span class="text-slate-300">Hello Genomics</span>', `<a href="hello-genomics.html" class="hover:text-violet-400">Hello Genomics</a><span class="mx-2">/</span>
        <span class="text-slate-300">${lang.name}</span>`);
  if (!head.includes(`Hello Genomics in ${lang.name}`) || !head.includes(`hello-genomics-${lang.key}"`)) throw new Error("hello-genomics.html has changed: its head no longer fits");
  const foot = shell.slice(shell.indexOf("      </article>"));
  const boxStart = shell.indexOf("<!-- Run this tutorial -->");
  const box = shell.slice(boxStart, shell.indexOf("<!-- Prerequisites -->")).trim()
    .replace(/Download\s+<a href="[^"]*"([^>]*)>[^<]*<\/a>[\s\S]*?<\/div>/, (_, a) => `Download
            <a href="scripts/${lang.download}" download${a}>${lang.download}</a>,
            follow the installing steps below, and run it. Or read it
            <a href="${GITHUB}${lang.source}"${a}>on GitHub</a>.
          </div>`);
  if (!box.includes(`scripts/${lang.download}`)) throw new Error("hello-genomics.html has changed: its download box no longer fits");
  const guide = { csharp: "dotnet" }[lang.key] ?? lang.key;

  return `${head}        <h1 class="text-4xl font-bold text-white mb-4">Hello Genomics in ${lang.name}</h1>
        <p class="text-lg text-slate-400 mb-8">
          Your first steps in bioinformatics, in a language you already know. In ten short steps you go
          from one DNA sequence to a small report. You do not need to know any biology first, or any
          BioLang.
        </p>

        ${chooser(lang.key)}

        ${box}

        ${H2}Installing</h2>
        <p>${lang.needs}</p>
${lang.install ? `        ${pre(...lang.install)}\n` : ""}${lang.after ? `        <p>${lang.after}</p>\n` : ""}        <p>${lang.place ?? `Save the program as <code>${lang.download}</code> and run it:`}</p>
        ${pre(...lang.run)}
${lang.more ? `        <p>${lang.more}</p>\n` : ""}
        ${H2}How the answers are checked</h2>
        <p>
          The same ten steps are also written with Biopython and Bioconductor, the tools most people use
          for this in Python and R. Every step below has a tab for each, so you can compare them. A test
          runs all of them on Windows, macOS and Linux, and the ${lang.name} program must print exactly
          <a href="${GITHUB}expected/sequences/hello_genomics.txt">what those two print</a>.
        </p>

        ${H2}Setup</h2>
        <p>The program begins with this. The steps follow it, in order.</p>
        ${pre(lang.hl, setup)}

${body}

        <div class="rounded-xl border border-violet-500/30 bg-violet-500/5 p-6 mt-10">
          <h3 class="text-white font-semibold mb-2">Want to know more?</h3>
          <ul class="text-slate-400 text-sm">
            <li><a href="../tools/${guide}.html" class="text-violet-400 hover:underline">The ${lang.name === "C#" ? ".NET" : lang.name} guide</a>: values, errors and a small analysis.</li>
            <li><a href="../tools/${guide}-builtins.html" class="text-violet-400 hover:underline">Every function you can call from ${lang.name}</a></li>
            <li><a href="https://github.com/oriclabs/biolang-samples#samples" class="text-violet-400 hover:underline">More than 30 samples</a>: file formats, statistics, differential expression and more.</li>
            <li><a href="index.html" class="text-violet-400 hover:underline">More tutorials</a>, written in BioLang.</li>
          </ul>
        </div>

${foot.replace(/<a href="fastq-pipeline\.html"[^>]*>[\s\S]*?<\/a>/, `<a href="../tools/${guide}.html" class="text-violet-400 hover:text-violet-300 text-sm">${lang.name === "C#" ? ".NET" : lang.name} guide &rarr;</a>`)}`;
}

const stale = [];
function put(file, text) {
  const target = path.join(repo, file);
  const old = fs.existsSync(target) ? fs.readFileSync(target, "utf8").replace(/\r\n/g, "\n") : null;
  if (old === text) return;
  stale.push(file);
  if (!check) {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, text);
  }
}
for (const lang of LANGUAGES) {
  const source = read(...lang.source.split("/"));
  const code = lang.key === "csharp" ? csharpProgram(source) : source;
  put(`docs/tutorials/scripts/${lang.download}`, code);
  put(`docs/tutorials/hello-genomics-${lang.key}.html`, page(lang, code));
}
if (check && stale.length) {
  console.error(`out of date, run scripts/build-hello-genomics.mjs: ${stale.join(", ")}`);
  process.exit(1);
}
console.log(check ? "the Hello Genomics pages are up to date" : `wrote ${stale.length} files`);
