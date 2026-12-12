import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { parseFragment } from "parse5";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";

const parser = unified().use(remarkParse).use(remarkGfm);
const decisionFile = /^docs\/versions\/(v\d+\.\d+)\/decisions\.md$/;
const decisionId = /^(V\d+\.\d+)-D\d{2,}$/;
const contractFile = /^docs\/contracts\/[^/]+-v\d+(?:-errata)?\.md$/;
const contractColumn = new Map([["docs/contracts/README.md", 0], ["docs/contracts/history.md", 1]]);

function repositoryPaths(repoRoot) {
  function list(options) {
    const paths = execFileSync("git", ["ls-files", "-z", ...options], {
      cwd: repoRoot,
      encoding: "utf8",
      maxBuffer: 32 * 1024 * 1024,
    });
    return paths.split("\0").filter(Boolean);
  }
  const deleted = new Set(list(["--deleted"]));
  const paths = new Set([""]);
  const markdownFiles = new Set();
  const readmes = new Map();
  for (const file of list(["--cached", "--others", "--exclude-standard", "--deduplicate"])) {
    if (deleted.has(file)) continue;
    paths.add(file);
    let directory = path.posix.dirname(file);
    if (/\.md$/i.test(file)) {
      markdownFiles.add(file);
      const name = path.posix.basename(file);
      const parent = directory === "." ? "" : directory;
      if (name.toLowerCase() === "readme.md" && (name === "README.md" || !readmes.has(parent))) {
        readmes.set(parent, file);
      }
    }
    while (directory !== "." && !paths.has(directory)) {
      paths.add(directory);
      directory = path.posix.dirname(directory);
    }
  }
  return { markdownFiles, paths, readmes };
}

function markdownText(node) {
  if (node.type === "html") return "";
  if (node.type === "image") return node.alt ?? "";
  if (typeof node.value === "string") return node.value;
  return (node.children ?? []).map(markdownText).join("");
}

function slug(text) {
  return text.trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}\p{Pc}\-\s]/gu, "").replace(/\s/g, "-");
}

function adjacentHeadingLines(tree, lines) {
  const owners = new Map();
  for (const block of tree.children) {
    if (block.type !== "heading") continue;
    const heading = block.position.start.line;
    let before = heading - 1;
    let after = block.position.end.line + 1;
    while (before > 0 && !lines[before - 1].trim()) before--;
    while (after <= lines.length && !lines[after - 1].trim()) after++;
    // A marker between two headings belongs to the following heading.
    owners.set(before, heading);
    if (!owners.has(after)) owners.set(after, heading);
  }
  return owners;
}

