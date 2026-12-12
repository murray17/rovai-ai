import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { checkVersions } from "../check-doc-version.mjs";

const versions = "docs/versions/";
const currentRow = "| v1.1 | `current` | release | [overview](v1.1/README.md) |";
const oldRow = "| v1.0 | `historical` | release | **[overview][old]** |";
const table = "| Version | Lifecycle | Scope | Entry |\n| --- | --- | --- | --- |";
const index = `---
current_version: v1.1
---

## 当前版本

${table}
${currentRow}

## 版本索引

### v1.0

${table}
${oldRow}

[old]: ./v1.0/README.md#history
`;

const overview = `---
version: v1.1
lifecycle: current
implementation_status: ready
model_context_change: true
---
`;
const plan = `---
document_type: implementation-plan
version: v1.1
status: ready
---
`;
const statement = `---
document_type: model-context-change
version: v1.1
revision: 2
confirmed_revision: 2
confirmation_status: confirmed
confirmed_by: Owner
confirmed_at: 2026-12-01
---

## Topic
### 变更前
A.
### 变更后
B.
## 明确不变
### Scope
C.
## 二次确认
Confirmed.
## 验证与负向测试
Test B.
`;

async function fixture(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), "rovai-versions-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  async function write(file, contents) {
    const target = path.join(root, file);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, contents);
  }
  await write(versions + "README.md", index);
  await write(versions + "v1.0/README.md", "---\nversion: v1.0\nlifecycle: historical\n---\n# History\n");
  await write(versions + "v1.1/README.md", overview);
  await write(versions + "v1.1/implementation-plan.md", plan);
  await write(versions + "v1.1/model-context-change-routing.md", statement);
  return { root, write, check: async () => (await checkVersions(root)).errors };
}

test("checks working files with no Git history, including named change statements and legacy versions without plans", async t => {
  const { check, write } = await fixture(t);
  await write("docs/development/guide.md", "Example:\n\n```yaml\ncurrent_version: v9.0\n```\n");
  assert.deepEqual(await check(), []);
  await write(versions + "v1.2/README.md", "---\nversion: v1.2\nlifecycle: historical\n---\n");
  assert.match((await check()).join("\n"), /missing index row for v1\.2/);
});

test("optional lifecycle declarations follow the version directory, independent of implementation status", async t => {
  const { check, write } = await fixture(t);
  const oldPlan = versions + "v1.0/implementation-plan.md";
  const report = versions + "v1.1/report.md";
  const archived = plan.replace("v1.1", "v1.0").replace("status: ready", "status: in-progress\nlifecycle: historical");
  await write(oldPlan, archived);
  await write(report, "---\nlifecycle: current\n---\n\n```yaml\nlifecycle: historical\n```");
  assert.deepEqual(await check(), []);
  await write(oldPlan, archived.replace("historical", "current"));
  await write(report, "---\n'lifecycle': historical\n---\n");
  const errors = await check();
  assert.ok(errors.some(error => error.includes(oldPlan + ": expected lifecycle historical")));
  assert.ok(errors.some(error => error.includes(report + ": expected lifecycle current")));
});

test("checks row placement, coverage, uniqueness and the overview link in the entry column", async t => {
  const { check, write } = await fixture(t);
  for (const [changed, expected] of [
    [index.replace(oldRow, "").replace(currentRow, currentRow + "\n" + oldRow), /v1\.0 must be historical under ## 版本索引/],
    [index.replace(oldRow, ""), /missing index row for v1\.0/],
    [index.replace(currentRow, currentRow + "\n" + currentRow), /duplicate version index row for v1\.1/],
    [index.replace("current_version: v1.1", "current_version: v9.9"), /current_version must name an existing version directory/],
    [index.replace("v1.0 | `historical`", "v1.0 | `current`"), /v1\.0 must be historical/],
    [index.replace(oldRow, oldRow.replace("release | **[overview][old]**", "[source][old] | [overview](v1.1/README.md)")), /v1\.0 must link to its overview/],
  ]) {
    await write(versions + "README.md", changed);
    assert.match((await check()).join("\n"), expected);
  }
});

test("rejects additional writable version pointers and duplicate YAML keys", async t => {
  const { check, write } = await fixture(t);
  await write("PRODUCT.md", "---\n'current_version': v5.7\n---\n");
  assert.match((await check()).join("\n"), /PRODUCT.md: current_version belongs only in/);
  await write(versions + "README.md", index.replace("current_version: v1.1", "current_version: v1.0\ncurrent_version: v1.1"));
  assert.match((await check()).join("\n"), /Map keys must be unique/);
});

test("validates the overview and its implementation plan against their owning directory", async t => {
  const { root, check, write } = await fixture(t);
  await rm(path.join(root, versions + "v1.1/implementation-plan.md"));
  assert.match((await check()).join("\n"), /current version requires an implementation plan/);
  await write(versions + "v1.0/README.md", overview);
  await write(versions + "v1.1/implementation-plan.md", plan.replace("version: v1.1", "version: v1.0").replace("status: ready", "status: planned"));
  const errors = (await check()).join("\n");
  assert.match(errors, /expected version v1\.0 and lifecycle historical/);
  assert.match(errors, /expected an implementation-plan for v1\.1/);
  assert.match(errors, /status must match overview implementation_status/);
});

test("checks confirmation for each statement and the current overview's impact declaration", async t => {
  const { root, check, write } = await fixture(t);
  const extra = versions + "v1.1/model-context-change.md";
  const invalid = statement.replace("confirmed_revision: 2", "confirmed_revision: 1")
    .replace("confirmed_by: Owner", "confirmed_by: TODO").replace("confirmed_at: 2026-12-01", "confirmed_at: 2026-02-30")
    .replace("### 变更后\nB.", "```markdown\n### 变更后\nB.\n```");
  await write(extra, invalid);
  const errors = (await check()).join("\n");
  assert.match(errors, /confirmed_revision must equal revision/);
  assert.match(errors, /confirmed_by must identify/);
  assert.match(errors, /confirmed_at must be an ISO date/);
  assert.match(errors, /missing 变更后 section/);
  await rm(path.join(root, extra));
  await rm(path.join(root, versions + "v1.1/model-context-change-routing.md"));
  assert.match((await check()).join("\n"), /with a separate statement/);
  await write(versions + "v1.1/README.md", overview.replace("model_context_change: true", "model_context_change: false"));
  assert.deepEqual(await check(), []);
  await write(extra, statement);
  assert.match((await check()).join("\n"), /false without one/);
});


test("requires a signer and visible section content, including content under nested headings", async t => {
  const { check, write } = await fixture(t);
  const file = versions + "v1.1/model-context-change-routing.md";
  for (const placeholder of ["null", "~"]) {
    await write(file, statement.replace("confirmed_by: Owner", "confirmed_by: " + placeholder));
    assert.match((await check()).join("\n"), /confirmed_by must identify/);
  }
  const empty = statement.replace("A.", "<!-- A -->").replace("B.", "").replace("C.", "<a id=scope></a>")
    .replace("Confirmed.", "[source]: elsewhere.md").replace("Test B.", "");
  await write(file, empty);
  const errors = await check();
  for (const title of ["变更前", "变更后", "明确不变", "二次确认", "验证"]) {
    assert.ok(errors.some(message => message.endsWith(`empty ${title} section`)), title);
  }
});
