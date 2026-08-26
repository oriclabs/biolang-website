import assert from "node:assert/strict";
import {
  cellDirectives,
  executableSource,
  notebookName,
  parseNotebook,
  resolveNotebookUrl,
  safeResourceUrl,
  serializeNotebook,
} from "../js/notebook-format.js";

const source = `# Small notebook

An explanation.

\`\`\`biolang
let values = [2, 4, 8]
mean(values)
\`\`\`

\`\`\`python
print("shown, not run")
\`\`\`

## Result
`;
const cells = parseNotebook(source);
assert.deepEqual(cells.map(cell => cell.type), ["markdown", "code", "markdown"]);
assert.match(cells[2].source, /```python/);
assert.deepEqual(parseNotebook(serializeNotebook(cells)), cells);

const dashed = parseNotebook("# Setup\n---\nlet x = 3\n---\nDone");
assert.deepEqual(dashed.map(cell => cell.type), ["markdown", "code", "markdown"]);

assert.deepEqual(cellDirectives("# @hide-output\n# @echo\nlet x = 1"), {
  skip: false,
  hideCode: false,
  hideOutput: true,
  echo: true,
});
assert.equal(executableSource("# @skip\nlet x = 1"), "let x = 1");
assert.equal(notebookName("https://example.org/lesson?raw=1"), "lesson.bln");
assert.equal(resolveNotebookUrl("https://example.org/a.bln").href, "https://example.org/a.bln");
assert.equal(
  resolveNotebookUrl("https://github.com/oriclabs/demo/blob/main/lessons/one.bln").href,
  "https://raw.githubusercontent.com/oriclabs/demo/main/lessons/one.bln",
);
assert.throws(() => resolveNotebookUrl("javascript:alert(1)"));
assert.equal(safeResourceUrl("figure.png", "https://example.org/books/a.bln"), "https://example.org/books/figure.png");
assert.equal(safeResourceUrl("javascript:alert(1)", "https://example.org/"), null);

console.log("notebook format tests passed");
