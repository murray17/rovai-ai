---
document_type: architecture
authority: desktop-application-update-component-boundary
status: accepted
last_updated: 2026-12-27
---

# Desktop App Updates

## Component authority

| Component | Responsibility |
| --- | --- |
| Release packaging pipeline | Owns version-bound Markdown notes and release-date metadata, embeds both into the Desktop Main bundle, writes notes to every platform update manifest, and rejects stale sources or mismatched notes. |
| Electron Main update service | Owns the single snapshot, installed-release version binding, check source coalescing, timers, candidate normalization, prompt generations, download/install mutexes and updater degradation. |
| `electron-updater` adapter | Reads packaged channel configuration, performs provider checks/downloads and synchronously stages the platform installer; it never decides Renderer presentation. |
| Preload bridge | Exposes the closed App Update v9 API to the current Main Window, forwards typed snapshots and carries the private quit-preparation request; no provider object, installer path or credential crosses the bridge. |
| Renderer update controller | Hydrates with `get`, subscribes once, shares the same snapshot across Shell and About, and reports action-call failures without replacing Main facts. |
| App Shell prompt/badges | Projects Main-owned prompt generation and actionable release states without reusing Notification Episode authority. |
| About & Updates | Projects all operation/result states, explicit actions, safe release notes and the narrowly admitted fallback links. |
| Main quit coordinator | Freezes the first native quit reason, waits for already-started Renderer-local input operations, runs one controlled Core drain and completes an updater-accepted or ordinary exit. |

## Release metadata flow

```text
build/release-notes.md
  -> Desktop Main bundle -> version check against running App -> currentRelease
  -> electron-builder releaseInfo.releaseNotesFile
     -> latest.yml / latest-mac.yml releaseNotes
     -> electron-updater UpdateInfo.releaseNotes
     -> Main bounded candidate normalization -> availableRelease
  -> Renderer interface-language selection -> exact-title display cleanup -> SafeMarkdown

build/release-metadata.json
  -> Desktop Main and Desktop-hosted Web bundles
  -> version and date validation against running App -> currentRelease.releaseDate
```

[`build/release-notes.md`](../../build/release-notes.md) is the only repository-owned release-note source. Its first
non-empty heading binds it to the exact package version. macOS arm64, macOS x64 and Windows builds all consume those same
bytes; release verification compares the parsed manifest value with the source and fails on absence, empty content,
version drift or any byte difference. The macOS merge additionally rejects architecture manifests whose stable release
metadata differs.

The running Desktop also projects the build-time source as `currentRelease`. Main keeps its exact content only when the
source heading matches the running App version, the body is non-empty and the size bound holds; otherwise it publishes
an installed release with null notes. This keeps current-version notes available after an install or offline. The
`releaseInfo.releaseNotesFile` setting alone writes manifests and does not guarantee that the source is in the App, so
the Main import explicitly places it in the bundle.

The version-bound metadata holds the installed release date independently of the notes. Main uses it only when its
version matches the running App and its UTC timestamp is canonical. The build gate rejects stale metadata when the
package version changes; the publisher checks its date against the official GitHub Release before distribution. An
invalid or missing bundled date remains an explicit unknown, never a build or update-check timestamp.

The GitHub provider may still use the Releases Atom feed to discover a tag. Manifest `releaseNotes` takes precedence over
the provider's Atom-content fallback, so Rovai does not add a second GitHub REST request or a Renderer network path for
release notes. Provider output remains remote untrusted input after publication; Main and Renderer keep their existing
normalization and safe-rendering boundaries.

The provider's YAML parser may return an unquoted `releaseDate` timestamp as a JavaScript `Date`. Main accepts both
valid date objects and date strings, normalizes them to UTC ISO strings, and keeps invalid values null before crossing
the bridge. The macOS manifest merge emits YAML 1.1-compatible strings so older clients also retain the date; its
regression test parses the merged YAML with the actual `electron-updater` provider parser.

About displays the installed release when no candidate exists. With a candidate, it defaults to the candidate and
offers a local version switch; neither switch performs a request or changes updater actions. A missing candidate note
stays an empty state. A matching first Markdown H1 is removed only from the displayed copy to avoid repeating the
release header; the source and update manifest remain intact.

## 多语言发布与展示

[App Update v9](../contracts/app-update-v9.md)继承双语发布、精确分段、空段准入、回退和文档级定义规则；
[Interface Language v2](../contracts/interface-language-v2.md)拥有客户端本地语言偏好与解析结果 API。
发布源保留公共版本首标题，通过顶层独立 `<!-- lang:en -->` 与 `<!-- lang:zh-CN -->` 注释提供正文。
发布检查与 Server draft 组装共用 Renderer 的 CommonMark/GFM 解析和非空判断；新发布要求双语，
读取历史或单语说明则不增加此要求。

GitHub Release、Desktop 更新清单和内嵌日志使用完整原文。Server draft 直接复制同一源为
`RELEASE-NOTES.md`；draft job 安装锁定依赖以使用相同解析规则。Main 保留版本绑定和既有候选归一化，
Preload 仅运输快照；这两层不按语言过滤，不引入第二份翻译或额外 GitHub 请求。

