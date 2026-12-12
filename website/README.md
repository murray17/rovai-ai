# Rovai website

The public English and Chinese website is built with VitePress and deployed from this directory only. The homepage, download page, and 38 guide topics each have an English and Chinese URL. Public routes start at `/` and `/zh/`; VitePress uses `base: '/'` for `rovai.dev`.

## Local build

```sh
npm ci --prefix website
npm run check --prefix website
npm run preview --prefix website
```

`scripts/source/` contains the bilingual content and the approved homepage renderer from the local prototype. `scripts/generate.mjs` turns that content into 82 static VitePress pages before the build. Generated Markdown, build output, and caches are ignored. The deployment workflow uploads only `website/site/.vitepress/dist`.

The agent setup guide is maintained in `scripts/source/guides/agent-setup.en.md` and `agent-setup.zh.md`. The build renders these Markdown sources inside the existing documentation layout, with the shared code-copy interaction and language switch. Code and request blocks use an always-visible top-right copy icon, a temporary success checkmark, and a selectable manual-copy dialog if clipboard access fails. The original `agents.html` guide retains its interface instructions, field reference and screenshots; `agent-setup.html` covers product-specific configuration and links to the contributor integration reference.

The `multiple-providers.html` guide uses the same Markdown pipeline, with sources in `scripts/source/guides/multiple-providers.en.md` and `multiple-providers.zh.md`. It explains per-teammate API endpoints and keys using Claude Code and generic Provider A/B examples; its reference links are explicitly labeled as external official documentation.

`site/public/` contains the selected product images, diagrams, and Orbit teaching example. The prototype's review evidence, capture scripts, and local test data are not published. Existing core tutorial screenshots were captured with the local v0.4.0 app; download links and upgrade wording follow the published v0.5.22 release. Screenshots illustrate the documented workflow and are not a separate v0.5.22 visual acceptance result.

Deployment guides use Desktop 0.5.22 and Server 0.5.22 from the same `v0.5.22` release and source commit. [Historical deployment evidence](deployment-notes.md) covers 0.4.0–0.4.16, including the original screenshot environments and untested network paths. `scripts/source/docs-deployment.js` owns this group, preserving the existing `remote.html` route. Editable network diagrams live in `site/public/assets/diagrams/`, with example service/proxy files in `site/public/examples/deployment/`.

## Release and domain

Update the version and asset names in `scripts/source/site.js` only after the complete unified release is published and its assets are publicly downloadable. The download page links to `v0.5.22`: Desktop for macOS arm64, macOS x64, and Windows x64; Server for macOS arm64/x64, Windows x64, and Linux x64 GNU. Verify versions, shared source SHA, release metadata and all download assets together. Promote `scripts/server-release-tag.txt` after publication; keep the legacy `scripts/server-channel.txt` fixed at `0.4.1` for older clients.

GitHub Pages should use **GitHub Actions** as its source and have `rovai.dev` as its custom domain. Configure DNS at Cloudflare with the GitHub Pages apex A records and `www` CNAME; keep the domain verification TXT record. The workflow runs on changes under `website/` merged into `main`, and can also run manually. It does not build or publish the desktop app.
