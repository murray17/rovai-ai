# Contributing to Rovai AI

Issues and Pull Requests can be written in English or Chinese. Small fixes can go straight to a
Pull Request. For a large architecture, Runtime, protocol, persistence, or product change, please
open an Issue first so we can agree on the boundary before implementation.

## Architecture at a glance

Desktop and Web use the Host to access Rovai Core. Core owns collaboration state and persistence.
Each adapter connects Core to a Runtime's native protocol, tools, permissions, and sessions.
Find the owner of a behavior in the [system diagrams](docs/architecture/system-views.md) and its
fields and compatibility rules in the [current contracts](docs/contracts/README.md).

## Documentation map

Use the [documentation map](docs/README.md) to find the current authority and resolve conflicts.
When a change modifies a durable boundary, update its owning document in the same Pull Request.
Record new decisions in the version's decision log. The [decision index](docs/decisions/CURRENT.md)
routes each topic to its current rule and the reasons behind it.

## Development

Follow the [local environment and App isolation guide](docs/development/local-workflow.md)
before starting the development App. From the repository root run

```bash
pnpm install --frozen-lockfile
pnpm dev
```

The [developer guide](docs/development/README.md) covers environment requirements, builds and worktrees.

## Tests

### Common TypeScript and repository checks

```bash
pnpm typecheck
pnpm test
```

### Documentation

For a branch targeting `main`, refresh the remote-tracking branch and check against its commit.
For another target, set `DOCS_BASE_REF` to that Pull Request's actual base SHA.

```bash
pnpm docs:test
pnpm docs:check
git fetch origin main
DOCS_BASE_REF="$(git rev-parse origin/main)" pnpm docs:check:ci
```

### Skills

```bash
pnpm skills:test
pnpm skills:check
```

### Rust

For a quick staged-file check:

```bash
pnpm test:rust:staged
```

For a Pull Request that changes Rust:

```bash
cargo fmt --all --check
pnpm test:rust:pr
```

Run a module-filtered Cargo test while iterating. Changes to the Rust test set must meet the
[test admission and retirement policy](docs/development/testing.md#rust-测试准入与退役门槛).

Before submitting, also run:

```bash
git diff --check
```

If a relevant check cannot run in your environment, say so clearly in the Pull Request instead of
reporting it as passed.

## Adding a new Runtime or ACP Adapter

Start with the [Runtime contributor guide](contributing/agent-integrations.md)
([简体中文](contributing/agent-integrations.zh-CN.md)) for the current compatibility matrix,
platform admission, and evidence required by the [integration checklist](docs/development/runtime-integration-checklist.md).

## Pull Requests

Please keep Pull Requests focused and include:

- what changed and why;
- the tests you ran;
- screenshots for visible UI changes;
- exact Runtime and platform evidence for compatibility changes;
- related documentation updates;
- known limitations or follow-up work.

Do not commit credentials, private transcripts, personal absolute paths, machine-specific
configuration, or generated build directories.

Rovai AI is distributed under the [MIT License](LICENSE). By contributing, you confirm that you
have the right to submit the work under that license.
