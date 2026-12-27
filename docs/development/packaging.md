---
document_type: development-guide
authority: macos-build-and-packaging
last_updated: 2026-12-27
---

# macOS 构建、签名与打包

当前本地桌面交付目标是 macOS 14+ Apple Silicon。`package:mac` 和 `dist:mac` 固定生成
arm64 产物；正式签名 workflow 另外生成 x64 产物并组合两种架构的更新清单。

## 桌面包内容

macOS 与 Windows Desktop 只分发 `rovai-host` 和 `rovai` 两个 Rust sidecar。Host 内嵌 Core
运行层，独立 `rovai-core` 可执行文件只保留在开发构建与兼容测试中，不进入 Desktop 安装包、
签名列表或发布验证清单。

ASAR 只包含 `out/main`、`out/preload`、`out/execution-web` 和包元数据。
`build:web` 使用现有 Vite 多入口构建生成 `desktop.html`、`index.html` 和共享的 `assets`，产物仍为 `out/web`。
整个目录通过 `extraResources` 复制到 `web-ui`；Electron 从其 `desktop.html` 加载原生 Renderer 并绑定既有 Preload，
Rust Host 提供 `index.html` 的 Web 入口。两端共用 `web-ui` 中的一份模块、样式和可信离线 Mermaid 资源。
`electron-vite build` 只构建 Main/Preload，`pnpm dev` 使用 Renderer HMR 配置。
执行控制台沿用独立 message 入口，不能依赖文档 Provider、语法查看器或 Mermaid 资源。
验收截图和其他 `out` 子目录不属于发行内容。

根 `dependencies` 只声明 Main 运行时仍需从 npm 包加载的依赖。已编译进 Renderer/Web 的前端库
放在 `devDependencies`，构建时安装，发行包只携带其编译产物。新增依赖时按实际读取路径选择，
不能整体排除 `node_modules`，也不能因为只在构建阶段引用就要求用户额外安装它。

### macOS 小图标校验

打包工具将 `build/icon.png` 转为 ICNS。日常包校验和安装时的三次验证，以及两个架构的正式 DMG 和更新 ZIP 校验，
都通过 [`assertMacosIcon`](../../scripts/lib/macos-app-verification.mjs) 读取 App 的 `CFBundleIconFile`。
检查文件头和块边界，要求 16、32 像素的 `ic04`、`ic05` 块带有 `ARGB` 标记和图像数据，拒绝 `icp4`、`icp5`、`icp6`。
这是当前打包工具的输出约定。旧工具在小图层写入 PNG，可能在 1× 下花屏，即使程序坞和 2× 图标都正常。

改动图标转换工具时，运行 `node --test scripts/lib/macos-app-verification.test.mjs`，并用实际包复核
16 和 32 点的 1× 图标。正式签名包另在系统设置的通知列表核对图标。验证本地构建无需替换日常安装版。

## 构建

构建 Release Rust 二进制与桌面前端。发行包携带 `rovai-host` 和 `rovai` CLI，Host 在进程内运行 Core。

```bash
pnpm build
```

只构建一部分：

```bash
pnpm core:build
pnpm build:desktop
```

生成可直接运行、仅供本地工程验收的 unsigned/ad-hoc `.app`：

```bash
pnpm package:mac:unsigned
```

该命令为 arm64 构建 Rust 二进制和桌面产物，再调用 `electron-builder` 生成目录型 App。
`package:mac` 使用同一路径。日常安装另用带签名与包内容检查的 `package:mac:daily`。

### Electron 下载与受限网络

`package:mac:unsigned` 由 `electron-builder` 解析准确 Electron 归档，过程中仍可能访问
`https://github.com/electron/electron/releases/` 获取 Electron arm64 归档或校验信息。macOS 的默认归档
缓存位于 `~/Library/Caches/electron/`。即使 ZIP 已缓存，`electron-builder` 仍可能联网读取校验信息。

已知当前执行环境不能访问 GitHub，且尚未确认本地归档可用时，不要先在该受限环境运行一遍完整打包再
等待下载失败；应从第一次尝试就使用可访问 GitHub 的执行环境。不得用关闭 TLS、关闭 checksum 或提交
个人镜像地址的方式绕过。

