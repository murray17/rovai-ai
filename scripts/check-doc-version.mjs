import { glob, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import { parse as parseYaml } from "yaml";

const markdown = unified().use(remarkParse).use(remarkGfm);
const versionName = /^v\d+\.\d+$/;
const versionsRoot = "docs/versions";
const indexFile = versionsRoot + "/README.md";
const sections = { current: "当前版本", historical: "版本索引" };
const frontMatter = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;

function fields(source, file, errors) {
  const header = frontMatter.exec(source);
  if (header) {
    try {
      const data = parseYaml(header[1], { schema: "failsafe" });
      if (data && typeof data === "object" && !Array.isArray(data)) return data;
    } catch (error) {
      errors.push(`${file}: ${error.message}`);
      return {};
    }
  }
  errors.push(`${file}: expected YAML front matter with named fields`);
  return {};
}

function blocks(source) {
  // Keep positions in the original file when reporting an index row.
  const body = source.replace(frontMatter, header => header.replace(/[^\n]/g, ""));
  return markdown.parse(body).children;
}

function plainText(node) {
  return node.value ?? node.alt ?? (node.children ?? []).map(plainText).join("");
}

function entryUrl(node, definitions) {
  if (node.type === "link") return node.url;
  if (node.type === "linkReference") return definitions.find(d => d.identifier === node.identifier)?.url;
  for (const child of node.children ?? []) {
    const url = entryUrl(child, definitions);
    if (url) return url;
  }
}

function checkIndex(source, current, directories, errors) {
  const nodes = blocks(source);
  const definitions = nodes.filter(node => node.type === "definition");
  const seen = new Set();
  let section;
  for (const node of nodes) {
    if (node.type === "heading" && node.depth <= 2) section = plainText(node);
    if (node.type !== "table") continue;
    for (const row of node.children.slice(1)) {
      const [name, lifecycle] = row.children.map(plainText);
      if (!versionName.test(name) && !Object.hasOwn(sections, lifecycle)) continue;
      const expected = name === current ? "current" : "historical";
      const location = `${indexFile}:${row.position.start.line}`;
      if (seen.has(name)) errors.push(`${location}: duplicate version index row for ${name}`);
      seen.add(name);
      if (!directories.has(name)) errors.push(`${location}: no version directory for ${name}`);
      if (lifecycle !== expected || section !== sections[expected]) {
        errors.push(`${location}: ${name} must be ${expected} under ## ${sections[expected]}`);
      }
      const target = entryUrl(row.children.at(-1), definitions)?.split("#")[0];
      if (!target || path.posix.normalize(target) !== name + "/README.md") {
        errors.push(`${location}: ${name} must link to its overview in the entry column`);
      }
    }
  }
  for (const name of directories) {
    if (!seen.has(name)) errors.push(`${indexFile}: missing index row for ${name}`);
  }
}

function isConfirmationDate(value) {
  // Date.parse accepts some non-ISO inputs and rolls dates such as February 30 into March.
  if (typeof value !== "string" || Number.isNaN(Date.parse(value))) return false;
  const iso = /^(\d{4}-\d{2}-\d{2})(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?)?$/;
  const day = iso.exec(value)?.[1];
  return day !== undefined && new Date(day).toISOString().slice(0, 10) === day;
}

function hasContent(node) {
  if (node.type === "heading") return false;
  if (node.type === "image" || node.type === "imageReference") return true;
  if (node.type === "html") {
    const html = node.value.replace(/<!--[\s\S]*?(?:-->|$)/g, "");
    return /<(?:img|video|audio)\b/i.test(html) || Boolean(html.replace(/<[^>]*>/g, "").trim());
  }
  if (typeof node.value === "string") return Boolean(node.value.trim());
  return node.children?.some(hasContent) ?? false;
}

function sectionHasContent(nodes, start) {
  for (let i = start + 1; i < nodes.length; i++) {
    const node = nodes[i];
    if (node.type === "heading" && node.depth <= nodes[start].depth) break;
    if (hasContent(node)) return true;
  }
  return false;
}

function checkStatement(file, source, version, errors) {
  const data = fields(source, file, errors);
  if (data.document_type !== "model-context-change" || data.version !== version) {
    errors.push(`${file}: expected a model-context-change statement for ${version}`);
  }
  const confirmed = data.confirmation_status === "confirmed" && data.confirmed_revision === data.revision;
  if (typeof data.revision !== "string" || !/^\d+$/.test(data.revision) || !confirmed) {
    errors.push(`${file}: the current revision must be explicitly confirmed (confirmed_revision must equal revision)`);
  }
  const signer = typeof data.confirmed_by === "string" && data.confirmed_by.trim();
  if (!signer || /^(tbd|todo|unknown|none|null|~)$/i.test(signer)) {
    errors.push(`${file}: confirmed_by must identify the developer who confirmed the change`);
  }
  if (!isConfirmationDate(data.confirmed_at)) {
    errors.push(`${file}: confirmed_at must be an ISO date or timestamp`);
  }
  const nodes = blocks(source);
  const required = ["变更前", "变更后", "明确不变", "二次确认", "验证"];
  const missing = new Set(required);
  for (const [index, node] of nodes.entries()) {
    if (node.type !== "heading" || node.depth < 2) continue;
    const heading = plainText(node);
    const title = required.find(title => heading.startsWith(title));
    if (!title) continue;
    missing.delete(title);
    if (!sectionHasContent(nodes, index)) errors.push(`${file}:${node.position.start.line}: empty ${title} section`);
  }
  for (const title of missing) errors.push(`${file}: missing ${title} section`);
}

export async function checkVersions(root) {
  const errors = [];
  const read = file => readFile(path.join(root, file), "utf8");
  const index = await read(indexFile);
  const current = fields(index, indexFile, errors).current_version;
  const entries = await readdir(path.join(root, versionsRoot), { withFileTypes: true });
  const directories = new Set(entries.filter(e => e.isDirectory() && versionName.test(e.name)).map(e => e.name));
  if (!directories.has(current)) errors.push(`${indexFile}: current_version must name an existing version directory`);
  checkIndex(index, current, directories, errors);

  for (const version of directories) {
    const directory = versionsRoot + "/" + version;
    const files = await readdir(path.join(root, directory));
    const overview = directory + "/README.md";
    if (!files.includes("README.md")) {
      errors.push(`${overview}: missing version overview`);
      continue;
    }
    const data = fields(await read(overview), overview, errors);
    const lifecycle = version === current ? "current" : "historical";
    if (data.version !== version || data.lifecycle !== lifecycle) {
      errors.push(`${overview}: expected version ${version} and lifecycle ${lifecycle}`);
    }
    const plan = directory + "/implementation-plan.md";
    if (files.includes("implementation-plan.md")) {
      const metadata = fields(await read(plan), plan, errors);
      if (metadata.document_type !== "implementation-plan" || metadata.version !== version) {
        errors.push(`${plan}: expected an implementation-plan for ${version}`);
      }
      const planStatus = metadata.status ?? metadata.implementation_status;
      if (data.implementation_status && planStatus !== data.implementation_status) {
        errors.push(`${plan}: status must match overview implementation_status (${data.implementation_status})`);
      }
    } else if (version === current) {
      errors.push(`${plan}: the current version requires an implementation plan`);
    }
    if (version !== current) continue;
    const statements = files.filter(name => /^model-context-change(?:-[a-z0-9-]+)?\.md$/.test(name));
    if (data.model_context_change !== String(statements.length > 0)) {
      errors.push(`${overview}: model_context_change must be true with a separate statement or false without one`);
    }
    for (const name of statements) {
      const file = directory + "/" + name;
      checkStatement(file, await read(file), version, errors);
    }
  }

  // Only top-level metadata declares version pointers and lifecycle.
  for await (const file of glob(["*.md", "docs/**/*.md"], { cwd: root, exclude: ["docs/prototypes/**"] })) {
    const relative = file.split(path.sep).join("/");
    if (relative === indexFile) continue;
    const source = await read(file);
    const header = frontMatter.exec(source)?.[1];
    if (!header) continue;
    const version = /^docs\/versions\/(v\d+\.\d+)\/(?!README\.md$)[^/]+\.md$/.exec(relative)?.[1];
    if (!header.includes("current_version") && !(version && header.includes("lifecycle"))) continue;
    const data = fields(source, relative, errors);
    if (Object.hasOwn(data, "current_version")) {
      errors.push(`${file}: current_version belongs only in ${indexFile}`);
    }
    if (version && Object.hasOwn(data, "lifecycle")) {
      const expected = version === current ? "current" : "historical";
      if (data.lifecycle !== expected) errors.push(`${relative}: expected lifecycle ${expected} for ${version}`);
    }
  }
  return { current, versionCount: directories.size, errors };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { current, versionCount, errors } = await checkVersions(path.resolve(import.meta.dirname, ".."));
  if (errors.length) {
    console.error(errors.join("\n"));
    process.exitCode = 1;
  } else {
    console.log(`Documentation version checks passed for ${current} across ${versionCount} version directories.`);
  }
}
