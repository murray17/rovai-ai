import { fileURLToPath } from "node:url";

import { validateMarkdownLinks } from "./lib/doc-links.mjs";

const repoRoot = fileURLToPath(new URL("../", import.meta.url));
const { diagnostics, files } = await validateMarkdownLinks(repoRoot);
if (diagnostics.length) {
  for (const { file, line, message } of diagnostics) console.error(`${file}:${line} ${message}`);
  process.exitCode = 1;
} else {
  console.log(`Documentation links and version decision IDs passed across ${files.length} Markdown files.`);
}