Desktop、Desktop 托管 Web 与独立 Server 共用的正文组件订阅 `useInterfaceLanguage()`，
只在展示副本选择语言，再做首 H1 去重与 `SafeMarkdown` 渲染。无标记、全空、重复、歧义或解析失败时
保留全文；隐藏节点及递归空容器不阻挡回退。定义按原文顺序 first-wins，完整脚注和链接依赖进入显示副本，
只有定义节点可序列化，公共前言与正文使用原文切片。语言变化不请求、不重置当前/新版本 tab、不改快照或
更新资格；缺少翻译不自动翻译。显示副本统一使用默认 HTML 清洗，允许的标签正常渲染、注释隐藏。

## Check and prompt flow

Main starts the first automatic check five seconds after the first Main Window finishes loading. After a successful
automatic check it waits six hours. On failure it retries after one minute, doubles the delay on each consecutive
failure up to six hours, and resets the delay on automatic success. This retry schedule also applies when a
download stays installable after a failed check. Main uses one timer with no separate wake handler.

Checks share one in-flight Promise. A manual About check can start or join a round without moving the automatic
timer. Only a round with automatic participation that ends in `available` generates a new prompt ID in Main memory,
even if the version was offered before. Dismissal compares the exact ID so an older action cannot clear a later
reminder. Renderer shows the prompt only when attentive and unblocked.

`availableRelease` survives transient failures. Without a completed download, a failed check publishes
`check_failed` and keeps any known candidate. With a completed download, Main holds the ready snapshot and records
the start time. A background check keeps installation available. Starting or joining the check manually shows
`checking`. On completion, Main applies the official stable channel result relative to the running version.

```text
ready_to_install
  -> same candidate: keep downloaded release and progress, clear failure, no prompt
  -> different candidate: replace release, clear progress, publish available for explicit download
  -> no update: clear release, progress and prompt, publish up_to_date
  -> check error: keep ready_to_install with failureReason, no prompt
```

`checkedAt` identifies the start of the round. Only success advances `lastSuccessfulCheckAt` to its completion time.
About shows the latest check time and outcome next to the downloaded version and offers a manual recheck.
Network errors including `net::ERR_*` use the network failure message.

## Download and installation flow

```text
available
  -> explicit download
  -> downloading (one shared Promise, determinate progress)
     -> provider completion -> ready_to_install
     -> reject/error/cancel -> download_failed -> explicit retry download

ready_to_install
  -> explicit install and restart
  -> installing
  -> updater synchronously stages installer
     -> rejected/error -> install_failed; App/Core stay usable
     -> accepted -> native before-quit -> settle in-flight Renderer operations -> one controlled Core drain -> app.exit(0)
```

Downloading, installing and waiting for an install retry block new checks. Starting installation during a background
check discards the held snapshot. Late check results and check errors cannot replace the installation state.
Errors from the installer itself still expose the retry action.

The updater event stream and command Promise can report the same failure. The Main service settles by current state, so
only the first terminal observation changes the snapshot. Download and install actions cannot infer eligibility from a
button; Main checks the current release/status again.

The install order is deliberately updater-first. On Windows the updater can launch the staged installer before calling
`app.quit`; on macOS the native updater owns replacement. Main then intercepts the resulting `before-quit`, waits only
for already-started local Composer operations, and finishes the same bounded Planned Shutdown used by ordinary quit.
This coordination does not persist or restore public Composer input. Main does not ask Core to shut down before
knowing the installer accepted the request. A local preparation failure keeps the App/Core running and allows a later
quit retry.

## Renderer coordination

The update prompt is a dedicated shell projection, not a Core Notification Episode and not a dialog. Notification
heads-up, modal dialogs, Onboarding and shutdown have presentation priority. The prompt has no timer and does not focus
itself. Dismissal changes only Main's in-memory prompt generation; it does not remove the release or badge.

Settings retains two targets in one footer group: the main Settings button restores the persisted last section, while
the sibling update badge deep-links to About without persisting `about`. Both routes use the existing unsaved member
draft guard. The details route confirms the exact release section after paint, focuses its heading, scrolls it into view
and only then dismisses the matching prompt.

Release notes remain remote untrusted text even though the release pipeline originates them from a reviewed repository
file. Main bounds and normalizes them; Renderer renders with the shared SafeMarkdown boundary. The bridge never provides
a download URL or installer path, and the fallback is a fixed product-owned HTTPS destination admitted only for
updater-unavailable or download-failed states.

## Recovery and verification boundary

- Main updater import failure degrades to `updater_unavailable`; it cannot abort App startup.
- Window recreation recovers through `get()` even if a prior changed event was missed.
- Timer disposal and idempotent quit coordination prevent post-quit checks and duplicate Core shutdown.
- Unit tests own source coalescing, prompt generations, retained release, action mutexes, event/reject settlement and
  synchronous install failure.
- Repository tests bind the release-note heading to `package.json.version`; macOS and Windows release verifiers own exact
  source-to-manifest equality, while the macOS merge owns cross-architecture release-metadata equality.
- Renderer tests own the state/action/fallback matrix and safe Markdown; packaged UI acceptance owns Day/Night, compact,
  reduced-motion, focus and overflow. Signed cross-version release qualification remains platform-specific.

## References

- [App Update v9](../contracts/app-update-v9.md)
- [Planned Shutdown](planned-shutdown.md)
- [App Shell navigation](../ui/components/app-shell-navigation.md)
- [macOS packaging](../development/packaging.md)
- [Windows packaging](../development/packaging-windows.md)
