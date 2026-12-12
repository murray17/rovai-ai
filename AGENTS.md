# AGENTS.md

## Project documentation

- Documentation map, authority boundaries, and task-based reading rules: [`docs/README.md`](docs/README.md). Read this first for architecture, implementation, planning, or documentation work.
- Current version architecture and implementation status: follow the canonical `current_version` pointer and `current` row in [`docs/versions/README.md`](docs/versions/README.md); do not hard-code a version path here.
- When creating a version or changing `current_version`, follow the canonical [version transition checklist](docs/versions/README.md#版本切换清单) and record every conclusion in the new version overview.
- Current cross-version architecture navigation: [`docs/architecture/README.md`](docs/architecture/README.md); current authority and decision-rationale routing: [`docs/decisions/CURRENT.md`](docs/decisions/CURRENT.md); decision admission and historical governance: [`docs/decisions/README.md`](docs/decisions/README.md).
- Record new decisions in the current version’s `decisions.md`. Do not create numbered ADR files. Run `pnpm docs:check` for documentation changes. See the [documentation checks and review rules](docs/decisions/README.md#自动治理).
- Find [current commands](docs/README.md#查找当前命令) in `package.json` and [the development guides](docs/development/README.md) first. Commands in version evidence describe the recorded build, even in the current version.
- Before adding, merging, permanently disabling, or deleting Rust tests, follow the canonical
  [Rust test admission and retirement policy](docs/development/testing.md#rust-测试准入与退役门槛).
- Before starting Electron, `rovai-core`, a packaged App, or a real Runtime, read and follow
  [`docs/development/local-workflow.md`](docs/development/local-workflow.md). Use `pnpm dev` rather than
  bare `electron-vite dev`; never run the daily App from `dist/`, and never point development or acceptance
  processes at daily Electron `userData`.
- For macOS Chrome screenshots and browser acceptance, follow
  [the isolated UI acceptance workflow](docs/development/ui-acceptance.md#独立-ui-验收).
- Do not treat historical version documents as current constraints, and do not infer implementation completion from historical decision status. Follow the conflict rules in `docs/README.md`.

## Frontend design

- For any UI/UX or renderer-facing change, read [`DESIGN.md`](DESIGN.md) and
  [`docs/ui/README.md`](docs/ui/README.md) first.
- Read `PRODUCT.md`, when it exists, only when the task depends on users, product purpose,
  positioning, terminology, or durable brand commitments.
- When a matching `docs/ui/surfaces/*.md` brief exists for a Renderer target, use
  it as local surface strategy. It cannot override current Architecture, Contracts, current version scope,
  `DESIGN.md`, or theme contracts.
- Incremental work preserves the established Rovai AI visual world. Do not enter a
  replacement-world flow unless the user explicitly requests a redesign.