async function readDocument(repoRoot, file) {
  const source = await readFile(path.join(repoRoot, file), "utf8");
  const tree = parser.parse(source);
  const anchors = new Set();
  const headings = new Set();
  const explicitIds = new Map();
  const decisions = [];
  const links = [];
  const entryColumn = contractColumn.get(file);
  const version = decisionFile.exec(file)?.[1];
  const lines = version ? source.split(/\r\n?|\n/) : [];
  const adjacent = version ? adjacentHeadingLines(tree, lines) : null;

  function headingBesideTag(position, tag) {
    // A preceding list can absorb the marker into its last item. Use its rendered source position.
    const first = position.line + tag.startLine - 1;
    const last = position.line + tag.endLine - 1;
    const column = (tag.startLine === 1 ? position.column - 1 : 0) + tag.startCol - 1;
    const endColumn = (tag.endLine === 1 ? position.column - 1 : 0) + tag.endCol - 1;
    const prefix = lines[first - 1].slice(0, column);
    const suffix = lines[last - 1].slice(endColumn);
    if (!prefix.trim() && /^(?:\s*<\/[^>]+>)*\s*$/.test(suffix)) {
      return adjacent.get(last) ?? adjacent.get(first);
    }
  }

  function visit(node, owner, entry = false) {
    const line = node.position?.start.line;
    if (node.type === "heading") {
      owner = line;
      const title = markdownText(node).trim();
      const base = slug(title);
      let anchor = base;
      let suffix = 0;
      while (headings.has(anchor)) {
        suffix += 1;
        anchor = `${base}-${suffix}`;
      }
      headings.add(anchor);
      anchors.add(anchor);
      // Website guide headings also expose the explicit ID used by website/scripts/generate.mjs.
      if (file.startsWith("website/scripts/source/guides/")) {
        const guideId = /\s+\{#([^}]+)\}$/.exec(title)?.[1];
        if (guideId) anchors.add(guideId.toLowerCase());
      }
      if (version && node.depth === 2 && /^V\d/.test(title)) {
        decisions.push({ id: title.split(/[\s:：]/, 1)[0], line });
      }
    } else if (node.type === "html") {
      const html = parseFragment(node.value, { sourceCodeLocationInfo: true });
      function visitElement(element) {
        for (const { name, value } of element.attrs ?? []) {
          if (name === "id") {
            anchors.add(value.toLowerCase());
            if (version) {
              const owners = explicitIds.get(value) ?? [];
              owners.push(owner ?? headingBesideTag(node.position.start, element.sourceCodeLocation.startTag));
              explicitIds.set(value, owners);
            }
          }
          if (element.tagName === "a" && name === "name") anchors.add(value.toLowerCase());
          if ((element.tagName === "a" && name === "href") || (element.tagName === "img" && name === "src")) {
            const attribute = element.sourceCodeLocation.attrs[name];
            links.push({ url: value.trim(), line: line + attribute.startLine - 1 });
          }
        }
        for (const child of element.childNodes ?? []) visitElement(child);
      }
      visitElement(html);
    } else if (entry && node.type === "linkReference") {
      const definition = tree.children.find(d => d.type === "definition" && d.identifier === node.identifier);
      if (definition) links.push({ url: definition.url.trim(), line, entry });
    } else if (["link", "image", "definition"].includes(node.type)) {
      links.push({ url: node.url.trim(), line, entry: entry && node.type === "link" });
    }
    for (const child of node.children ?? []) {
      // Scope cross-references in the current table are not index entries.
      const inColumn = node.type === "tableRow" && child === node.children[entryColumn];
      visit(child, owner, entry || inColumn);
    }
  }

  visit(tree);
  return { anchors, explicitIds, decisions, links, version };
}

function checkDecisions(document, file, diagnostics) {
  const seen = new Set();
  for (const { id, line } of document.decisions) {
    const version = decisionId.exec(id)?.[1].toLowerCase();
    if (version !== document.version) {
      diagnostics.push({ file, line, message: `Invalid decision ID ${id} for ${document.version}` });
      continue;
    }
    if (seen.has(id)) {
      diagnostics.push({ file, line, message: `Duplicate decision ID ${id}` });
      continue;
    }
    seen.add(id);
    const anchor = id.toLowerCase().replaceAll(".", "-");
    const owners = document.explicitIds.get(anchor);
    if (owners?.length !== 1 || owners[0] !== line) {
      diagnostics.push({ file, line, message: `${id} needs one explicit id="${anchor}" at its heading` });
    }
  }
}

export async function validateMarkdownLinks(repoRoot) {
  const { markdownFiles, paths, readmes } = repositoryPaths(repoRoot);
  const files = [...markdownFiles].sort();
  const documents = new Map();
  const diagnostics = [];
  const indexedContracts = new Set();

  async function documentAt(file) {
    if (!documents.has(file)) documents.set(file, await readDocument(repoRoot, file));
    return documents.get(file);
  }

  async function linkError(file, { url, entry }) {
    if (/^\/\/[^/]/.test(url)) return null;
    const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(url)?.[1].toLowerCase();
    if (scheme) {
      return ["http", "https", "mailto"].includes(scheme) ? null : `Unsupported link protocol: ${scheme}`;
    }
    const hashIndex = url.indexOf("#");
    const beforeFragment = hashIndex < 0 ? url : url.slice(0, hashIndex);
    const fragment = hashIndex < 0 ? "" : url.slice(hashIndex + 1);
    let pathname;
    try {
      pathname = decodeURIComponent(beforeFragment.split("?")[0]);
    } catch {
      return `Invalid URL encoding: ${url}`;
    }
    const localPath = pathname.startsWith("/") ? `.${pathname}` : path.join(path.dirname(file), pathname);
    const target = path.resolve(repoRoot, pathname ? localPath : file);
    const relative = path.relative(repoRoot, target);
    if (relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative)) {
      return `Link escapes repository: ${url}`;
    }
    const repoPath = relative.split(path.sep).join("/");
    if (!paths.has(repoPath)) {
      return `Local link target does not exist: ${url}`;
    }
    if (entry && contractFile.test(repoPath)) {
      if (indexedContracts.has(repoPath)) return `Duplicate contract index entry: ${repoPath}`;
      indexedContracts.add(repoPath);
    }
    const markdownTarget = markdownFiles.has(repoPath) ? repoPath : readmes.get(repoPath);
    if (fragment && markdownTarget) {
      let anchor;
      try {
        anchor = decodeURIComponent(fragment).toLowerCase();
      } catch {
        return `Invalid fragment encoding: ${url}`;
      }
      const targetDocument = await documentAt(markdownTarget);
      if (!targetDocument.anchors.has(anchor)) return `Fragment does not exist: ${url}`;
    }
    return null;
  }

  for (const file of files) {
    const document = await documentAt(file);
    checkDecisions(document, file, diagnostics);
    for (const link of document.links) {
      const message = await linkError(file, link);
      if (message) diagnostics.push({ file, line: link.line, message });
    }
  }
  for (const file of files) {
    if (contractFile.test(file) && !indexedContracts.has(file)) {
      diagnostics.push({ file, line: 1, message: `Missing contract index entry: ${file}` });
    }
  }
  return { diagnostics, files };
}
