import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import { validateMarkdownLinks } from "./doc-links.mjs";

async function fixture(t, files) {
  const root = await mkdtemp(path.join(tmpdir(), "rovai-doc-links-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  execFileSync("git", ["init", "--quiet"], { cwd: root });
  for (const [file, content] of Object.entries(files)) {
    const target = path.join(root, file);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, content);
  }
  return root;
}

test("checks tracked and new Markdown throughout the repository, honoring Git ignores and deletions", async (t) => {
  const root = await fixture(t, {
    ".gitignore": "generated/\n",
    "DESIGN.md": "[route](docs/route.md?lang=zh#%E5%85%A5%E5%8F%A3)\n",
    "docs/route.md": "# 入口\n\n## Read *this*\n\n## Read this\n\n<a name='portable'></a>\n",
    "contributing/notes.md": "[section][ref]\n\n[ref]: ../docs/route.md#read-this-1\n",
    "qualification/guide.MD": "![asset](<../assets/example image.png>)\n",
    "assets/example image.png": "",
    "skills/example/SKILL.md": "[saved](../../docs/route.md#portable)\n",
    "website/scripts/source/guides/setup.en.md": "[Model](#custom-anchor)\n\n## Settings {#custom-anchor}\n",
    "generated/output.md": "[ignore](missing.md)\n",
    "generated/tracked.md": "[existing](../DESIGN.md)\n",
    "removed.md": "[old](missing.md)\n",
  });
  execFileSync("git", ["add", "--force", "generated/tracked.md", "removed.md"], { cwd: root });
  await rm(path.join(root, "removed.md"));
  const { diagnostics, files } = await validateMarkdownLinks(root);
  assert.deepEqual(diagnostics, []);
  assert.deepEqual(files, [
    "DESIGN.md", "contributing/notes.md", "docs/route.md", "generated/tracked.md",
    "qualification/guide.MD", "skills/example/SKILL.md", "website/scripts/source/guides/setup.en.md",
  ]);
});

test("versioned contracts and errata have one index entry, ignoring prose and scope references", async (t) => {
  const current = "docs/contracts/README.md";
  const history = "docs/contracts/history.md";
  const table = "| Contract | Scope |\n| --- | --- |\n";
  const root = await fixture(t, {
    [current]: table + "| **[latest][new]** | [context](a-v1.md) |\n\n[new]: ./a-v2.md\n",
    [history]: table + "| a | [v1](a-v1.md), [errata](a-v1-errata.md) |\n",
    "docs/contracts/a-v1.md": "",
    "docs/contracts/a-v1-errata.md": "",
    "docs/contracts/a-v2.md": "",
    "docs/contracts/schemas/sample-v1.md": "",
  });
  assert.deepEqual((await validateMarkdownLinks(root)).diagnostics, []);
  await writeFile(path.join(root, history), "[old](a-v1.md)\n\n" + table + "| a | [v2](a-v2.md) |\n");
  const { diagnostics } = await validateMarkdownLinks(root);
  assert.deepEqual(diagnostics.map(d => d.message).sort(), [
    "Duplicate contract index entry: docs/contracts/a-v2.md",
    "Missing contract index entry: docs/contracts/a-v1-errata.md",
    "Missing contract index entry: docs/contracts/a-v1.md",
  ]);
});

test("reports the source line for invalid, missing, case-mismatched and escaping local targets", async (t) => {
  const root = await fixture(t, {
    "README.md": [
      "[wrong case](docs/guide.md)",
      "[bad anchor](docs/Guide.md#typo)",
      "[broken encoding](docs/%E2%9C)",
      "[outside](../parent.md)",
      "[local-only](file:///private/tmp/example)",
      "[bad fragment encoding](docs/Guide.md#%E2%9C)",
      "![missing image](lost.png)",
      "[external](https://example.org/#section)",
      "[email](mailto:reader@example.org)",
      "`[not an actual link](missing.md)`",
    ].join("\n"),
    "docs/Guide.md": "# Available\n",
  });
  const { diagnostics } = await validateMarkdownLinks(root);
  assert.deepEqual(diagnostics.map(({ file, line, message }) => [file, line, message.split(":")[0]]), [
    ["README.md", 1, "Local link target does not exist"],
    ["README.md", 2, "Fragment does not exist"],
    ["README.md", 3, "Invalid URL encoding"],
    ["README.md", 4, "Link escapes repository"],
    ["README.md", 5, "Unsupported link protocol"],
    ["README.md", 6, "Invalid fragment encoding"],
    ["README.md", 7, "Local link target does not exist"],
  ]);
});

test("version decision IDs have one explicit anchor and the containing version's namespace", async (t) => {
  const decisionPath = "docs/versions/v2.0/decisions.md";
  const root = await fixture(t, {
    "README.md": "[reason](docs/versions/v2.0/decisions.md#v2-0-d01)",
    [decisionPath]: [
      '<a id="v2-0-d01"></a>', "## V2.0-D01 Scope",
      "<a id='v2-0-d02'></a>", "## V2.0-D02：兼容性",
      "## V2.0-D02: Reused ID",
      "## V1.9-D03 Wrong version",
      "## V2.0-D4 Missing digit",
      '```md\n<a id="v2-0-d05"></a>\n```', "## V2.0-D05 Missing explicit anchor",
      '<a id="v2-0-d06"></a>', '<a id="v2-0-d06"></a>', "## V2.0-D06 Repeated anchor",
    ].join("\n\n"),
  });
  const { diagnostics } = await validateMarkdownLinks(root);
  assert.ok(diagnostics.every(({ file }) => file === decisionPath));
  assert.deepEqual(diagnostics.map(({ message }) => message), [
    "Duplicate decision ID V2.0-D02",
    "Invalid decision ID V1.9-D03 for v2.0",
    "Invalid decision ID V2.0-D4 for v2.0",
    'V2.0-D05 needs one explicit id="v2-0-d05" at its heading',
    'V2.0-D06 needs one explicit id="v2-0-d06" at its heading',
  ]);
});

test("HTML links and images use rendered attributes and report their original source lines", async (t) => {
  const root = await fixture(t, {
    "README.md": [
      '<p title="href=unrelated">',
      '  <a href="guides/ok.md#entry">Read</a>',
      '  <img alt="a > b" src="assets/a&amp;b.png">',
      '  <!-- <a href="ignored.md">comment</a> -->',
      '  <a',
      '    href="guides/typo.md">Bad link</a>',
      '  <IMG SRC=assets/absent.png>',
      '</p>',
      '',
      '```html',
      '<a href="example.md">example</a><img src="example.png">',
      '```',
    ].join('\n'),
    "guides/ok.md": "<a id=entry></a>",
    "assets/a&b.png": "",
  });
  const { diagnostics } = await validateMarkdownLinks(root);
  assert.deepEqual(diagnostics, [
    { file: "README.md", line: 6, message: "Local link target does not exist: guides/typo.md" },
    { file: "README.md", line: 7, message: "Local link target does not exist: assets/absent.png" },
  ]);
});

test("a tracked document can only link to Git-visible files and directories", async (t) => {
  const root = await fixture(t, {
    ".gitignore": "docs/prototypes/\n",
    "README.md": [
      "[local file](docs/prototypes/local.md)",
      "[local directory](docs/prototypes/)",
      "[deleted file](old.png)",
      "[new directory](docs/guides/)",
      '<img src="docs/guides/new.png">',
    ].join('\n'),
    "docs/prototypes/local.md": "# Local prototype",
    "docs/guides/new.png": "",
    "old.png": "",
  });
  execFileSync("git", ["add", "README.md", "old.png"], { cwd: root });
  await rm(path.join(root, "old.png"));
  const { diagnostics } = await validateMarkdownLinks(root);
  assert.deepEqual(diagnostics, [
    { file: "README.md", line: 1, message: "Local link target does not exist: docs/prototypes/local.md" },
    { file: "README.md", line: 2, message: "Local link target does not exist: docs/prototypes/" },
    { file: "README.md", line: 3, message: "Local link target does not exist: old.png" },
  ]);
});

test("resolves repository-root links and directory README fragments, while external hosts stay external", async (t) => {
  const root = await fixture(t, {
    "README.md": "# Home",
    "docs/Guide.md": "# Section",
    "docs/folder/Readme.md": "## Contents",
    "docs/nested/entry.md": [
      "[guide](/docs/Guide.md#section)",
      "[site](//example.org/reference#topic)",
      "[root](/#home)",
      "[directory](/docs/folder/#contents)",
      "[missing section](../folder/#absent)",
      "[outside](/../outside.md)",
      "[wrong case](/docs/guide.md)",
    ].join("\n"),
  });
  const { diagnostics } = await validateMarkdownLinks(root);
  assert.deepEqual(diagnostics, [
    { file: "docs/nested/entry.md", line: 5, message: "Fragment does not exist: ../folder/#absent" },
    { file: "docs/nested/entry.md", line: 6, message: "Link escapes repository: /../outside.md" },
    { file: "docs/nested/entry.md", line: 7, message: "Local link target does not exist: /docs/guide.md" },
  ]);
});

test("each decision anchor lands at its own heading even when another decision's ID is present", async (t) => {
  const file = "docs/versions/v1.0/decisions.md";
  const root = await fixture(t, { [file]: [
    '<a id="v1-0-d02"></a>', "## V1.0-D01 First", "First body.",
    '<a id="v1-0-d01"></a>', "## V1.0-D02 Second", "Second body.",
    '## <a id="v1-0-d03"></a> V1.0-D03 Inline', "Third body.",
    "## V1.0-D04 After the heading", '<a id="v1-0-d04"></a>', "Fourth body.",
    '<a id="v1-0-d05"></a>', "", "## V1.0-D05 Before the heading",
    '- Previous list item\n<a id="v1-0-d06"></a>\n## V1.0-D06 After a list',
    'Paragraph with <a id="v1-0-d07"></a> in its body.', "## V1.0-D07 Missing marker",
  ].join("\n\n") });
  const { diagnostics } = await validateMarkdownLinks(root);
  assert.deepEqual(diagnostics.map(({ message }) => message), [
    'V1.0-D01 needs one explicit id="v1-0-d01" at its heading',
    'V1.0-D02 needs one explicit id="v1-0-d02" at its heading',
    'V1.0-D07 needs one explicit id="v1-0-d07" at its heading',
  ]);
});