GitHub 暂时不可用、但依赖安装曾成功完成时，可以先从 Electron 包自带的 checksum 验证本地归档，再用
`electronDist` 直接打包。以下命令不硬编码 Electron 版本：

```bash
ELECTRON_ARCHIVE_NAME="$(node -p "'electron-v' + require('./node_modules/electron/package.json').version + '-darwin-arm64.zip'")"
ELECTRON_ARCHIVE="$(find "$HOME/Library/Caches/electron" -type f -name "$ELECTRON_ARCHIVE_NAME" -print | sed -n '1p')"
test -n "$ELECTRON_ARCHIVE" || { echo "Electron archive cache miss" >&2; false; }

EXPECTED_ELECTRON_SHA="$(node -p "require('./node_modules/electron/checksums.json')[process.argv[1]]" "$ELECTRON_ARCHIVE_NAME")"
ACTUAL_ELECTRON_SHA="$(shasum -a 256 "$ELECTRON_ARCHIVE" | awk '{print $1}')"
test "$ACTUAL_ELECTRON_SHA" = "$EXPECTED_ELECTRON_SHA" || { echo "Electron archive checksum mismatch" >&2; false; }

pnpm build
CSC_IDENTITY_AUTO_DISCOVERY=false pnpm exec electron-builder \
  --mac dir --arm64 --config.electronDist="$ELECTRON_ARCHIVE"
```

如果同一轮 `pnpm package:mac:unsigned` 已明确完成前置构建、只在 Electron 下载阶段失败，恢复时跳过上面
的 `pnpm build`，直接执行最后一条 `electron-builder` 命令，避免重复 Release 编译。生成 DMG 时把
`--mac dir` 改为 `--mac dmg`。缓存缺失或 checksum 不匹配时必须恢复可信网络后使用标准命令，不得把
未验证归档传给 `electronDist`。

产物：

```text
dist/mac-arm64/Rovai AI.app
```

外层产品名、App bundle、主可执行文件与 Helper 名统一为 `Rovai AI` / `Rovai AI.app`。Bundle ID
继续使用 `ai.rovai.desktop`，旧的 `Rovai-ai` userData 由启动兼容层继续采用，不因产品名改动而丢失。

生成 DMG：

```bash
pnpm dist:mac
```

该命令同时生成安装用 DMG、自动更新用 ZIP 和 `latest-mac.yml`。DMG/ZIP 使用 URL 安全的
`Rovai-AI-<version>-<arch>` 文件名；文件名由 `package.json#build.mac.artifactName` 决定，DMG
内部仍是 `Rovai AI.app`。

正式 arm64 和 x64 手动安装镜像使用 ULMO（LZMA）压缩。新安装、手动下载和需要手动迁移
签名的用户会少下载数据。应用内升级下载各架构的 ZIP。`build.dmg.writeUpdateInfo` 设为
`false`，让 electron-builder 仅为 ZIP 写入 macOS 更新清单，省去 DMG blockmap。

## 主动检查更新发布集合

正式打包 App 在首个主窗口加载完成 5 秒后主动检查。自动检查成功后等 6 小时，失败后从 1 分钟开始
逐次加倍重试，最长等 6 小时。Main 通过包内的 `app-update.yml` 读取官方 `murray17/rovai-ai` GitHub Release 通道。
更新包下载后继续检查，仍是同版或检查失败时可继续安装。官方改推其他可用版本时只提供该版本的下载，
确认已是最新时撤下旧候选。下载、安装和重启由用户显式确认，下载进度由 Renderer 投影。
“安装并重启”先让 updater stage 安装器，再进入既有受控关闭。

发布前用 macOS arm64、x64 签名包分别验证。从具备下载后检查能力的 N 版下载 N+1，保持 App 运行且不安装，
合盖过夜并在唤醒前发布 N+2。核对唤醒后的检查、断网重试和新版本提醒，确认用户下载并安装后重启到 N+2。

本地隔离 packaged UI 验收可以在同时满足隔离实例 admission 时设置
`ROVAI_DISABLE_AUTO_UPDATE_CHECKS=1`，避免访问真实 Release 通道。该变量不对日常实例生效，也不构成
更新功能或签名连续性的发布证据。完整状态与发布说明语言合同见 [App Update v9](../contracts/app-update-v9.md)。

