---
document_type: implementation-proposal
version: v1.72
authority: implementation-proposal
status: implemented
revision: 2
review_baseline: 9fd148bea
last_updated: 2026-12-16
---

# 升级 electron-builder，修复 macOS 小尺寸图标花屏

已在 `098e99d2e` 实施。双架构本地打包、图标实测与体积对比见[验收记录](acceptance-shell.md#macos-小尺寸图标与更新包2026-12-16)。
正式签名包和 Windows x64 的验收仍待完成，见第 6 节。

## R2 修订与实施差异

- macOS 更新 ZIP 和 Windows 安装器的压缩方式都有变化。分别比较 ZIP、DMG、安装器及 `app.asar`。
- 将小图标检查放在共享校验函数里，覆盖日常安装的三处验证和正式包的两处验证。
- R2 原计划只检查块名与长度。实施时补查了 ARGB 标记，因为长度正确的块也可能装入 PNG。
  同时实测了 16、32 点的 1× 和 2× 显示效果，只有 1× 能稳定复现旧包花屏。
- Windows 安装验收改为手动进行。`accept-windows-installation.mjs` 写死了旧版 CLI 的
  `contract-v23 ipc-v2`，会误报，本次未修改该脚本。两个辅助程序均在 `resources/bin/` 下。
- 本项目没有在 NSIS 的 define 值里使用 `$(...)`，删除原提案的 `$(appRunning)` 专项，保留运行中升级的退出提示检查。

## 1. 原因

electron-builder 26.15.3 将 16、32、64 像素的 PNG 图层写入 ICNS 的 `icp4`、`icp5`、`icp6` 块。
在 macOS 26.6 上，系统读取旧包的小图标时可能显示黄绿色条纹。只安装一份的用户也可能遇到。
原图 `build/icon.png` 和大尺寸图层正常，因此程序坞里的图标可以正常显示。

electron-builder 26.16.0 引入 icons 1.2.3，将 16 和 32 像素图层改为 `ic04`、`ic05` ARGB 块，并删除 `icp6`。
上游变更见 [electron-builder-binaries #220](https://github.com/electron-userland/electron-builder-binaries/pull/220)
和 [electron-builder #10088](https://github.com/electron-userland/electron-builder/pull/10088)。

## 2. 改动

1. `package.json` 将 electron-builder 从 26.15.3 升到 26.16.0，同步更新锁文件。
   Electron 保持 43.1.1，electron-updater 保持 6.8.9，打包配置不变。
2. [共享检查](../../../scripts/lib/macos-app-verification.mjs)中的 `assertMacosIcon` 按
   `Info.plist` 的 `CFBundleIconFile` 定位图标。检查文件头、文件长度和各块边界，要求 `ic04`、`ic05`
   包含 ARGB 标记和非空负载，拒绝 `icp4`、`icp5`、`icp6`。
3. `verifyAdhocMacosApp` 调用该检查，覆盖日常打包、安装源包、暂存包、最终包。
   `verify-macos-release.mjs` 的 `assertAppMetadata` 也调用它，覆盖 DMG 和更新 ZIP 中的 App。

## 3. 中间版本里与本项目相关的改动

| 改动 | 验证 |
|---|---|
| NSIS 安装载荷改用 BCJ 过滤器，修复原生二进制漏装问题 | 实测安装器体积，全新安装和原位升级后比对三个 EXE 的哈希 |
| pnpm 工作区子包的生产依赖收集方式变化 | 对比新旧 `app.asar` 的文件清单 |
| macOS ZIP 改用 7za 打包并保留符号链接 | 双架构检查解压后的签名、Framework 符号链接、blockmap 和 `latest-mac.yml` |
| 新增缺少生产依赖的警告 | 对比新旧打包日志 |

## 4. 体积

使用同一份应用代码和各架构相同的二进制，分别用升级前后两个版本打包。
交付说明分别记录 macOS arm64 / x64 的 DMG、更新 ZIP 以及 Windows x64 安装器的字节数。
比较各包的 `app.asar` 大小与 `@electron/asar list` 清单，逐项说明新增或缺失的依赖及其运行时用途。
本次不调整打包配置。正式发布产物与本地 ad-hoc 产物分开记录。

## 5. 测试

- 运行 `pnpm typecheck` 和 `pnpm docs:check`。
- 用两个版本打出的真实 ICNS 验证旧包被拒绝、新包通过。
  [单元测试](../../../scripts/lib/macos-app-verification.test.mjs)在内存中构造缺块、截断、越界和错误负载等情况，并接入 CI。

## 6. 验收

- **macOS 日常包已完成隔离验收。** `pnpm package:mac:daily` 通过，访达列表显示星形。
  临时目录已验证安装事务和备份，未对日常安装版执行 `pnpm install:mac:daily`。
- **macOS 正式签名包待验收。** arm64 和 x64 都需运行 `verify-macos-release.mjs`，核对 DMG 和更新 ZIP
  解压后的签名、图标、公证、blockmap、更新清单。与[通知提案第 9 节](system-notification-proposal.md#9-验收)
  一并确认系统设置的通知列表显示星形。
- **Windows x64 待验收。** 同系统通知合并为一轮，按第 4 节比较产物并手动验收安装流程。
  1. Rovai 运行时启动安装器，确认退出提示文字正常，完成原位升级后能启动。
  2. 在干净快照或独立系统用户下全新安装并启动。默认卸载会保留数据。
  3. 两种情况下都将 `Rovai-ai.exe`、`resources/bin/rovai-host.exe`、`resources/bin/rovai.exe`
     的 SHA-256 与新包解包目录逐一比对。
