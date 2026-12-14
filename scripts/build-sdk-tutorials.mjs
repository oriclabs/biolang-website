#!/usr/bin/env node
/**
 * Writes the tutorials that exist in each SDK language (Hello Genomics, FASTQ
 * quality control), from the scripts in oriclabs/biolang-samples, which that repository runs on every system and
 * compares with Biopython and Bioconductor. So the code on a page is the code
 * that was run; only the words around it are written here.
 *
 *   BIOLANG_SAMPLES=../biolang-samples node scripts/build-sdk-tutorials.mjs
 *   ... --check     fail if a page or download is out of date, write nothing
 *
 * Writes docs/tutorials/<tutorial>-<language>.html and the downloads in
 * docs/tutorials/scripts/. Commit both. To add a tutorial, add it to TUTORIALS.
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

// What every tutorial says about a language. `t` is the tutorial: `t.file` is its
// script's name (hello_genomics) and `t.project` the folder a new project gets.
const pascal = (name) => name.replace(/(?:^|_)(\w)/g, (_, c) => c.toUpperCase());
const LANGUAGES = [
  { key: "python", name: "Python", hl: "python", source: (t) => `python/${t.area}/${t.file}.py`, download: (t) => `${t.file}.py`,
    needs: "You need Python 3.9 or later.",
    install: () => ["bash", "pip install biolang"],
    after: "If <code>pip</code> stops with <em>externally-managed-environment</em>, as on recent Linux and Homebrew, first run <code>python3 -m venv venv</code> and <code>source venv/bin/activate</code>.", run: (t) => ["bash", `python ${t.file}.py`] },
  { key: "r", name: "R", hl: "r", source: (t) => `r/${t.area}/${t.file}.R`, download: (t) => `${t.file}.R`,
    needs: "You need R 4.5 or later.",
    install: () => ["r", 'install.packages("biolang",\n  repos = c("https://oriclabs.r-universe.dev", "https://cloud.r-project.org"))'], run: (t) => ["bash", `Rscript ${t.file}.R`] },
  { key: "javascript", name: "JavaScript", hl: "javascript", source: (t) => `javascript/${t.area}/${t.file}.mjs`, download: (t) => `${t.file}.mjs`,
    needs: (t) => `You need Node.js 18 or later. ${t.javascript ?? "It also works in TypeScript and in a web page."}`,
    install: (t) => ["bash", `mkdir ${t.project}\ncd ${t.project}\nnpm init -y\nnpm install biolang`],
    place: (t) => `Save the program as <code>${t.file}.mjs</code> in that folder and run it. The name must end in <code>.mjs</code>: in a <code>.js</code> file, Node stops with <em>Cannot use import statement outside a module</em>, unless you first run <code>npm pkg set type=module</code>.`, run: (t) => ["bash", `node ${t.file}.mjs`] },
  { key: "csharp", name: "C#", hl: "csharp", source: (t) => `dotnet/${pascal(t.area)}/${pascal(t.file)}.cs`, download: (t) => `${pascal(t.file)}.cs`,
    needs: "You need the .NET 8 SDK or later.",
    install: (t) => ["bash", `dotnet new console -o ${t.project}\ncd ${t.project}\ndotnet add package BioLang`],
    run: () => ["bash", "dotnet run"],
    after: "If that stops with <code>401 (Unauthorized)</code>, your computer also has a private NuGet source, for example from work. Run <code>dotnet new nugetconfig</code> in this folder, so that this project uses only nuget.org, and then the last command again.", place: () => "Put the code in <code>Program.cs</code>, in place of what is there, and run it:" },
  { key: "go", name: "Go", hl: "go", source: (t) => `go/${t.area}/${t.file}/main.go`, download: (t) => t.goDownload ?? `${t.file}.go`,
    needs: "You need Go 1.22 or later and a C compiler, because the module uses cgo.",
    install: (t) => ["bash", `mkdir ${t.project} && cd ${t.project}\ngo mod init ${t.project}\ngo get github.com/oriclabs/biolang/sdk/go`],
    after: `Go also needs BioLang's C library. ${LIBRARY}`, place: () => "Save the program as <code>main.go</code> in that folder. Then run it, giving the path of the library:",
    run: () => ["bash", 'BIOLANG_LIBRARY=biolang-c-linux-x64/lib/libbiolang.so go run .\n# macOS: biolang-c-macos-arm64/lib/libbiolang.dylib\n# PowerShell: $env:BIOLANG_LIBRARY = "biolang-c-windows-x64\\lib\\biolang.dll"; go run .'] },
  { key: "dart", name: "Dart", hl: "dart", source: (t) => `dart/bin/${t.area}/${t.file}.dart`, download: (t) => `${t.file}.dart`,
    needs: "You need Dart 3.10 or later, or a Flutter version that includes it.",
    install: (t) => ["bash", `dart create ${t.file}\ncd ${t.file}\ndart pub add biolang`],
    place: (t) => `Put the code in <code>bin/${t.file}.dart</code>, in place of what is there, and run it. The first run downloads the engine:`, run: () => ["bash", "dart run"],
    more: "Dart may write <code>Running build hooks...</code> in front of the first line. That is Dart getting the engine ready, not part of the program." },
  { key: "c", name: "C", hl: "c", source: (t) => `c/${t.area}/${t.file}.c`, download: (t) => `${t.file}.c`,
    needs: "You need a C compiler.", after: LIBRARY,
    place: (t) => `Save the program as <code>${t.file}.c</code>, compile it and run it. This is for Linux; on macOS use the macOS folder name:`,
    run: (t) => ["bash", `cc ${t.file}.c -Ibiolang-c-linux-x64/include -Lbiolang-c-linux-x64/lib -lbiolang${t.cLibraries ?? ""} \\\n   -Wl,-rpath,"$PWD/biolang-c-linux-x64/lib" -o ${t.file}\n./${t.file}`],
    more: 'For Windows, see <a href="../tools/c.html">the C guide</a>.' },
];

// The words are the same in every language; in a step, the number is how many lines of the output it prints.
const dataNote = (lang, file, what, file2, what2) => `        <p>
          The program reads <a href="scripts/${file}" download>${file}</a>, ${what}${file2 ? `,
          and <a href="scripts/${file2}" download>${file2}</a>, ${what2}` : ""}. Put ${file2 ? "them" : "it"} in the folder you run the program from${{ csharp: ", beside <code>Program.cs</code>", go: ", beside <code>main.go</code>", dart: ", the one with <code>pubspec.yaml</code> in it" }[lang.key] ?? ""}.
          ${file2 ? "Files of your own work too, if their names" : "A file of your own works too, if its name"} in step 1 ${file2 ? "are" : "is"} changed, though the numbers below will be different.
        </p>\n`;

const TUTORIALS = [
  {
    slug: "hello-genomics", title: "Hello Genomics", area: "sequences", file: "hello_genomics", project: "hello-genomics", goDownload: "main.go",
    description: (name) => `Start bioinformatics in ${name}: GC content, reverse complement, transcription and translation in ten short steps, checked against Biopython and Bioconductor.`,
    javascript: "It also works in TypeScript and in a web page.",
    intro: `Your first steps in bioinformatics, in a language you already know. In ten short steps you go
          from one DNA sequence to a small report. You do not need to know any biology first, or any
          BioLang.`,
    count: "ten", menu: true,
    before: () => "",
    next: (key, name) => `Next: <a href="fastq-pipeline-${key}.html" class="text-violet-400 hover:underline">FASTQ quality control in ${name}</a>, with a small practice file of sequencing reads.`,
    forward: (key) => [`fastq-pipeline-${key}.html`, "FASTQ quality control"],
    steps: [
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
    ],
    notes: {
      python: { 1: "A DNA sequence is a <code>bl.DNA</code>. Python's own <code>len()</code> works on it.",
        2: "<code>base_counts()</code> gives an ordinary dictionary and <code>gc_content()</code> an ordinary float.",
        9: "<code>concat()</code> joins two sequences and gives a new one." },
      r: { 1: "<code>bl_dna()</code> makes a DNA sequence, and <code>bl$</code> is in front of every BioLang function.",
        2: "<code>base_counts()</code> gives an ordinary named list and <code>gc_content()</code> an ordinary number.",
        6: "R normally counts from 1, but BioLang functions count from 0. The <code>L</code> in <code>5L</code> makes it a whole number.",
        8: "For the same reason, position 0 here is what R would call position 1.",
        9: "<code>concat()</code> joins two sequences and gives a new one." },
      javascript: { 1: "Function names are in camelCase here, so <code>gc_content</code> is <code>gcContent</code>. Putting a sequence in a template string gives its letters.",
        3: "Two sequence objects are never <code>===</code>, so compare their letters.",
        9: "<code>concat()</code> joins two sequences and gives a new one." },
      csharp: { 1: "Function names are in PascalCase here, so <code>gc_content</code> is <code>GcContent</code>.",
        3: "<code>ReverseComplement</code> can return DNA or RNA, so it comes back as JSON. The small <code>Bases</code> function from the setup takes out the letters.",
        4: "<code>Transcribe</code> always returns RNA, so its result has a type of its own and prints its letters.",
        9: "<code>Concat</code> joins two sequences and gives a new one." },
      go: { 1: "Function names are in CamelCase here, so <code>gc_content</code> is <code>GcContent</code>. Each one returns a value and an error, which <code>must</code> checks.",
        3: "<code>ReverseComplement</code> can return DNA or RNA, so its type is <code>any</code>.",
        9: "<code>Concat</code> joins two sequences and gives a new one." },
      dart: { 1: "Function names are in camelCase here, so <code>gc_content</code> is <code>gcContent</code>. A DNA sequence is a <code>Dna</code>.",
        9: "<code>concat()</code> joins two sequences and gives a new one." },
      c: { 1: "Every function is called by its name, with the arguments as JSON. The <code>DNA</code> macro from the setup writes a sequence in that form.",
        3: "A value that came back can be passed on as it is, with <code>%s</code>.",
        10: "The two functions this step uses, <code>gc_content</code> and <code>starts_with_atg</code>, are in the setup, above <code>main</code>." },
    },
  },
  {
    slug: "fastq-pipeline", title: "FASTQ quality control", area: "formats", file: "fastq_qc", project: "fastq-qc", data: "reads.fastq", dataName: "the reads", cLibraries: " -lm",
    description: (name) => `Check, trim, filter and save sequencing reads in ${name}, in nine short steps, with every answer checked against Biopython and Bioconductor.`,
    javascript: "BioLang writes files only in a session opened with <code>write: true</code>.",
    intro: `A sequencing machine reads millions of short pieces of DNA, and some of them come out badly. Before
          you use them, you check how good they are, cut off the bad ends and leave out the worst. In nine
          steps you do that for 200 reads and save the good ones to a new file.`,
    count: "nine",
    before: (lang) => dataNote(lang, "reads.fastq", "a small file made for\n          learning"),
    back: (key) => [`hello-genomics-${key}.html`, "Hello Genomics"],
    next: (key, name) => `Next: <a href="tables-${key}.html" class="text-violet-400 hover:underline">Working with tables in ${name}</a>: choose, sort, group and join.`,
    forward: (key) => [`tables-${key}.html`, "Working with tables"],
    steps: [
      ["Read the file", 3, "A FASTQ file holds reads. Each one has a name, its bases, and a quality letter for every base. Load them, count them, and look at the first."],
      ["Quality letters are scores", 2, "Each quality letter stands for a number: its character code less 33. That number is called a Phred score, and a higher one is better."],
      ["What a score means", 3, "The score says how likely it is that the base is wrong. With Q10 it is 1 in 10, with Q20 it is 1 in 100, and with Q30 it is 1 in 1,000."],
      ["The mean quality of each read", 5, "One number for a whole read makes reads easy to compare. The fifth one is clearly worse than the others."],
      ["How many reads are good?", 3, "Sort the reads into three groups. A mean of 30 or more is good; below 20 is poor."],
      ["Trim the bad end", 3, "Quality usually falls towards the end of a read, so cut that end off. <code>trim_quality</code> looks at 5 bases at a time and keeps the read up to the last place where their mean is at least 20. Almost nothing is left of the fifth read."],
      ["Keep the good reads", 1, "After trimming, keep a read if it still has at least 50 bases and a mean quality of at least 25. Very short reads are hard to place on a genome."],
      ["Before and after", 3, "Compare the reads you started with and those you kept. The mean is over all the bases, so a longer read counts for more. The GC content is the mean of the kept reads."],
      ["Save the clean reads", 1, "Write the reads you kept to a new FASTQ file, and read it back to check. This is the file you would use from here on."],
    ],
    notes: {
      python: { 1: "<code>read_fastq()</code> gives a table, and <code>to_dicts()</code> turns it into a list with one dictionary per read." },
      r: { 1: "<code>read_fastq()</code> gives an ordinary data frame, one row per read.",
        4: "<code>bl$mean_phred</code> is an R function, so <code>vapply()</code> can call it on every read; <code>numeric(1)</code> says that each answer is one number." },
      javascript: { 1: "<code>toRows()</code> gives one object per read." },
      csharp: { 1: "<code>ReadFastq</code> gives a table. Its columns hold JSON values, and a DNA sequence is <code>{\"$dna\": \"ATG\"}</code>.",
        9: "<code>Wire.Columns</code> makes a table from arrays." },
      go: { 1: "<code>Records()</code> gives one map per read. The program keeps them in a <code>read</code> struct, which the setup defines.",
        6: "<code>TrimQuality</code> can return more than one type, so <code>.(string)</code> says which one this is." },
      dart: { 1: "<code>toRecords()</code> gives one map per read.",
        9: "A <code>BlTable</code> is made from column names and rows." },
      c: { 1: "C reads the file itself, four lines for each read: its name, its bases, a <code>+</code>, and its quality.",
        4: "<code>mean_quality</code>, in the setup, calls BioLang's <code>mean_phred</code>.",
        6: "<code>trimmed_length</code>, in the setup, calls <code>trim_quality</code> and counts the bases that are left.",
        9: "<code>fastq_stats</code> takes the name of a file, and counts its reads among other things." },
    },
  },
  {
    slug: "tables", title: "Working with tables", area: "tables", file: "gene_table", project: "gene-table", data: "expression.csv", dataName: "the table",
    description: (name) => `Choose, filter, sort, group, join, reshape and save a table of genes in ${name}, in nine short steps, with every answer checked against pandas and Bioconductor.`,
    javascript: "BioLang writes files only in a session opened with <code>write: true</code>.",
    intro: `Much of bioinformatics is tables: genes in the rows, samples in the columns. In nine steps you take a
          small table of ten genes and choose, filter, sort, group, join and reshape it, then save the
          genes you want to a new file.`,
    count: "nine", pythonTool: "pandas",
    checkedWith: "pandas and Bioconductor, the tools most people use\n          for this in Python and R",
    before: (lang) => dataNote(lang, "expression.csv", "a small table made for\n          learning"),
    back: (key) => [`fastq-pipeline-${key}.html`, "FASTQ quality control"],
    next: (key, name) => `Next: <a href="statistics-${key}.html" class="text-violet-400 hover:underline">Statistics in ${name}</a>: compare groups and correct for many tests.`,
    forward: (key) => [`statistics-${key}.html`, "Statistics"],
    steps: [
      ["Read the file", 3, "Each row is a gene. It has the gene's level in three samples, whether the gene belongs to the treatment or the control group, and two results of a test. Load the table and look at its size, its columns and its first row."],
      ["Choose columns", 2, "Keep only the columns you need, and give one a clearer name. You get a new table each time; the one you started with stays as it was."],
      ["Filter rows", 2, "Keep the rows that match a rule: first the genes in the control group, then those above 10 in the first sample."],
      ["Sort", 3, "Put the highest genes in the first sample at the top, and keep three."],
      ["Add a column", 3, "Work out each gene's mean over its three samples, and add it to the table as a new column."],
      ["Group and summarize", 2, "Split the table by the <code>condition</code> column, then describe each group: how many genes it has, their mean and the highest one."],
      ["Join two tables", 4, "A second table says which chromosome three of the genes are on. An inner join puts the two together and keeps the genes that are in both. An anti join does the opposite: it keeps the genes the second table does not have."],
      ["One row for each measurement, and back", 5, "Many plots and tests want one measurement in each row, not one sample in each column. Ten genes in three samples become 30 rows. Then turn it back into 10."],
      ["Put it together and save", 1, "Take the treated genes, highest mean first, keep three columns and save them as a CSV file. Read it back to check."],
    ],
    notes: {
      python: { 1: "<code>to_dicts()</code> gives the rows as ordinary dictionaries. If you use pandas, <code>to_pandas()</code> gives a DataFrame, and every function here takes one too.",
        5: "<code>bind_cols()</code> puts two tables side by side." },
      r: { 1: "<code>read_csv()</code> gives an ordinary data frame, so everything you know about those still works.",
        4: "The <code>L</code> in <code>3L</code> makes it a whole number.",
        5: "<code>row_means()</code> takes a matrix of numbers. <code>$</code> adds a column to a data frame, as always in R." },
      javascript: { 1: "<code>toRows()</code> gives one object per row.",
        3: "The rule is a function of your own. It gets one row at a time.",
        5: "<code>mutate()</code> adds a column with what your function gives for each row." },
      csharp: { 1: "<code>Print</code>, from the setup, writes a line for each row.",
        5: "<code>Wire.Columns</code> makes a table from arrays, and <code>BindCols</code> puts two tables side by side." },
      go: { 1: "<code>rows</code>, from the setup, gives one map per row. <code>ReadCsv</code> can return more than one type, so <code>.(biolang.Table)</code> says which one this is.",
        5: "<code>BindCols</code> puts two tables side by side." },
      dart: { 1: "<code>toRecords()</code> gives one map per row. <code>readCsv()</code> can return more than one type, so <code>as BlTable</code> says which one this is.",
        5: "<code>bindCols()</code> puts two tables side by side." },
      c: { 1: "<code>call</code>, <code>column</code>, <code>item</code> and the functions that print are in the setup. Every result is JSON text.",
        5: "The new column is written as a table of its own, and <code>bind_cols</code> puts the two side by side.",
        9: "Every value from <code>call</code> is yours to free." },
    },
  },
  {
    slug: "statistics", title: "Statistics", area: "stats", file: "trial", project: "trial", data: "trial.csv", dataName: "the table",
    description: (name) => `Describe, compare, correlate and correct for many tests in ${name}, in nine short steps, with every answer checked against SciPy and R.`,
    javascript: "It also works in TypeScript and in a web page.",
    intro: `Did the treatment do something, or is it chance? In nine steps you take a small trial of 15 patients
          on three doses, compare the groups in several ways, fit a line, and correct for testing many genes.`,
    count: "nine", pythonTool: "SciPy", rTool: "Base R",
    checkedWith: "SciPy and R's own statistics functions, the tools most people\n          use for this in Python and R",
    before: (lang) => dataNote(lang, "trial.csv", "a small table made for\n          learning"),
    back: (key) => [`tables-${key}.html`, "Working with tables"],
    next: (key, name) => `Next: <a href="variant-analysis-${key}.html" class="text-violet-400 hover:underline">Variants in ${name}</a>: from a VCF file to the genes they are in.`,
    forward: (key) => [`variant-analysis-${key}.html`, "Variants"],
    steps: [
      ["Read the file", 2, "Each row is a patient: the group, the dose in mg, the level of one gene before and after treatment, and the level of a second gene, the marker. The dose is 0 for placebo, 10 for low and 20 for high."],
      ["Describe one column", 3, "Start with the middle and the spread. The mean and the median are close here, so no single patient pulls the mean away. Half of the patients lie between the two quartiles."],
      ["Compare two groups", 3, "Is the gene higher on the high dose than on placebo? A t-test compares two means. The p-value says how often a difference this big would turn up by chance if the dose did nothing. The interval says how big the real difference may be, which is often more useful. This is Welch's test, which does not need the two groups to spread equally."],
      ["The same question, by rank", 1, "The Mann-Whitney test, also called Wilcoxon's rank-sum test, looks only at the order of the values, so one extreme patient cannot decide the answer. U is 25 of a possible 25: every patient on the high dose is above every patient on placebo. Choose the test before you see the results, not the one with the better p-value."],
      ["Before and after, in the same patients", 1, "Each patient was measured twice, so compare every patient with themselves. A paired test does that, and leaves out the differences between patients."],
      ["Three groups at once", 1, "Analysis of variance, ANOVA, asks if at least one of several groups differs from the others. It does not say which one."],
      ["Do two measurements go together?", 2, "A correlation near 1 means that patients high in one gene are high in the other. Pearson's looks for a straight line, Spearman's only at the order. Neither says that one causes the other."],
      ["Fit a line", 3, "How much does each mg add? The line starts at its value for dose 0 and goes up by the same amount for every mg. R squared is the share of the spread that the line explains. Use the line for doses between those you tested, such as 15 mg, not far beyond them."],
      ["Many tests", 2, "Test 20 genes that do nothing, and about one will still have a p-value below 0.05. The Benjamini-Hochberg method adjusts the p-values for that. Here are five genes: four are below 0.05 before, and three after."],
    ],
    notes: {
      python: { 1: "<code>groups</code> is an ordinary dictionary with a table for each group.",
        3: "A test gives an ordinary dictionary. Print the whole of it to see what else is there, such as effect sizes." },
      r: { 1: "<code>read_csv()</code> gives an ordinary data frame, so R's own <code>split()</code> works on it.",
        3: "A test gives an ordinary named list. Print the whole of it to see what else is there, such as effect sizes." },
      javascript: { 1: "<code>filter()</code> takes a function of your own, which gets one row at a time.",
        3: "A test gives an ordinary object. Print the whole of it to see what else is there, such as effect sizes." },
      csharp: { 3: "A test gives a <code>JsonObject</code>. Print the whole of it to see what else is there, such as effect sizes.",
        6: "<code>Anova</code> takes the groups as one array of arrays." },
      go: { 1: "<code>ReadCsv</code> can return more than one type, so <code>.(biolang.Table)</code> says which one this is.",
        3: "A test gives a map. Print the whole of it to see what else is there, such as effect sizes." },
      dart: { 1: "<code>readCsv()</code> can return more than one type, so <code>as BlTable</code> says which one this is.",
        3: "A test gives an ordinary map. Print the whole of it to see what else is there, such as effect sizes." },
      c: { 1: "<code>in_group</code>, in the setup, gives one column of the patients in a group.",
        3: "A test gives a record as JSON text, and <code>field</code>, in the setup, takes one number out of it. Print <code>t</code> to see what else is there, such as effect sizes.",
        9: "Every value from <code>call</code> is yours to free." },
    },
  },
  {
    slug: "variant-analysis", title: "Variants", area: "formats", file: "patient_variants", project: "variants", data: "patient.vcf", dataName: "the variants",
    description: (name) => `Read a VCF file, count, filter, place variants in genes and save the good ones in ${name}, in nine short steps, with every answer checked against pandas and Bioconductor.`,
    javascript: "BioLang writes files only in a session opened with <code>write: true</code>.",
    intro: `A variant is a place where someone's DNA differs from the reference genome. A variant caller writes
          them to a VCF file, good and doubtful ones together. In nine steps you read such a file, keep the
          variants you can trust, and find the genes they are in.`,
    count: "nine", pythonTool: "pandas",
    checkedWith: "pandas and Bioconductor, the tools most people use\n          for this in Python and R",
    before: (lang) => dataNote(lang, "patient.vcf", "a small file with 16 variants\n          of one person, made for learning"),
    back: (key) => [`statistics-${key}.html`, "Statistics"],
    next: (key, name) => `Next: <a href="rnaseq-de-${key}.html" class="text-violet-400 hover:underline">RNA-seq in ${name}</a>: which genes does a steroid switch on or off?`,
    forward: (key) => [`rnaseq-de-${key}.html`, "RNA-seq"],
    steps: [
      ["Read the file", 3, "Each variant has a chromosome, a position, the base in the reference and the base found instead. The quality says how sure the caller is. The genotype covers both copies of the chromosome: 0 is the reference and 1 is the new base, so 0/1 means that one copy has changed. Turn the variants into a table, and everything you know about tables works here too."],
      ["What kinds are there?", 2, "A SNP is one base changed into another. An indel adds or removes bases. This counts every new allele, so a place where both copies changed in different ways counts twice: 16 places give 17."],
      ["Keep the calls you can trust", 2, "The caller marks its own doubts: keep the variants it passed. Then ask for a quality of at least 30, which is one chance in 1,000 of being wrong."],
      ["How many reads are behind each one?", 3, "DP, the depth, is how many reads cover the place. With only a few reads, chance can look like a variant, so leave out those with fewer than 10. <code>allele_freq</code> takes the number out of the INFO column; without the <code>DP</code> it gives AF, the share of the reads with the new base."],
      ["Transitions and transversions", 1, "Changes between A and G, or between C and T, are transitions; all others are transversions. Transitions are more common in nature. Over a whole human genome the ratio is about 2, and a much lower one is a sign of false calls. With 12 variants it does not mean much yet."],
      ["One copy or both?", 2, "A variant is homozygous when both copies of the chromosome have the same new base, 1/1, and heterozygous when the two copies differ, 0/1. The genotype 1/2 is the place with two new alleles. Its copies differ, so it counts as heterozygous. One person usually has more heterozygous variants than homozygous ones."],
      ["Count for each chromosome", 1, "Count the rows for each value of a column."],
      ["Which genes are they in?", 2, "Put the variants beside a list of genes and keep the overlaps. Take care with the positions: VCF counts from 1, while gene files in BED format count from 0 and leave the end out. So a variant at 100 goes from 99 to 100. The genes here are made up."],
      ["Save the good ones", 1, "Write the variants you kept to a new VCF file, and read it back to check."],
    ],
    notes: {
      python: { 1: "<code>to_dicts()</code> gives the rows as ordinary dictionaries.",
        6: "<code>count_by()</code> gives a list of dictionaries with a <code>key</code> and a <code>count</code>, most frequent first." },
      r: { 1: "<code>to_table()</code> gives an ordinary data frame.",
        6: "<code>count_by()</code> gives a list with a <code>key</code> and a <code>count</code> in each item, most frequent first. <code>counts</code>, in the setup, makes one line of it.",
        8: "The <code>L</code> makes a whole number, which is what positions are." },
      javascript: { 1: "<code>toRows()</code> gives one object per row.",
        2: "<code>alleles</code>, in the setup, makes a variant for each new allele, and <code>isSnp()</code> and <code>isIndel()</code> say what it is.",
        6: "<code>countBy()</code> gives an array of objects with a <code>key</code> and a <code>count</code>, most frequent first." },
      csharp: { 6: "<code>CountBy</code> gives records with a <code>key</code> and a <code>count</code>, most frequent first. <code>Counts</code>, in the setup, makes one line of them." },
      go: { 1: "<code>rows</code>, from the setup, gives one map per row.",
        6: "<code>CountBy</code> gives maps with a <code>key</code> and a <code>count</code>, most frequent first. <code>counts</code>, in the setup, makes one line of them.",
        8: "Whole numbers in a table come back as <code>int64</code>." },
      dart: { 1: "<code>toRecords()</code> gives one map per row.",
        6: "<code>countBy()</code> gives maps with a <code>key</code> and a <code>count</code>, most frequent first. <code>counts</code>, in the setup, makes one line of them." },
      c: { 1: "<code>call</code>, <code>column</code>, <code>item</code> and <code>field</code> are in the setup. Every result is JSON text.",
        6: "<code>print_counts</code>, in the setup, counts the rows for each value you name.",
        8: "The positions are written as a table of their own, and <code>bind_cols</code> puts the two side by side.",
        9: "Every value from <code>call</code> is yours to free." },
    },
  },
  {
    slug: "rnaseq-de", title: "RNA-seq", area: "workflows", file: "steroid_genes", project: "rnaseq", data: "airway_counts.tsv", data2: "airway_samples.tsv", dataName: "the data", cLibraries: " -lm",
    description: (name) => `Find the genes a steroid switches on or off in a real RNA-seq study in ${name}, in nine short steps, with every answer checked against limma and SciPy.`,
    javascript: "BioLang writes files only in a session opened with <code>write: true</code>.",
    intro: `Many asthma inhalers contain a steroid. Which genes does it switch on or off in the muscle of the airways?
          <a href="https://doi.org/10.1371/journal.pone.0099625">Himes and colleagues (2014)</a> grew muscle cells from
          four people, treated half of each with the steroid dexamethasone, and counted the RNA of every gene. In nine
          steps you go from their counts to a list of genes.`,
    count: "nine", pythonTool: "SciPy", rTool: "limma",
    checkedWith: "SciPy and limma, the second being one of the tools most\n          people use for this in R",
    before: (lang) => dataNote(lang, "airway_counts.tsv", "the real counts of the study (2.3 MB)", "airway_samples.tsv", "which says what each sample is"),
    back: (key) => [`variant-analysis-${key}.html`, "Variants"],
    next: (key, name) => `Next: <a href="protein-analysis-${key}.html" class="text-violet-400 hover:underline">Proteins in ${name}</a>: haemoglobin, and the one change behind sickle cell.`,
    forward: (key) => [`protein-analysis-${key}.html`, "Proteins"],
    steps: [
      ["Read the counts and the samples", 1, "The first table has a row for each gene and a column for each sample. Each number is how many pieces of RNA came from that gene. The second table has a row for each sample: whose cells they are, and whether they were treated (trt) or not (untrt)."],
      ["Leave out genes with hardly any reads", 1, "Most of the 63,677 genes are silent in these cells. They can tell you nothing, and each one tested makes the correction in step 6 harder. Keep those with at least 10 reads in at least four samples, as there are four samples of each kind."],
      ["How deeply was each sample sequenced?", 8, "One sample has twice as many reads as another, because more of it went through the machine. A size factor says how much deeper a sample is than the typical one. It is the middle value over all genes, so a few very busy genes cannot pull it along as they would pull a total."],
      ["Make the samples comparable", 1, "Divide each count by the size of its sample and write it as counts per million. Then take the logarithm to base 2: a difference of 1 now means twice as much, and \u22121 half as much. The 1 that is added keeps a count of zero from going wrong."],
      ["Describe the experiment", 0, "People differ. Each person gave one treated and one untreated sample, so compare within the person. <code>~ cell + dex</code> says just that: allow for whose cells they are, then ask about the steroid. The untreated samples are the reference, so a positive answer means more RNA with the steroid."],
      ["Test every gene", 1, "Fit the same small model to each gene. With only eight samples, the spread of a single gene is a poor guess, so the test borrows from the spread of all the others. This is the method of limma. With 16,139 tests, hundreds would look interesting by chance, so use the adjusted p-value."],
      ["Up or down, and by how much?", 2, "A change can be certain and still be tiny. Look at the size as well: 1 or more is at least twice as much RNA, and \u22121 or less is at most half."],
      ["Look at genes named in the paper", 4, "Always check a result against something already known. The paper calls the first three genes well known for answering to steroids. The fourth, CRISPLD2, had been studied less, and the authors measured it again in two other ways and found more of it. Here all four go up, six to nine times."],
      ["Save the genes that changed", 1, "Write them to a CSV file, which a spreadsheet can open, and read it back to check."],
    ],
    notes: {
      python: { 1: "<code>col()</code> gives a column as an ordinary list.",
        4: "<code>table()</code> makes a table from a dictionary of lists." },
      r: { 1: "R can read the files itself. A data frame goes to any BioLang function as it is.",
        4: "<code>Map</code> goes through the columns and the size factors together." },
      javascript: { 1: "A table over 1 MB stays in BioLang's memory. You use it like any other, with <code>col()</code> and <code>nrow()</code>.",
        4: "<code>table()</code> makes a table from an object of arrays." },
      csharp: { 3: "<code>Numbers</code>, in the setup, makes an ordinary array of a column.",
        4: "<code>Wire.Columns</code> makes a table from names and lists." },
      go: { 3: "The first value of each row is the name of the gene, so the counts start at 1.",
        6: "The test gives a map, and <code>results</code> is its table." },
      dart: { 4: "Dart has only the natural logarithm, so divide by <code>ln2</code>.",
        6: "The test gives a map, and <code>results</code> is its table." },
      c: { 1: "<code>call</code>, <code>part</code>, <code>column</code> and <code>item</code> are in the setup. Every result is JSON text.",
        4: "<code>log_list</code>, in the setup, goes through a column and writes the new one. <code>bind_cols</code> adds it to the table.",
        6: "The test gives a record, and <code>part</code> takes the table out of it.",
        9: "Every value from <code>call</code> and <code>part</code> is yours to free." },
    },
  },
  {
    slug: "protein-analysis", title: "Proteins", area: "sequences", file: "haemoglobin", project: "proteins", data: "haemoglobin.fasta", dataName: "the proteins",
    description: (name) => `Weigh a protein, find its cysteines, make the sickle cell change and compare human with mouse in ${name}, in nine short steps, with every answer checked against Biopython and Bioconductor.`,
    javascript: "BioLang writes files only in a session opened with <code>write: true</code>.",
    intro: `Haemoglobin carries oxygen in your blood. It is built from two alpha and two beta chains. In sickle cell
          disease a single amino acid of the beta chain is different. In nine steps you read the chains, measure them,
          make that change yourself, and compare them with each other and with a mouse's.`,
    count: "nine",
    checkedWith: "Biopython and Bioconductor, the tools most people use\n          for this in Python and R",
    before: (lang) => dataNote(lang, "haemoglobin.fasta", "three proteins from\n          <a href=\"https://www.uniprot.org/\">UniProt</a>"),
    back: (key) => [`rnaseq-de-${key}.html`, "RNA-seq"],
    next: (key, name) => `Next: <a href="enrichment-${key}.html" class="text-violet-400 hover:underline">Enrichment in ${name}</a>: from a list of genes to the pathways they share.`,
    forward: (key) => [`enrichment-${key}.html`, "Enrichment"],
    steps: [
      ["Read the proteins", 3, "A FASTA file has a name and a sequence for each protein, with one letter for each amino acid. UniProt puts three things in the name, with bars between them; the last is the one to read. The file holds the human alpha and beta chains and the beta chain of a mouse."],
      ["What is it made of?", 1, "Count the letters of the human beta chain. L is leucine, the most common here together with valine. H is histidine: one of them holds the iron that binds oxygen. C is cysteine."],
      ["Weight and charge", 3, "The weight is in kilodaltons; one dalton is about the weight of a hydrogen atom. The isoelectric point is the pH at which the protein has no net charge. Laboratories use both to separate proteins."],
      ["Find a letter", 1, "Where are the two cysteines? BioLang counts from 0, so add 1 to count as biologists do. Older papers leave out the first amino acid, M, which the cell cuts off: what they call cysteine 93 is number 94 here."],
      ["Make the sickle cell change", 2, "The seventh letter, E, becomes V. That is all. Older papers call it number 6, again without the M."],
      ["What does the change do?", 3, "BLOSUM62 is a table of how often one amino acid takes the place of another in related proteins. A swap seen more often than chance scores above zero, as E to D does. E to V is below zero. E has a negative charge and V has none, so the charge at pH 7 goes up by one. The hydropathy goes up too: the protein avoids water a little more. Once the blood has given up its oxygen, that V fits into a pocket of the next molecule, and the molecules join into long fibres."],
      ["Align the two chains", 1, "Alpha and beta differ in length, so gaps are needed to line them up. An alignment adds the BLOSUM62 scores and subtracts for gaps: 10 for each gap and 1 for each letter in it. Unrelated chains of this length would score far lower: these two come from the same ancestral gene."],
      ["Compare with the mouse", 2, "The two beta chains have the same length and need no gaps. Four in five letters are the same, although the last shared ancestor of people and mice lived more than 60 million years ago. The differences are written as biologists write them: P6D has P in the human at place 6, and D in the mouse."],
      ["Save a table", 1, "Put the names and weights in a table, write it to a CSV file, and read it back to check."],
    ],
    notes: {
      python: { 5: "<code>str()</code> gives the letters as text, and <code>bl.Protein</code> makes a protein of text." },
      r: { 5: "<code>bl_protein()</code> makes a protein of text.",
        7: "The numbers are written with an L, which makes them whole numbers in R." },
      javascript: { 5: "<code>String()</code> gives the letters as text, and <code>bl.protein()</code> makes a protein of text." },
      csharp: { 5: "A protein is JSON with its letters under <code>$protein</code>. <code>Wire.Protein</code> makes one of text." },
      go: { 5: "<code>biolang.Protein</code> is a kind of string, so it can be cut and joined like one." },
      dart: { 5: "<code>toString()</code> gives the letters as text, and <code>Protein()</code> makes a protein of text." },
      c: { 1: "<code>call</code>, <code>item</code>, <code>field</code> and <code>text_of</code> are in the setup. Every result is JSON text.",
        9: "Every value from <code>call</code> is yours to free." },
    },
  },
  {
    slug: "enrichment", title: "Enrichment", area: "workflows", file: "pathways", project: "enrichment", data: "steroid_results.csv", data2: "reactome.gmt", dataName: "the data",
    description: (name) => `Find which of 1,567 pathways a steroid turns down in ${name}, with the hypergeometric test in nine short steps, every answer checked against SciPy and R.`,
    javascript: "BioLang writes files only in a session opened with <code>write: true</code>.",
    intro: `The RNA-seq tutorial ended with a list of genes that a steroid changes in the muscle of the airways. A list
          of genes is hard to read. Enrichment asks which pathways it touches more often than chance would. In nine steps
          you test it against the pathways of <a href="https://reactome.org/">Reactome</a>.`,
    count: "nine", pythonTool: "SciPy", rTool: "Base R",
    checkedWith: "SciPy and R's own hypergeometric test",
    before: (lang) => dataNote(lang, "steroid_results.csv", "the results of the RNA-seq tutorial for every gene", "reactome.gmt", "the pathways of Reactome, version 98 (1 MB)"),
    back: (key) => [`protein-analysis-${key}.html`, "Proteins"],
    next: (key, name) => `Next: <a href="visualization-${key}.html" class="text-violet-400 hover:underline">Plots in ${name}</a>: the same genes as pictures.`,
    forward: (key) => [`visualization-${key}.html`, "Plots"],
    steps: [
      ["Read the results for every gene", 1, "Each row is a gene: its name, its change as a logarithm to base 2, and its adjusted p-value. You need every gene that was measured, not only those that changed, as step 4 shows."],
      ["Take the genes that were turned down", 1, "Keep those with an adjusted p-value below 0.05 and at most half as much RNA. Genes that went up and genes that went down usually tell different stories, so test them apart."],
      ["Read the pathways", 1, "A GMT file has a pathway on each line: its name, an identifier, and its genes, with tabs between them. Most collections of gene sets come in this format, so you can use another one in the same way."],
      ["Keep only what could have been found", 2, "This is the step people most often get wrong. A gene that is silent in these cells could never be on your list, so it must not count. The background is the genes that were measured and are in at least one pathway. Then leave out very small pathways, which say little, and very large ones, which are too general."],
      ["Look at one pathway", 1, "Interleukins 4 and 13 are signals of the immune system that take part in asthma. Of the 74 genes of their pathway, 10 are on your list. If the list had been drawn by chance, you would expect one or two."],
      ["Could that be luck?", 1, "Think of a bag with 7,985 balls, 74 of them red. Draw 144. How likely are 10 red ones or more? That is the hypergeometric test. <code>phyper</code> gives the chance of at most so many, so ask for 9 and take the answer from 1."],
      ["Test every pathway", 1, "With 1,567 tests, about 80 would have a p-value below 0.05 by chance alone. The adjusted p-value, called <code>fdr</code> here, allows for that."],
      ["Read the top of the list", 5, "The first three overlap: each lies inside the one before, so they are one finding and not three. The fourth is the pathway of step 5. A newer asthma medicine, <a href=\"https://doi.org/10.1056/NEJMoa1804092\">dupilumab</a>, blocks it on purpose. Enrichment tells you where to look. It does not prove that a pathway is switched off."],
      ["Save the pathways", 1, "Write them to a CSV file, which a spreadsheet can open, and read it back to check."],
    ],
    notes: {
      python: { 4: "A set makes looking up a gene fast.",
        7: "<code>enrich()</code> takes the genes, the pathways and the size of the background, and gives a table with the best first." },
      r: { 6: "The L in <code>1L</code> makes a whole number in R.",
        7: "<code>enrich()</code> takes the genes, the pathways and the size of the background, and gives a data frame with the best first." },
      javascript: { 3: "<code>readGmt()</code> gives an object with an array of genes for each pathway.", 4: "A <code>Set</code> makes looking up a gene fast." },
      csharp: { 3: "A map is JSON with its values under <code>$map</code>.",
        7: "<code>Enrich</code> takes the genes, the pathways and the size of the background, and gives a table with the best first." },
      go: { 4: "<code>among</code> and <code>setOf</code> are in the setup.",
        7: "<code>Enrich</code> takes the genes, the pathways and the size of the background, and gives a table with the best first." },
      dart: { 7: "<code>enrich()</code> takes the genes, the pathways and the size of the background, and gives a table with the best first." },
      c: { 1: "<code>call</code>, <code>number</code> and <code>column</code> are in the setup. Every result is JSON text.",
        4: "<code>read_list</code> takes the texts out of JSON. <code>among</code> looks genes up in a sorted list, which is fast. <code>sets</code> is the JSON text that step 7 sends.",
        7: "<code>enrich</code> takes the genes, the pathways and the size of the background, and gives a table with the best first.",
        9: "Every value from <code>call</code> is yours to free." },
    },
  },
  {
    slug: "visualization", title: "Plots", area: "visualization", file: "steroid_plots", project: "plots", data: "steroid_results.csv", data2: "steroid_levels.csv", dataName: "the data", cLibraries: " -lm",
    description: (name) => `Draw a histogram, a volcano plot, a heatmap and a box plot of a real RNA-seq study in ${name}, in five short steps, every number checked against pandas and R.`,
    javascript: "BioLang writes files only in a session opened with <code>write: true</code>.",
    intro: `A table of 14,981 genes is too much to read, but a picture of it is not. In five steps you draw the results of
          the RNA-seq tutorial four ways: a histogram, a volcano plot, a heatmap and a box plot. Each picture is an
          SVG file, which a browser opens and which stays sharp at any size.`,
    count: "five", pythonTool: "pandas and Matplotlib", rTool: "ggplot2",
    checkedWith: "Matplotlib and ggplot2, the tools most people use to draw plots in Python and R",
    checkedMore: "That test is about the numbers. Matplotlib and ggplot2 draw in their own style, but BioLang draws exactly the same file in every language.",
    before: (lang) => dataNote(lang, "steroid_results.csv", "the results of the RNA-seq tutorial for every gene", "steroid_levels.csv", "how active the 20 genes at its top are in each sample"),
    back: (key) => [`enrichment-${key}.html`, "Enrichment"],
    next: (key, name) => `Next: <a href="multispecies-${key}.html" class="text-violet-400 hover:underline">Comparing species in ${name}</a>: one gene of six primates, and the tree it gives.`,
    forward: (key) => [`multispecies-${key}.html`, "Comparing species"],
    steps: [
      ["Read the results for every gene", 1, "Each row is a gene: its name, its change as a logarithm to base 2, and its adjusted p-value. A change of 1 means twice as much RNA with the steroid, and -1 half as much."],
      ["Draw a histogram of the changes", 1, "Look at this first. A histogram counts how many genes lie in each range of change. A drug should leave most genes alone, so expect one tall peak at 0. A peak anywhere else often means that the samples were not made comparable."],
      ["Draw a volcano plot", 1, "Each point is a gene. Right of the middle it went up, left of it down, and the higher it is, the harder it is to explain by chance. The colours mark the genes that at least doubled or halved with an adjusted p-value below 0.05. Those are the genes that the program counts."],
      ["Draw a heatmap of the top genes", 1, "Each row is a gene and each column a sample. Some genes are always far more active than others and would hide the rest, so turn each row into z-scores: how many standard deviations a sample is from the mean of its gene. Every row then uses the same colours. The two halves look very different, but these 20 genes were picked for that, so the heatmap is no proof by itself."],
      ["Look at one gene", 2, "PER1 is part of the body clock, and steroids are known to switch it on. Here the levels are logarithms to base 2, so a rise of 3 is eight times as much RNA. A box shows the median and the middle half of the values. With four samples in each group, draw the points as well, so that readers can see how few there are."],
    ],
    figures: {
      2: ["steroid-histogram.png", 800, 600, "Histogram with one tall, narrow peak at 0 and almost nothing beyond -2 and 2"],
      3: ["steroid-volcano.png", 800, 600, "Volcano plot: grey points in a V shape, red points at the upper right and blue ones at the upper left"],
      4: ["steroid-heatmap.png", 800, 600, "Heatmap of 20 genes in 8 samples: most rows are dark for the untreated samples and bright for the treated ones"],
      5: ["steroid-boxplot.png", 700, 700, "Box plot of PER1: the treated samples lie around 6 and the untreated ones around 3"],
    },
    notes: {
      python: { 4: "<code>to_dicts()</code> gives each row as a dict.",
        5: "<code>layered_plot()</code> draws one layer on top of another, here points on boxes." },
      r: { 2: "<code>invisible()</code> keeps R from printing the name of the file.",
        5: "<code>layered_plot()</code> draws one layer on top of another, here points on boxes." },
      javascript: { 5: "<code>layeredPlot()</code> draws one layer on top of another, here points on boxes." },
      csharp: { 5: "<code>LayeredPlot</code> draws one layer on top of another, here points on boxes." },
      go: { 2: "<code>options</code> and <code>must</code> are in the setup.",
        5: "<code>LayeredPlot</code> draws one layer on top of another, here points on boxes." },
      dart: { 5: "<code>layeredPlot()</code> draws one layer on top of another, here points on boxes." },
      c: { 1: "<code>call</code>, <code>number</code>, <code>column</code> and <code>save</code> are in the setup. Every result is JSON text.",
        2: "A picture is a JSON text too, so it goes to <code>save_svg</code> as it is.",
        5: "<code>layered_plot</code> draws one layer on top of another, here points on boxes." },
    },
  },
  {
    slug: "multispecies", title: "Comparing species", area: "sequences", file: "apes", project: "apes", data: "primate_cytb.fa", dataName: "the genes",
    description: (name) => `Find our closest relative among the apes in ${name}: compare one gene of six primates, translate it and build a tree, in seven short steps checked against Biopython and ape.`,
    javascript: "BioLang writes files only in a session opened with <code>write: true</code>.",
    intro: `Species that split recently have had less time to become different. So the same gene, read in several species,
          tells you how they are related. In seven steps you compare one gene of a human, four apes and a macaque, and
          build the tree.`,
    count: "seven", pythonTool: "Biopython", rTool: "Biostrings and ape",
    checkedWith: "Biopython, and with Biostrings and ape in R",
    before: (lang) => dataNote(lang, "primate_cytb.fa", "the cytochrome b gene of six primates, from the RefSeq database"),
    back: (key) => [`visualization-${key}.html`, "Plots"],
    next: (key, name) => `Next: <a href="streaming-${key}.html" class="text-violet-400 hover:underline">Streaming in ${name}</a>: files that are too big to load.`,
    forward: (key) => [`streaming-${key}.html`, "Streaming"],
    steps: [
      ["Read the same gene of six species", 1, "Cytochrome b helps cells to make energy from food. Its gene is in the mitochondria, which have DNA of their own. That DNA changes faster than the rest, so even close relatives differ. In all six species the gene has the same length, and its letters line up without gaps."],
      ["Compare each gene with the human one", 5, "Count the places where the letters differ. The chimpanzee is closest, with the gorilla not far behind. The macaque is a monkey and not an ape, and it differs the most."],
      ["Translate the genes", 1, "Mitochondria read the genetic code a little differently: TGA stands for an amino acid, not for a stop. NCBI calls this code table 2. With the standard code the protein ends after 29 letters, which is how you notice the mistake."],
      ["Compare the proteins", 1, "Here the gibbon looks closer to us than the orangutan, although the DNA says otherwise. A protein is shorter, and many changes in the DNA do not show in it. One list of differences is weak evidence."],
      ["Measure every pair", 1, "So far you only compared with the human. A distance matrix has the share of differing letters for every pair of species: 15 pairs instead of five."],
      ["Build the tree", 1, "Neighbour joining looks at all the pairs, and joins two branches at a time. It does not say where the tree begins, so put the root on the macaque, which is known to have split off first. Each pair of brackets is a group: human and chimpanzee are together in the innermost one."],
      ["Draw the tree", 0, "The longer a line from left to right, the more the gene has changed. The short lines in the middle mean that the human, the chimpanzee and the gorilla split within a short time. One gene cannot settle such an order. Whole genomes agree with this tree, but <a href=\"https://doi.org/10.1038/nature10842\">in about 30% of the genome</a> the gorilla is closer to us or to the chimpanzee than we two are to each other."],
    ],
    figures: {
      7: ["primate-tree.png", 600, 400, "Tree of six primates: the macaque branches off first, then the gibbon, the orangutan and the gorilla; human and chimpanzee are a pair"],
    },
    notes: {
      python: { 5: "The rows are numbered from 0, so 1 and 2 are the chimpanzee and the gorilla." },
      r: { 5: "The result is an R matrix, with rows numbered from 1. The chimpanzee and the gorilla are 2 and 3." },
      javascript: { 5: "The rows are numbered from 0, so 1 and 2 are the chimpanzee and the gorilla." },
      csharp: { 1: "A gene is JSON with its letters under <code>$dna</code>. You can pass it on as it is.",
        5: "The rows are numbered from 0, so 1 and 2 are the chimpanzee and the gorilla." },
      go: { 1: "<code>must</code> is in the setup.", 5: "The rows are numbered from 0, so 1 and 2 are the chimpanzee and the gorilla." },
      dart: { 5: "The rows are numbered from 0, so 1 and 2 are the chimpanzee and the gorilla." },
      c: { 1: "<code>call</code>, <code>number</code>, <code>item</code>, <code>text_of</code> and <code>differ</code> are in the setup. Every result is JSON text.",
        5: "The rows are numbered from 0, so 1 and 2 are the chimpanzee and the gorilla." },
    },
  },
  {
    slug: "streaming", title: "Streaming", area: "formats", file: "big_fastq", project: "big-fastq", data: "many_reads.fastq", dataName: "the reads",
    description: (name) => `Go through a FASTQ file that is too big to load in ${name}: read it in batches, stop early, and filter from file to file, in six short steps checked against Biopython and ShortRead.`,
    javascript: "BioLang writes files only in a session opened with <code>write: true</code>.",
    intro: `A sequencing run can be larger than your computer's memory. You can still work with it if you never load it whole:
          take some reads, use them, let them go, and take the next ones. In six steps you go through a file in batches,
          stop early, and filter it into a new file.`,
    count: "six", pythonTool: "Biopython", rTool: "ShortRead",
    checkedWith: "Biopython, and with ShortRead in R",
    before: (lang) => dataNote(lang, "many_reads.fastq", "20,000 made-up reads, about 3 MB. That is small enough to download, and the steps stay the same for a file of 100 GB"),
    back: (key) => [`multispecies-${key}.html`, "Comparing species"],
    next: (key) => `Next: <a href="databases-${key}.html" class="text-violet-400 hover:underline">Databases</a>, where you follow one mutation through NCBI, Ensembl, UniProt, KEGG and PDB.`,
    forward: (key) => [`databases-${key}.html`, "Databases"],
    steps: [
      ["Open the file and take a few reads", 2, "Opening reads nothing yet. Each time you ask for reads, only those come from the file. The stream remembers its place, so the next read is the fourth."],
      ["Go through the whole file in batches", 2, "Take 2,000 reads, add up what you need, and take the next 2,000 until none come. Only one batch is in memory at a time, so a longer file takes longer but needs no more memory."],
      ["Does anything change along the file?", 10, "Reads are in the order the machine made them, so a change along the file can show a problem with the run. Here the quality stays the same, but the GC content climbs from 36% to 63%. In a real file that would be a reason to stop and look. These reads were made that way on purpose."],
      ["Stop as soon as you have the answer", 1, "To find one read you don't have to read them all. When you stop asking, the rest of the file is never read."],
      ["Keep the good reads, from file to file", 2, "Keep the reads with at least 60 bases and a mean quality of at least 25. They go straight into a new file, so even the result never has to fit in memory. A read that is too short is counted as short, whatever its quality."],
      ["Check the new file", 1, "Read the new file back and compare: as many reads as you kept, and none shorter than 60 bases."],
    ],
    notes: {
      python: { 1: "<code>bl.stream_take</code> gives a list of dicts.", 4: "A stream also works in a <code>for</code> loop, one read at a time." },
      r: { 1: "<code>bl$stream_take</code> gives a list with one list for each read. Write whole numbers as <code>3L</code>.", 4: "R asks for 1,000 reads at a time here, because a call for every read would be slow." },
      javascript: { 1: "A read is an object, with its letters in <code>seq</code>. BioLang keeps the stream until you call <code>dispose</code>.", 2: "The generator <code>batchesOf</code> is used in every step after this one. Its <code>finally</code> also runs when a loop stops early. Results over 1 MB stay inside BioLang and come back as a handle, so keep the batches small enough: 2,000 reads of 75 bases are about half of that." },
      csharp: { 1: "<code>BatchesOf</code>, in the setup, gives one batch after another. A read is JSON.", 4: "<code>First</code> stops asking for batches when it has found its read." },
      go: { 1: "<code>must</code> and <code>inBatches</code> are in the setup. A read is a <code>map[string]any</code>.", 4: "Return <code>false</code> to stop." },
      dart: { 1: "<code>batchesOf</code>, in the setup, gives one batch after another. A read is a <code>Map</code>.", 4: "<code>break</code> ends the loop, and no more batches are read." },
      c: { 1: "C reads the file itself, four lines for each read, so it needs no stream. <code>next</code> and the other helpers are in the setup.", 3: "One read is in memory at a time, so there are no batches, only a count up to 2,000." },
    },
  },
  {
    slug: "databases", title: "Databases", area: "formats", file: "databases", project: "databases",
    description: (name) => `Query NCBI, Ensembl, UniProt, KEGG and PDB from ${name}: follow the mutation behind sickle cell from the gene to the protein's structure, in ten short steps checked against Biopython and Bioconductor.`,
    javascript: "BioLang asks the databases through <code>curl</code>, which Windows 10 and later, macOS and most Linux systems have.",
    intro: `What is known about a gene is spread over many public databases. In ten steps you follow one mutation through them:
          the change of a single base that causes sickle cell disease. You start with a gene's name, and end with the structure
          of the changed protein and the paper of 1956 that found the difference. You need an internet connection.`,
    count: "ten", pythonTool: "Biopython", rTool: "Bioconductor",
    checkedWith: "Biopython, and with Bioconductor in R",
    tested: "All of them\n          were run on 14 December 2026, and",
    checkedMore: "The databases grow, so one day a line can differ.",
    before: () => "",
    back: (key) => [`streaming-${key}.html`, "Streaming"],
    next: (key) => `Next: <a href="knowledge-graphs-${key}.html" class="text-violet-400 hover:underline">Knowledge graphs</a>, where you see what p53 holds together.`,
    forward: (key) => [`knowledge-graphs-${key}.html`, "Knowledge graphs"],
    steps: [
      ["Find the gene at NCBI", 2, "<code>HBB</code> is the gene for beta globin, a part of haemoglobin. The search gives numbers, and a second question gives what they stand for. Two genes are found, because <code>HBB</code> was once also a name for a keratin gene. So always look at what a search found."],
      ["See where it is in the genome", 2, "Ensembl knows the gene's place, and its main transcript: the version of the gene that most work refers to. The gene is on the reverse strand, so its letters are the opposite ones of those in the genome. You need that in step 7."],
      ["Get the bases that code for the protein", 1, "A coding sequence starts with <code>ATG</code>, ends with a stop codon (here <code>TAA</code>), and its length can be divided by three: 444 bases are 148 codons."],
      ["Translate them, and compare with UniProt", 1, "The 147 amino acids are the same as those of entry P68871 in UniProt, letter for letter. So the two databases mean the same protein, and you can use them together."],
      ["See what the protein does", 2, "It carries oxygen from the lungs to the rest of the body."],
      ["Change one base", 2, "In sickle cell disease, the <code>A</code> in the middle of codon 7 is a <code>T</code>. That one letter turns glutamic acid (<code>E</code>) into valine (<code>V</code>). Older books say position 6, because they don't count the <code>M</code> at the start."],
      ["See what Ensembl predicts", 1, "The same change, written as a place in the genome: chromosome 11, base 5,227,002, from <code>T</code> to <code>A</code>. It is <code>T</code> to <code>A</code> here and <code>A</code> to <code>T</code> in the gene, because the gene is on the reverse strand. Ensembl calls it a missense variant: it changes an amino acid. The effect is only &ldquo;moderate&rdquo;, as the prediction knows the kind of change and not the disease."],
      ["See what is known about that place", 4, "UniProt lists four variants at position 7. Two of them are called <code>rs334</code>, since that name stands for a place in the genome and not for one change. <code>SKCA</code> is sickle cell disease. One copy of the gene with this change protects against malaria, which is why it is common where malaria is."],
      ["Find its pathways", 2, "KEGG has the gene in two pathways, and one of them is malaria."],
      ["See the structure, and the paper", 2, "Entry 2HBS in the Protein Data Bank is the structure of haemoglobin with the change. And in 1956 Vernon Ingram showed that the two forms of haemoglobin differ in one small piece. A year later he knew which amino acid it was."],
    ],
    notes: {
      python: { 1: "<code>bl.ncbi_summary</code> gives a list of dicts, with the fields NCBI sends.", 4: "<code>bl.dna</code> makes a sequence of the letters, and <code>bl.translate</code> a protein." },
      r: { 1: "<code>bl$ncbi_summary</code> gives a list with one list for each gene.", 5: "<code>function</code> is a word of R itself, so write <code>entry[[\"function\"]]</code>." },
      javascript: { 1: "<code>bl.ncbiSummary</code> gives an array of objects, with the fields NCBI sends.", 4: "<code>bl.dna</code> makes a sequence of the letters, and <code>bl.translate</code> a protein." },
      csharp: { 1: "The answers are JSON: <code>item[\"name\"]</code> gives a field.", 4: "<code>bl.Dna</code> makes a sequence of the letters, and <code>bl.Translate</code> a protein." },
      go: { 1: "<code>must</code> is in the setup. A gene is a <code>map[string]any</code>.", 4: "<code>biolang.DNA</code> makes a sequence of the letters, and <code>Translate</code> a protein." },
      dart: { 1: "The answers are lists of maps.", 4: "<code>Dna</code> makes a sequence of the letters, and <code>translate</code> a protein." },
      c: { 1: "The answers are JSON text. <code>call</code> and <code>text_of</code>, in the setup, ask a question and take one field out.", 7: "One transcript after another is looked at, until it is the main one of step 2." },
    },
  },
  {
    slug: "knowledge-graphs", title: "Knowledge graphs", area: "workflows", file: "graphs", project: "graphs", data: "p53_interactions.tsv", dataName: "the interactions",
    description: (name) => `Work with a protein network in ${name}: neighbours, hubs, shortest paths, and what falls apart without p53, in ten short steps checked against networkx and igraph.`,
    intro: `Proteins work by touching each other, and a graph is the way to ask about that: who touches whom, how far apart two of
          them are, and what one of them holds together. In ten steps you build the network around p53, the protein that is changed
          in about half of all cancers, and then take p53 away.`,
    count: "ten", pythonTool: "networkx", rTool: "igraph",
    checkedWith: "networkx, and with igraph in R, the tools most people use for this",
    before: () => `        <p>The file holds 29 interactions between 19 human proteins, from <a href="https://string-db.org/" class="text-violet-400 hover:underline">STRING</a> 12.0 (CC BY 4.0).
          All of them are physical: the two proteins touch. The score says how sure STRING is, and here it is always 0.9 or more.</p>\n`,
    back: (key) => [`databases-${key}.html`, "Databases"],
    next: (key) => `Next: <a href="tumor-scores-${key}.html" class="text-violet-400 hover:underline">Tumor scores</a>, where you score two tumors by their repeats and their mutations.`,
    forward: (key) => [`tumor-scores-${key}.html`, "Tumor scores"],
    steps: [
      ["Read which proteins touch each other", 1, "Each line of the file has two proteins and a score."],
      ["Make a graph of the surest ones", 1, "With a score of at least 0.95, 22 interactions are left. Adding one also adds its two proteins, so the graph needs nothing else, and all 19 proteins are still in it."],
      ["See what p53 touches", 2, "The gene of p53 is called <code>TP53</code>. BAX is not among the four, although p53 is known to switch it on: the graph holds what the file says and nothing more."],
      ["Find the best connected", 3, "BRCA1, not p53, has the most partners here. How well connected a protein looks depends on which ones you ask about, and this set has many that repair DNA."],
      ["Find a way through the network", 1, "The shortest way from RB1, which holds back the copying of DNA, to BAX, which starts the death of a cell. It goes through p53."],
      ["Find the parts it is made of", 3, "Inside a part, every protein can be reached from every other. There are three. The first cuts up a dying cell, and the last one starts the copying of DNA."],
      ["Look again with the less sure ones", 2, "With all 29, the part that cuts up the cell joins the large one, so a limit you choose can change the answer. CDKN1A is still not connected to p53, though it is one of the best known things p53 controls. p53 switches on its <em>gene</em>, and that is not two proteins touching."],
      ["Take p53 away", 5, "The large part falls into three, and each has its own work: BRCA1 and its neighbours repair DNA, BAX and BCL2 decide whether the cell dies, and E2F1, MDM2 and RB1 control its growth. This is why losing p53 does so much harm."],
      ["Look at one part by itself", 1, "Four proteins can have at most six interactions, and these four have all six. They work as one group to repair DNA that is broken right through."],
      ["Ask who controls whom", 2, "Here the edges have a direction, and the script names them itself. p53 switches on CDKN1A, which stops CDK2, and so on down to CCNE1, which starts the copying of DNA. There is no way back: a signal goes along the arrows only."],
    ],
    notes: {
      python: { 1: "<code>to_dicts</code> gives a list with one dict for each row.", 2: "A graph is a plain dict. <code>bl.add_edge</code> leaves it as it is and gives a new one, so keep what it gives." },
      r: { 1: "<code>bl$read_tsv</code> gives a data frame.", 2: "A graph is a plain list. <code>bl$add_edge</code> leaves it as it is and gives a new one, so keep what it gives." },
      javascript: { 1: "A table has <code>columns</code> and <code>rows</code>, and each row is an array.", 2: "A graph is a plain object. <code>bl.addEdge</code> leaves it as it is and gives a new one, which <code>reduce</code> hands to the next row." },
      csharp: { 2: "A graph is a <code>JsonObject</code>. <code>bl.AddEdge</code> leaves it as it is and gives a new one, so keep what it gives." },
      go: { 2: "<code>build</code> and <code>show</code> are in the setup. <code>AddEdge</code> leaves a graph as it is and gives a new one, so keep what it gives.", 10: "Where there is no way, <code>ShortestPath</code> gives <code>nil</code>." },
      dart: { 2: "A graph is a plain map. <code>bl.addEdge</code> leaves it as it is and gives a new one, which <code>fold</code> hands to the next row." },
      c: { 2: "<code>build</code>, <code>show</code> and <code>print_size</code> are in the setup. <code>add_edge</code> gives a new graph, so free the old one.", 10: "Where there is no way, <code>shortest_path</code> gives <code>null</code>." },
    },
  },
  {
    slug: "tumor-scores", title: "Tumor scores", area: "workflows", file: "tumor", project: "tumor-scores", data: "tumor_reference.fa",
    files: ["tumor_a.bam", "normal_a.bam", "tumor_b.bam", "normal_b.bam", "tumor_mutations.maf", "tumor_panel.bed"],
    description: (name) => `Score two tumors in ${name}: microsatellite instability from BAM files and tumor mutational burden from a MAF file, in ten short steps checked against Bioconductor.`,
    intro: `Two numbers say a lot about a tumor: how many of its short repeats have changed length, and how many mutations it has.
          In ten steps you work out both for two patients, from the reads and from a list of mutations. The patients are made up.
          These functions are for learning and research, and not for decisions about a real patient.`,
    count: "ten", rTool: "Bioconductor", pythonTool: null, checkedWith: "Biostrings and GenomicAlignments, from Bioconductor",
    before: () => `        <p>The seven files together are about 90 KB, and they are made up. Patient A's tumor cannot repair copying errors, and patient B's can.</p>\n`,
    back: (key) => [`knowledge-graphs-${key}.html`, "Knowledge graphs"],
    next: () => 'Next: <a href="../bio/tumors.html" class="text-violet-400 hover:underline">Tumor samples</a>, with every option of these functions.',
    forward: () => ["index.html", "All Tutorials"],
    steps: [
      ["Find the short repeats", 1, "A repeat is a short piece written many times in a row, such as <code>CACACACACA</code>. The machinery that copies DNA easily slips on one, and normally a repair system corrects it. Where that repair is broken, as in Lynch syndrome and some tumors, the repeats change length. The reference here is 30 short pieces with one repeat each."],
      ["See how long their units are", 4, "The repeated part, the unit, can be a single letter or a few. A single letter counts here from 10 copies on, and a longer unit from 5."],
      ["Compare the first tumor with blood", 1, "Your repeats may be longer or shorter than the reference, so a tumor is compared with the blood of the same person. For each repeat the reads are sorted by how long it is in them, and a test says whether tumor and blood differ. The score is the percentage that changed."],
      ["See what happened to them", 3, "The average length in the blood, and then in the tumor. All three became shorter. The averages are not whole numbers because the cells of a tumor don't all have the same length, and some of them are normal cells."],
      ["Do the same for the second patient", 1, "None changed, so the repair works in this tumor."],
      ["Read the mutations", 1, "A MAF file has one line for each mutation, with the gene, what it does to the protein, and how many reads show it. This one has both tumors."],
      ["Count them for each million bases", 2, "The number of mutations alone says little: the more you read, the more you find. So it is divided by the size of the regions that were read, here 1.1 million bases. Only mutations in those regions that change a protein count."],
      ["Leave out the doubtful ones", 2, "A mutation seen in two reads of 200 may be an error of the machine. With at least 25 reads at the place, and the change in 5% of them, 12 of patient A's are gone and none of patient B's. The limits change the result, so always give them with the number."],
      ["Count the silent ones too", 2, "Some laboratories also count mutations that leave the protein as it is, because they come from the same errors. Their numbers are higher, so compare a tumor only with others that were counted the same way."],
      ["Put both together", 2, "Many changed repeats and many mutations often go together: when the repair is broken, errors stay everywhere. Such tumors often respond to drugs that help the immune system to see them. The limit of 10 for both scores is a common one, but a laboratory chooses its own with samples it knows."],
    ],
    notes: {
      python: { 1: "A table from BioLang. <code>to_dicts</code> gives a list with one dict for each row.", 3: "<code>bl.msi_score</code> gives a dict. Its <code>sites</code> is a table with a row for each repeat.", 8: "The options are a dict." },
      r: { 1: "<code>bl$microsatellites</code> gives a data frame.", 3: "<code>bl$msi_score</code> gives a list. Its <code>sites</code> is a data frame with a row for each repeat.", 8: "The options are a list." },
      javascript: { 2: "<code>bl.col</code> gives one column as an array.", 3: "<code>bl.msiScore</code> gives an object. Its <code>sites</code> is a table with a row for each repeat.", 4: "<code>toRows</code> gives one object for each row." },
      csharp: { 3: "<code>bl.MsiScore</code> gives JSON: <code>a[\"score\"]</code> is a field.", 4: "<code>bl.Col</code> gives one column of a table.", 8: "The options are a <code>JsonObject</code>." },
      go: { 1: "<code>must</code>, <code>show</code> and <code>either</code> are in the setup.", 3: "<code>MsiScore</code> gives a <code>map[string]any</code>.", 4: "<code>Records</code> gives one map for each row.", 8: "The options are a map." },
      dart: { 3: "<code>bl.msiScore</code> gives a map. Its <code>sites</code> is a table with a row for each repeat.", 8: "The options are a map." },
      c: { 1: "A value is JSON text. <code>call</code>, <code>part</code> and <code>field</code>, in the setup, ask for one and take it apart. A table goes from one call straight to the next.", 8: "The options are a JSON object." },
    },
  },
];

/** The script in pieces: what comes before step 1, then the code of each step. */
function pieces(code, file, count) {
  const lines = code.trimEnd().split("\n");
  const at = [];
  lines.forEach((line, i) => {
    const m = /^\s*(?:#|\/\/|\/\*) Step (\d+)\b/.exec(line);
    if (m) at.push([i, Number(m[1])]);
  });
  if (at.length !== count || at.some(([, n], i) => n !== i + 1)) throw new Error(`${file}: its steps are not 1 to ${count}`);
  const dedent = (part) => {
    const depth = Math.min(...part.filter((l) => l.trim()).map((l) => /^\s*/.exec(l)[0].length));
    return part.map((l) => l.slice(depth)).join("\n").trim();
  };
  const steps = at.map(([i], k) => dedent(lines.slice(i + 1, at[k + 1]?.[0] ?? lines.length)
    .filter((l, n, all) => !(k === count - 1 && l === "}" && !all.slice(n + 1).some((x) => x.trim()) && /\.(go|dart|c)$/.test(file)))));
  // Copied step by step, a program whose setup opens main has to close it.
  if (/\.(go|dart|c)$/.test(file)) steps[count - 1] += "\n}";
  return { setup: lines.slice(0, at[0][0]).join("\n").trim(), steps };
}

/** The C# sample is a class the samples project runs by name; a program of its own is its body. */
function csharpProgram(code) {
  const usings = code.match(/^using .*;$/gm).join("\n");
  const top = code.slice(0, code.indexOf("using ")).trim();
  const body = /public static void Run\(\)\n {4}\{\n([\s\S]*?)\n {4}\}\n/.exec(code)[1];
  return `${top}\n${usings}\n\n${body.split("\n").map((l) => l.replace(/^ {8}/, "")).join("\n")}\n`;
}

/** The script as a reader runs it: its files are beside it, not in this samples repository's folders. */
const ownFolder = (code) => code.replace(/\bdata\/([\w.]+)/g, "$1").replace(/\bout\/\w+-((?:clean|good|treated|kept|changed|proteins|pathways|histogram|volcano|heatmap|boxplot|tree)\.\w+)/g, "$1");

const H2 = '<h2 class="text-2xl font-semibold text-white mt-10 mb-4">';
const chooser = (t, current) => `<p>
          <strong>Choose your language:</strong>
          ${[{ key: "", name: "BioLang" }, ...LANGUAGES].map((l) => l.key === current ? `<strong>${l.name}</strong>`
            : `<a href="${t.slug}${l.key && "-" + l.key}.html">${l.name}</a>`).join(", ")}
        </p>`;

/** The picture a step draws, as [file in docs/tutorials/img, width, height, what it shows]. */
const figure = (picture, prints) => picture ? `
        <p>${prints ? "And it" : "It"} draws:</p>
        <p><img src="img/${picture[0]}" alt="${picture[3]}" width="${picture[1]}" height="${picture[2]}" loading="lazy" class="w-full h-auto rounded"></p>` : "";

function page(t, lang, code, expected, references) {
  const download = lang.download(t);
  const shell = fs.readFileSync(path.join(repo, "docs", "tutorials", `${t.slug}.html`), "utf8").replace(/\r\n/g, "\n");
  for (const mark of ['        <h1 class=', "<!-- Run this tutorial -->", "      </article>"])
    if (!shell.includes(mark)) throw new Error(`${t.slug}.html has no ${mark}, which the pages in other languages are built around`);
  const answers = `${GITHUB}expected/${t.area}/${t.file}.txt`;
  const { setup, steps } = pieces(code, download, t.steps.length);
  let line = 0;
  const body = t.steps.map(([title, count, words], i) => {
    const output = expected.slice(line, line += count).join("\n");
    const panes = [{ name: lang.name, hl: lang.hl, code: steps[i] }, ...references.map((r) => ({ name: r.name, hl: r.hl, code: r.steps[i] }))]
      .map((p) => `          <div class="code-tab-pane" data-lang="${p.name}">
            ${pre(p.hl, p.code)}
          </div>`).join("\n");
    return `        ${H2}Step ${i + 1}: ${title}</h2>
        <p>${words}</p>
${t.notes[lang.key][i + 1] ? `        <p>${t.notes[lang.key][i + 1]}</p>\n` : ""}        <div class="code-tabs" data-verified-note="same output, tested" data-verified-href="${answers}">
${panes}
        </div>${count ? `
        <p>It prints:</p>
        ${pre("plaintext", output)}` : ""}${figure(t.figures?.[i + 1], count)}`;
  }).join("\n\n");

  const head = shell.slice(0, shell.indexOf('        <h1 class='))
    .replace(/<title>.*<\/title>/, `<title>${t.title} in ${lang.name} — BioLang</title>
  <meta name="description" content="${t.description(lang.name)}">`)
    .replace(`data-active="tutorials/${t.slug}"`, `data-active="tutorials/${t.slug}${t.menu ? `-${lang.key}` : ""}"`)
    .replace(/<span class="text-slate-300">(.*)<\/span>/, (_, name) => `<a href="${t.slug}.html" class="hover:text-violet-400">${name}</a><span class="mx-2">/</span>
        <span class="text-slate-300">${lang.name}</span>`);
  if (!head.includes(`<title>${t.title} in ${lang.name} `) || !head.includes(`<a href="${t.slug}.html" class="hover`)) throw new Error(`${t.slug}.html has changed: its head no longer fits`);
  let foot = shell.slice(shell.indexOf("      </article>"));
  // The BioLang page has no tabs of its own in some tutorials, so it may not load their script.
  if (!foot.includes("js/code-tabs.js")) foot = foot.replace(/( *<script src="\.\.\/\.\.\/js\/copy-code\.js"><\/script>\n)/, '$1  <script src="../../js/code-tabs.js"></script>\n');
  if (!foot.includes("js/code-tabs.js")) throw new Error(`${t.slug}.html has changed: no place for the tabs script`);
  const boxStart = shell.indexOf("<!-- Run this tutorial -->");
  let box = shell.slice(boxStart, shell.indexOf("</div>\n        </div>\n", boxStart)).trim() + "</div>\n        </div>";
  box = box.replace(/Download\s+<a href="[^"]*"([^>]*)>[^<]*<\/a>[\s\S]*?<\/div>/, (_, all) => ((a) => `Download
            <a href="scripts/${download}" download${a}>${download}</a>${t.files ? ` and its files
            (${[t.data, ...t.files].map((f) => `<a href="scripts/${f}" download${a}>${f}</a>`).join(",\n            ")})`
            : t.data ? ` and ${t.dataName},
            <a href="scripts/${t.data}" download${a}>${t.data}</a>${t.data2 ? ` and
            <a href="scripts/${t.data2}" download${a}>${t.data2}</a>` : ""}` : ""},
            follow the installing steps below, and run it. Or read it
            <a href="${GITHUB}${lang.source(t)}"${a}>on GitHub</a>.
          </div>`)(all.replace(" download", "")));
  if (!box.includes(`scripts/${download}`)) throw new Error(`${t.slug}.html has changed: its download box no longer fits`);
  const guide = { csharp: "dotnet" }[lang.key] ?? lang.key;

  return `${head}        <h1 class="text-4xl font-bold text-white mb-4">${t.title} in ${lang.name}</h1>
        <p class="text-lg text-slate-400 mb-8">
          ${t.intro}
        </p>

        ${chooser(t, lang.key)}

        ${box}

        ${H2}Installing</h2>
        <p>${typeof lang.needs === "function" ? lang.needs(t) : lang.needs}</p>
${lang.install ? `        ${pre(...lang.install(t))}\n` : ""}${lang.after ? `        <p>${lang.after}</p>\n` : ""}${t.before(lang)}        <p>${lang.place?.(t) ?? `Save the program as <code>${download}</code> and run it:`}</p>
        ${pre(...lang.run(t))}
${lang.more ? `        <p>${lang.more}</p>\n` : ""}
        ${H2}How the answers are checked</h2>
        <p>
          The same ${t.count} steps are also written with ${t.checkedWith ?? "Biopython and Bioconductor, the tools most people use\n          for this in Python and R"}. Every step below has a tab for each, so you can compare them. ${t.tested ?? "A test\n          runs all of them on Windows, macOS and Linux, and"} the ${lang.name} program ${t.tested ? "printed" : "must print"} exactly
          <a href="${answers}">what those two ${t.tested ? "printed" : "print"}</a>.${t.checkedMore ? ` ${t.checkedMore}` : ""}
        </p>

        ${H2}Setup</h2>
        <p>The program begins with this. The steps follow it, in order.</p>
        ${pre(lang.hl, setup)}

${body}

        <div class="rounded-xl border border-violet-500/30 bg-violet-500/5 p-6 mt-10">
          <h3 class="text-white font-semibold mb-2">Want to know more?</h3>
          <ul class="text-slate-400 text-sm">
            <li>${t.next(lang.key, lang.name)}</li>
            <li><a href="../tools/${guide}.html" class="text-violet-400 hover:underline">The ${lang.name === "C#" ? ".NET" : lang.name} guide</a>: values, errors and a small analysis.</li>
            <li><a href="../tools/${guide}-builtins.html" class="text-violet-400 hover:underline">Every function you can call from ${lang.name}</a></li>
            <li><a href="https://github.com/oriclabs/biolang-samples#samples" class="text-violet-400 hover:underline">More than 30 samples</a>: file formats, statistics, differential expression and more.</li>
            <li><a href="index.html" class="text-violet-400 hover:underline">More tutorials</a>, written in BioLang.</li>
          </ul>
        </div>

${foot.replace(/<nav class="mt-12[\s\S]*?<\/nav>/, `<nav class="mt-12 flex justify-between border-t border-slate-800 pt-6">
        <a href="${t.back ? t.back(lang.key)[0] : "index.html"}" class="text-violet-400 hover:text-violet-300 text-sm">&larr; ${t.back ? t.back(lang.key)[1] : "Tutorials Index"}</a>
        <a href="${t.forward(lang.key)[0]}" class="text-violet-400 hover:text-violet-300 text-sm">${t.forward(lang.key)[1]} &rarr;</a>
      </nav>`)}`;
}

const stale = [];
function put(file, text) {
  const target = path.join(repo, file);
  const binary = Buffer.isBuffer(text);
  if (fs.existsSync(target)) {
    const old = fs.readFileSync(target);
    if (binary ? old.equals(text) : old.toString("utf8").replace(/\r\n/g, "\n") === text) return;
  }
  stale.push(file);
  if (!check) {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, text);
  }
}
for (const t of TUTORIALS) {
  const expected = read("expected", t.area, `${t.file}.txt`).trimEnd().split("\n");
  if (expected.length !== t.steps.reduce((n, s) => n + s[1], 0)) throw new Error(`${t.slug}: the expected output does not have the lines its steps say`);
  const references = [[t.pythonTool === undefined ? "Biopython" : t.pythonTool, "python", `biopython/${t.area}/${t.file}.py`], [t.rTool ?? "Bioconductor", "r", `bioconductor/${t.area}/${t.file}.R`]]
    .filter(([name]) => name)
    .map(([name, hl, file]) => {
      const p = pieces(ownFolder(read(file)), file, t.steps.length);
      // Their small helper functions go with the first step.
      const setup = p.setup.replace(/^#.*\n#.*\n/, "").trim();
      return { name, hl, steps: [`${setup}\n\n${p.steps[0]}`, ...p.steps.slice(1)] };
    });
  for (const file of [t.data, t.data2, ...(t.files ?? [])])
    if (file) put(`docs/tutorials/scripts/${file}`, file.endsWith(".bam") ? fs.readFileSync(path.join(samples, "data", file)) : read("data", file));
  for (const lang of LANGUAGES) {
    const source = ownFolder(read(...lang.source(t).split("/")));
    const code = lang.key === "csharp" ? csharpProgram(source) : source;
    put(`docs/tutorials/scripts/${lang.download(t)}`, code);
    put(`docs/tutorials/${t.slug}-${lang.key}.html`, page(t, lang, code, expected, references));
  }
}
if (check && stale.length) {
  console.error(`out of date, run scripts/build-sdk-tutorials.mjs: ${stale.join(", ")}`);
  process.exit(1);
}
console.log(check ? "the SDK tutorial pages are up to date" : `wrote ${stale.length} files`);