[`build/release-notes.md`](../../build/release-notes.md) 是 macOS 与 Windows 共用的唯一发布说明源；
`package.json#build.releaseInfo.releaseNotesFile` 必须显式指向它。首个非空行必须是
`# Rovai AI v<package.json version>`，正文必须非空且不超过 100,000 字符。electron-builder 把其原始
Markdown 写入 `latest-mac.yml` / `latest.yml` 的 `releaseNotes`。updater 使用该字段显示页面日志，排除 GitHub Atom HTML
fallback。发布者不得手工维护另一份 manifest 日志，也不得为日志展示增加 Renderer
GitHub 请求；版本提升必须在同一个 Release PR 中更新该文件。

新发布的共用文件必须同时包含非空英文和简体中文段。版本首标题保留在公共前言中，语言标记是
Markdown 语法树的顶层独立单行 HTML 注释，段正文从标记后开始，直到下一个标记或文件结束。
标记必须与相邻内容分隔，使解析器可识别独立节点；推荐如下格式，精确语法由
[App Update v7](../contracts/app-update-v7.md#language-boundaries)拥有：

```markdown
# Rovai AI v<package.json version>

<!-- lang:en -->

## What's new

- English changes and upgrade guidance.

<!-- lang:zh-CN -->

## 更新内容

- 中文更新内容及升级提醒。
```

公共前言只放两种语言共用的内容；升级提醒等需要翻译的内容必须分别写入对应语言段。
`check-release-source.mjs` 和 Server draft 组装使用同一个 CommonMark/GFM 解析器，拒绝缺少中英文、
重复语言标记、格式歧义或空语言段。仅隐藏注释、HTML、定义、禁用图片及递归空容器不算正文，
不能用它们满足非空门禁。GitHub Release 正文使用完整文件（`--notes-file`），不能只取一种语言；
Server draft 流程已直接复用此源。manifest 与内嵌日志也保留完整原文。
应用展示按当前界面语言选择副本，匹配缺失或为空时按 v7 回退；无标记历史、全空或异常分段保留全文。
文档级链接和完整脚注按原文 first-wins 保留，不能依赖所选语言段覆写同名定义；建议使用不同标识符。
切换界面语言不发请求、不重置日志版本选择、不修改 updater 快照；具体显示规则见
[App Update v7](../contracts/app-update-v7.md#document-level-definitions-and-display-cleanup)，不属于发布字节变更。

Desktop Main 也在构建时内嵌此文件，并只在首标题与运行版本完全匹配时把它作为当前版本日志投影给
Renderer。更新页离线显示当前日志；新版日志继续只来自既有更新检查结果。`releaseInfo.releaseNotesFile`
本身仅保证更新清单内容，不能替代 App 内嵌。验收打包产物时应核对 Main 快照与页面都含当前日志。

[`build/release-metadata.json`](../../build/release-metadata.json) 记录与包版本绑定的发布日期 UTC 时间戳。
版本提升时与更新日志一同更新；`build:desktop` 在打包前校验版本一致且日期规范，避免把上一版日期带入
新包。正式发布时对照 GitHub Release 的实际发布日期；若跨日，须在分发产物前修正元数据并重新构建。
Main 与 Desktop 托管的 Web 页面只在元数据版本匹配运行版本时离线展示该日期；新版日期仍取自 updater。

macOS 正式 Release 必须在同一个版本标签中上传以下完整集合：

```text
Rovai-AI-<version>-arm64.dmg
Rovai-AI-<version>-arm64.zip
Rovai-AI-<version>-arm64.zip.blockmap
Rovai-AI-<version>-x64.dmg
Rovai-AI-<version>-x64.zip
Rovai-AI-<version>-x64.zip.blockmap
latest-mac.yml
```

`.github/workflows/macos-signed-build.yml` 分架构构建并验证后，生成一个名为
`rovai-macos-signed` 的组合 artifact。它的 `latest-mac.yml` 由
`scripts/merge-macos-update-info.mjs` 合并，只包含 arm64 与 x64 的更新 ZIP。发布者只能上传这份
组合清单，不能任选一个架构构建出的单架构 `latest-mac.yml`。少任一 ZIP 或清单时，另一架构可能
拿到错误更新包，因此发布必须 fail closed。每个架构的 `scripts/verify-macos-release.mjs` 还必须验证
清单日志与源 Markdown 完全相同；合并器拒绝两个架构之间任何稳定 Release 元数据差异。
合并输出必须保持 YAML 1.1 字符串兼容性，尤其不能省略 `releaseDate` 的引号；否则
`electron-updater` 会将时间戳解析为 `Date` 对象，旧客户端会丢弃候选版本的日期。
`scripts/lib/macos-update-info.test.mjs` 使用更新器自身的解析器验证合并前后字段和值类型一致。

签名工作流在两种 Mac 上用 Electron 网络栈运行下载回归，从各自最终的 ZIP 重算分块索引，
并在签名报告中记录发布索引的大小和 SHA-256。签名验证另用系统 `shasum -a 512` 读取最终 ZIP，
核对更新清单和索引生成器各自给出的 SHA-512。更新器从 ZIP 地址加 `.blockmap` 自动获取索引。
从 DMG 新装且没有旧 ZIP 时直接下载全量。常规增量从连续两版发布索引后开始，旧 ZIP 和索引需要匹配。
如果上次索引获取失败，本机可能保留旧索引，下次更新可能额外传输一次增量数据。

共用下载器核对 GitHub 单段响应的 HTTP 206、字节区间、目标大小及实际长度。异常时终止分段，
关闭临时文件，从原始发布地址重新下载整包。拼合与全量结果都要通过清单的 SHA-512 校验，
macOS 安装继续使用原有签名校验。关于页沿用普通进度条，回退时总量和百分比会按整包重新计算。

将 Server 草稿、两个平台的更新清单及 Windows 安装器索引准备在同一草稿后，
向 `release-asset-transfer.yml` 的 `manifest.files` 提供两个 DMG、两个 ZIP、两个 ZIP 索引和
Windows EXE 的文件名、大小及 SHA-256。工作流校验来源，上传这七个文件，再从已上传资产的摘要
生成统一的 `SHA256SUMS.txt`。两个更新清单、Windows 安装器索引和 Server 附件的摘要取自草稿，
上传时应与同一提交的构建产物或源脚本逐一比对。重复运行会核对既有资产。若已纠正草稿附件，
先核实其来源和摘要，再移除草稿里过期的 `SHA256SUMS.txt` 并重跑。发布者公开后应匿名读取
两份索引，并检查两个 ZIP 的单段 GET 返回正确的 `206` 和 `Content-Range`。

已发布的 v0.0.1 没有 ZIP/`latest-mac.yml`，旧 App 也没有自动安装能力，所以
`v0.0.1 → v0.0.2` 是一次性手动迁移。后来到 v0.4.0 的公共 macOS 包使用仓库原有的临时自签名
`Rovai Release Signing`；本地 daily 包是 ad-hoc 签名。它们的 designated requirement 均不与
Apple Developer ID 身份兼容。切换到 Developer ID 的第一个版本，即使旧 App 在“关于与更新”中查到并下载了
新版本，Squirrel.Mac 的安装阶段也不能作为成功升级路径。发布说明和公告必须明确要求这两类 macOS
用户首次手动下载新版 DMG、退出旧 App、替换 `Rovai AI.app` 后再启动。保持 Bundle ID
`ai.rovai.desktop` 和原有用户数据路径；不要卸载或清理用户数据。只有完成这次迁移并安装 Developer ID
版本后，后续同一 Apple Team ID 的正式版本才能使用应用内“安装并重启”；发布前仍须以真实旧版→新版
升级验收确认。

## 本地签名

普通本地 `package:mac` / `package:mac:unsigned` / `package:mac:daily` 关闭自动证书发现并显式使用
`identity=-`，因此生成 ad-hoc 签名产物。前两者只用于隔离开发验收；需要显式提升到日常
`/Applications` 时，必须使用带完整验证门的 `package:mac:daily` 和 `install:mac:daily`。任何本地 ad-hoc
产物都不能作为自动升级签名连续性或正式分发签名的证据。

检查 App、Host 与 CLI 签名：

```bash
codesign --verify --deep --strict "dist/mac-arm64/Rovai AI.app"
codesign --verify --strict \
  "dist/mac-arm64/Rovai AI.app/Contents/Resources/bin/rovai-host"
codesign --verify --strict \
  "dist/mac-arm64/Rovai AI.app/Contents/Resources/bin/rovai"
```

仓库签名 workflow 与本地安装入口相互独立：它从受保护的 `release-signing` 环境导入 Developer ID
Application 证书，校验 SHA-256 指纹和 Team ID，使用现有 Hardened Runtime entitlements。electron-builder
完成 App 签名、公证及贴票后，workflow 调用 [镜像转换脚本](../../scripts/compress-macos-dmg.sh)，
在原文件所在卷生成 ULMO 临时镜像。脚本验证镜像格式、完整性和转换前后解压整盘的 SHA-256，再原子替换
DMG。整盘校验覆盖已签名的 App、Finder 窗口布局、背景图和 Applications 链接。
随后 workflow 把最终 DMG 提交 Apple 公证并贴票。发布文件的下载校验值取自贴票后的最终文件。
每个架构的 verifier 检查 ULMO 格式、Apple Developer ID 签名链、Team ID、designated requirement、
App/Host/CLI 架构、App/DMG 票据和 Gatekeeper 准入；任何一项失败都不得发布。本地 daily 命令不得
调用或放宽这两个 Release 入口。证书、密码和公证 API Key 不得写入仓库。

本地可对 `pnpm dist:mac` 生成的 DMG 副本运行 `bash scripts/compress-macos-dmg.sh "<副本路径>"`。
首次发布 ULMO 前，在 Intel Mac 或 macOS 14 上分别记录原包与候选包的首次校验挂载时间及复制 App
到空目录的耗时，并检查复制后的 App 签名。LZMA 解压会增加安装时的 CPU 开销。

DMG 贴票和 verifier 的 App、DMG、更新 ZIP 票据验证使用同一个有限重试入口。仅在
Apple `NSURLErrorDomain` / `kCFErrorDomainCFNetwork` 明确报告超时、DNS、连接失败或
连接中断时重试，最多执行 6 次，等待依次为 20、40、60、60、60 秒；最终仍须原命令成功。
票据缺失、验证失败、签名异常、未知 Error 68 和进程错误立即失败。证书、签名、公证提交、
Gatekeeper 与产物校验标准不变；不会把网络重试当作通过证据。

electron-builder 内置的 App 贴票也采用同一上限：仅在其明确报告 App 贴票失败且包含上述
Apple 网络错误时，在同一工作区重跑原有签名构建命令，复用已完成的 Rust 编译。
自动公证配置保持启用，原命令成功后仍须完成 DMG 公证和全部 verifier 检查；
编译、签名、证书或其他构建失败不触发此重试。

### 首次配置 Apple Developer ID 发布环境

1. 在 Apple Developer 的 Certificates 中创建 **Developer ID Application** 证书（不是 Apple Development、
   Apple Distribution 或 Developer ID Installer）。在生成 CSR 的同一台 Mac 钥匙串中保留私钥，把证书与
   私钥导出为有密码的 `.p12`。Apple Developer Team ID 应与证书名称末尾的括号内容一致。
2. 在 App Store Connect 的“用户与访问 → 集成”确认 Team API Key 权限；首次使用 API 时 Account Holder
   可能需要先申请访问。创建可用于 Notary Service 的 **Team Key**，妥善保存只能下载一次的 `.p8`、
   Key ID 和 Issuer ID。Individual API Key 不能用于 `notarytool`。不要把 `.p12`、`.p8`、密码或
   base64 内容提交到仓库或贴到 Issue/日志。
3. 在 GitHub 仓库的 `release-signing` Environment 设置变量 `MAC_RELEASE_TEAM_ID`（10 位 Team ID）和
   `MAC_RELEASE_CERT_SHA256`（证书 SHA-256 指纹，64 位大写十六进制、无冒号）。设置 Secrets：
   `MAC_CSC_LINK`（`.p12` 的 base64）、`MAC_CSC_KEY_PASSWORD`（导出密码）、
   `APPLE_API_KEY_BASE64`（`.p8` 的 base64）、`APPLE_API_KEY_ID`、`APPLE_API_ISSUER`。
   本地可用 `openssl x509 -in certificate.pem -noout -fingerprint -sha256` 读取指纹，或从 Keychain
   Access 导出证书后读取；只记录指纹，不公开私钥。
4. 合入发布代码并提升版本与 `build/release-notes.md` 后，从 `main` 手动运行
   `.github/workflows/macos-signed-build.yml`。它先检查证书指纹和有效身份，分别签名、公证 App，
   再公证 DMG，最后验证两种架构并合并唯一的 `latest-mac.yml`。只有完整的
   `rovai-macos-signed` artifact 和全部验证通过后，才能把七件 macOS 发布集合上传到同一 GitHub Release。
5. 在 Apple Silicon 和 Intel 隔离机器上验证新 DMG 的首次安装，再用上一版同一 Team 的 Developer ID
   正式包验证有旧 ZIP 的增量、无缓存的全量和分段异常后的全量，逐项完成“安装并重启”并核对原用户数据。
   切换时的旧临时签名用户按上文执行一次手动迁移，不能把其旧 App 能显示更新视为
   安装已获验证。

本机需要把已验收构建提升为日常安装版时，使用专用 ad-hoc 入口：

```bash
pnpm package:mac:daily
pnpm install:mac:daily
```

`package:mac:daily` 不读取本机 Keychain 证书；构建后立即验证 App、Host、CLI 的架构、ad-hoc 签名、
CDHash designated requirement 与 Bundle ID，并拒绝证书签名或缺少有效 ad-hoc 签名的候选。
`install:mac:daily` 只接受 `/Applications/Rovai AI.app` 作为规范目标；它在修改日常路径前验证源 bundle，
并用 no-follow 路径项检查拒绝任何已有 backup 和符号链接 target，包括 dangling symlink。复制到目标同
文件系统暂存路径后再次验证，原子替换后第三次验证。交换前失败会报告旧安装未改变；交换后失败时尽力
恢复旧安装并保留验证失败的新候选供诊断。若宿主在回滚期间继续拒绝改名，错误会明确报告规范路径是旧
安装、未验证候选或缺失，以及旧备份是否仍被保留，不会误报已恢复。脚本不会覆盖备份或修改日常
`userData`。普通 `package:mac` 虽然也是 ad-hoc，但没有完成 daily 的打包后门禁，仍不得代替
`package:mac:daily` 作为提升入口。

## 隔离运行打包 App

`dist/mac-arm64/Rovai AI.app` 会被下次打包覆盖。日常安装版必须位于仓库外。
运行产物按[隔离启动命令](local-workflow.md#打包产物构建与运行分开)创建独立 `userData`。
重新打包后，旧进程仍使用原 bundle。只停止本次验收实例，再用新目录启动。

打包 App 可直接启动，无需在系统安装 Node.js、pnpm、Rust 或 Agent Runtime。创建 AgentRun 时，Core 核对目标平台、工作区和所选 Runtime，由真实 Host 按原生协议检查所需的认证、权限和参数。用户无需先跑一次完整健康检查。[安装发现与真实 Host 验证](../architecture/runtime-catalog-boundaries.md#安装发现与真实-host-验证)

用户工作区可以是普通目录或无 Commit 的空 Git 仓库。Git 相关功能会按当前目录动态
探测，不是 App 启动或 Thread 创建的全局硬门。

## 产物检查

确认架构和内置 Host/CLI：

```bash
file "dist/mac-arm64/Rovai AI.app/Contents/MacOS/Rovai AI"
file "dist/mac-arm64/Rovai AI.app/Contents/Resources/bin/rovai-host"
file "dist/mac-arm64/Rovai AI.app/Contents/Resources/bin/rovai"
```

需要确认本次 release Host 已进入 App 时，可比较 Mach-O UUID（以下以 arm64 staging 为例）：

```bash
dwarfdump --uuid resources/bin/macos-arm64/rovai-host
dwarfdump --uuid \
  "dist/mac-arm64/Rovai AI.app/Contents/Resources/bin/rovai-host"
dwarfdump --uuid resources/bin/macos-arm64/rovai
dwarfdump --uuid \
  "dist/mac-arm64/Rovai AI.app/Contents/Resources/bin/rovai"
```

codesign 会修改签名相关字节，因此不要把签名后文件的逐字节 `cmp` 当作唯一一致性
判断。

真实 App 截图和隔离 `userData` 使用方法见
[桌面 UI 验收](ui-acceptance.md)。
