#!/usr/bin/env bash
set -euo pipefail

# Read NUL-delimited paths so a rename, space or non-ASCII name cannot hide a change.
scopes() {
  local file node=false rust=false docs=false skills=false website=false
  while IFS= read -r -d '' file; do
    case "$file" in
      .github/workflows/*|scripts/ci-scopes.sh|package.json|pnpm-lock.yaml|Cargo.toml|Cargo.lock)
        node=true rust=true docs=true skills=true ;;
    esac
    case "$file" in
      apps/*|packages/*|scripts/*|pnpm-workspace.yaml|tsconfig*.json|vite*.*|*.vite.config.*|vitest*.*)
        node=true ;;
    esac
    case "$file" in
      *.rs|*/Cargo.toml|*/Cargo.lock|.cargo/*|rust-toolchain*|rustfmt.toml|clippy.toml)
        rust=true ;;
    esac
    case "$file" in
      docs/*|*.[mM][dD]|README*|CONTRIBUTING*|SECURITY*|CODE_OF_CONDUCT*) docs=true ;;
    esac
    case "$file" in
      skills/*|scripts/check-skills.mjs|scripts/lib/skill-authoring.test.mjs) skills=true ;;
    esac
    case "$file" in
      website/*|.github/workflows/website.yml|.github/workflows/ci.yml|scripts/ci-scopes.sh) website=true ;;
    esac
  done
  if [[ "$node" == true || "$rust" == true ]]; then docs=true; fi
  printf 'node=%s\nrust=%s\ndocs=%s\nskills=%s\nwebsite=%s\n' "$node" "$rust" "$docs" "$skills" "$website"
}

check() {
  local expected="$1" actual
  shift
  actual=$(printf '%s\0' "$@" | scopes | sed -n 's/=true$//p' | paste -sd, -)
  if [[ "$actual" != "$expected" ]]; then
    echo "Expected [$expected] for $*, got [$actual]" >&2
    exit 1
  fi
}

if [[ ${1:-} == --test ]]; then
  for file in apps/web/src/client.ts apps/web/src/client.test.ts apps/desktop/src/main/index.ts web.vite.config.ts electron.vite.config.ts; do
    check node,docs "$file"
  done
  for file in DESIGN.md AGENTS.md CONTEXT.md PRODUCT.md docs/README.md; do check docs "$file"; done
  check website website/scripts/source/docs-content.js
  check docs,website 'website/scripts/source/guides/中文 介绍.md'
  check rust,docs,skills crates/rovai-host/src/main.rs skills/campfire/SKILL.md
  check node,rust,docs,skills,website .github/workflows/ci.yml
  check '' .gitignore
else
  scopes
fi
