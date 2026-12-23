---
document_type: ui-theme-contract
authority: renderer-theme-tokens
status: accepted
last_updated: 2026-12-22
---

# 五套配色 Token

按语义名查表。列使用稳定的 ThemeId，值为 [theme.css](../../../packages/ui/src/theme.css) 在该配色下最终选中的 CSS 声明。同一行的 `=` 表示与 day 列相同。共享别名保留 `var(...)`，由当前配色解析。组件消费角色与主题注册分别见 [DESIGN.md](../../../DESIGN.md#colors) 与[主题索引](README.md)。

## 界面、文字和状态

| Token | day | night | horizon | classic-red | ember |
|---|---|---|---|---|---|
| `--canvas` | `#eceeef` | `#0d1114` | `#f1f0ec` | `#f1f0f1` | `#171717` |
| `--surface` | `#fbfbfa` | `#151a1e` | `=` | `#fcfbfc` | `#202020` |
| `--surface-raised` | `#ffffff` | `#1b2227` | `=` | `=` | `#2b2b2b` |
| `--surface-subtle` | `#f0f2f4` | `#1a2024` | `#f4f4f2` | `#f7f6f6` | `#252525` |
| `--surface-muted` | `#e7eaed` | `#242d33` | `#eaeae7` | `#f0ebec` | `#333333` |
| `--surface-selected` | `#e9ecee` | `#222c33` | `#e9e9e4` | `#eee4e6` | `#373737` |
| `--surface-hover` | `#e8eaea` | `#1d252b` | `#eeeeea` | `#f2ebed` | `#303030` |
| `--surface-sunken` | `#e4e8eb` | `#10161a` | `#e9e9e6` | `#eae7e8` | `#191919` |
| `--workspace-surface-subtle` | `#f4f5f4` | `#11171b` | `#f5f5f3` | `#f7f7f7` | `#222222` |
| `--workspace-surface-raised` | `#ffffff` | `#1c2328` | `=` | `=` | `#2c2c2c` |
| `--workspace-surface-hover` | `#e8ebec` | `#1d252a` | `#eeeeec` | `#f2f1f2` | `#323232` |
| `--workspace-surface-selected` | `#e4eaee` | `#22303a` | `#e9e9e4` | `#eceaeb` | `#3a3030` |
| `--workspace-line` | `#d5dadd` | `#2b353b` | `#e2e3df` | `#e6e4e5` | `#3b3b3b` |
| `--workspace-line-strong` | `#bdc6ca` | `#3d4950` | `#c7cac3` | `#c8c4c6` | `#5c5c5c` |
| `--workspace-steel` | `#476b85` | `#8fadc0` | `#586e67` | `#6c686a` | `#bdbdbd` |
| `--workspace-steel-ink` | `#34576f` | `#b8d0df` | `#435c52` | `#3b383a` | `#e1e1e1` |
| `--workspace-attention-soft` | `#f4ecdf` | `#302617` | `=` | `=` | `#392e21` |
| `--workspace-faint` | `#71808a` | `#8998a1` | `#6b6e67` | `#696567` | `#a8a8a8` |
| `--runtime-logo-surface` | `#ffffff` | `=` | `=` | `=` | `=` |
| `--home-surface` | `#ffffff` | `#181d21` | `#fdfcf9` | `=` | `#1b1b1b` |
| `--topbar` | `#fbfbfa` | `#151a1e` | `#fdfcf9` | `#ffffff` | `#292929` |
| `--ink` | `#171b20` | `#e7ecef` | `#30322f` | `#2b292c` | `#e6e6e6` |
| `--muted` | `#616a73` | `#abb5bc` | `#666963` | `#656165` | `#b8b8b8` |
| `--faint` | `#6e7382` | `#919da6` | `#6b6e67` | `#696567` | `#a7a7a7` |
| `--line` | `#dfe4e8` | `#333e46` | `#e2e3de` | `#e7e3e5` | `#373737` |
| `--resize-line` | `#777777` | `=` | `=` | `=` | `=` |
| `--line-strong` | `#c7cfd6` | `#53616b` | `#c6c9c2` | `#c8c4c6` | `#595959` |
| `--control-line` | `#8b9389` | `#687b88` | `#8b9187` | `#948f92` | `#737373` |
| `--brand` | `#526f88` | `#7897ae` | `#586e67` | `#ce3e4e` | `#cd3434` |
| `--brand-hover` | `#3d5874` | `#b1c8d8` | `#43574f` | `#b83242` | `#d53a3a` |
| `--brand-contrast` | `#ffffff` | `#091116` | `=` | `=` | `=` |
| `--brand-soft` | `#e9eef3` | `#22303a` | `#e9eeea` | `#faedef` | `#3b2626` |
| `--brand-ink` | `#405f7e` | `#c0d4e1` | `#435c52` | `#373437` | `#ff8a8a` |
| `--neutral-selected` | `#eeeef0` | `#292e32` | `#e9e9e4` | `#eee4e6` | `#352728` |
| `--neutral-hover` | `#f3f3f4` | `#23292e` | `#eeeeea` | `#f4edef` | `#303030` |
| `--update-progress-fill` | `#2879e8` | `#60a5fa` | `=` | `=` | `#df4141` |
| `--aurora` | `#719d94` | `#7eaea2` | `=` | `=` | `#7eaea2` |
| `--aurora-soft` | `#e7f0ec` | `#1c2c29` | `=` | `=` | `#1c2c29` |
| `--violet` | `#9082b4` | `#aa9bc6` | `=` | `=` | `#aa9bc6` |
| `--violet-soft` | `#efebf6` | `#272431` | `=` | `=` | `#272431` |
| `--rail` | `#f3f4f4` | `#11161a` | `#f3f1ec` | `#f8f5f6` | `#242424` |
| `--rail-ink` | `#626b72` | `#a6b1b8` | `#656962` | `#625e62` | `#c2c2c2` |
| `--rail-line` | `#dadde0` | `#313b43` | `#e0e1db` | `#e7e1e4` | `#111111` |
| `--rail-logo` | `#526f88` | `#b1c8d8` | `#586e67` | `=` | `#f0f0f0` |
| `--ember` | `#d3a45f` | `#d2aa72` | `#b68c55` | `=` | `#e33838` |
| `--ember-soft` | `#f8edda` | `#302719` | `#f6ecd9` | `#f6eddf` | `#3b2727` |
| `--success` | `#3e775c` | `#82b695` | `=` | `=` | `#82b695` |
| `--success-soft` | `#e7f1ea` | `#1a2b22` | `=` | `=` | `#1a2b22` |
| `--success-contrast` | `#ffffff` | `#0a140e` | `=` | `=` | `#0a140e` |
| `--attention` | `#8a6226` | `#d2ac70` | `=` | `=` | `#d2ac70` |
| `--attention-soft` | `#f8edda` | `#302719` | `=` | `=` | `#302719` |
| `--attention-contrast` | `#ffffff` | `#160f08` | `=` | `=` | `#160f08` |
| `--danger` | `#a24c46` | `#d6857f` | `=` | `=` | `#d6857f` |
| `--danger-soft` | `#f7e6e3` | `#321e1d` | `=` | `=` | `#321e1d` |
| `--danger-contrast` | `#ffffff` | `#160d0c` | `=` | `=` | `#160d0c` |
| `--info` | `#416c86` | `#83afc9` | `=` | `=` | `#83afc9` |
| `--info-soft` | `#e5eef3` | `#182832` | `=` | `=` | `#182832` |
| `--info-contrast` | `#ffffff` | `#071319` | `=` | `=` | `#071319` |
| `--neutral` | `#5f6678` | `#abb5bc` | `=` | `=` | `#abb5bc` |
| `--neutral-soft` | `#ecefe9` | `#242d33` | `=` | `=` | `#242d33` |
| `--focus` | `#526f88` | `#8fb3cb` | `#586e67` | `#373437` | `#f17777` |
| `--focus-soft` | `rgba(82, 111, 136, 0.16)` | `rgba(143, 179, 203, 0.18)` | `rgba(88,110,103,.13)` | `rgba(55,52,55,.12)` | `rgba(241,119,119,.16)` |
| `--approval-line` | `#d8bd87` | `#8f7447` | `=` | `=` | `#8f7447` |

## 设置与表单

| Token | day | night | horizon | classic-red | ember |
|---|---|---|---|---|---|
| `--settings-choice-line` | `#e0e4e7` | `#343e45` | `#dedfd9` | `#e1e1e1` | `#4a4a4a` |
| `--settings-choice-selected-line` | `#a5adb4` | `#778188` | `#8c9b7f` | `#c75b68` | `#ed6868` |
| `--settings-choice-selected-surface` | `#ffffff` | `#181d21` | `#fdfcf9` | `#eee4e6` | `#1b1b1b` |
| `--settings-choice-hover` | `#fafbfb` | `#1c2429` | `#f5f5f2` | `#fcf6f7` | `#333333` |
| `--settings-field-line` | `#cbd1d6` | `#465159` | `#c7cbc2` | `#cdcdcd` | `#666666` |
| `--settings-switch-off` | `#8c939a` | `#535f68` | `=` | `=` | `#666666` |
| `--settings-switch-thumb` | `#fff` | `=` | `=` | `=` | `#ffffff` |
| `--settings-select-arrow` | `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='m4.5 6.25 3.5 3.5 3.5-3.5' fill='none' stroke='%23616b74' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E")` | `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='m4.5 6.25 3.5 3.5 3.5-3.5' fill='none' stroke='%23aeb9c1' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E")` | `=` | `=` | `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='m4.5 6.25 3.5 3.5 3.5-3.5' fill='none' stroke='%23b8b8b8' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E")` |
| `--input` | `#ffffff` | `#1b2227` | `=` | `=` | `#232323` |
| `--new-camp-picker-surface` | `#ffffff` | `#1b2227` | `=` | `=` | `#2b2b2b` |
| `--new-camp-picker-soft` | `#e9eef3` | `#22303a` | `#f5f5f3` | `#f4f4f4` | `#3a2929` |
| `--new-camp-picker-hover` | `#edf2f5` | `#24323b` | `#efefec` | `#efefef` | `#353535` |
| `--new-camp-picker-line-strong` | `#8296a4` | `#6a8190` | `#8f948a` | `#909090` | `#757575` |
| `--channel-feishu` | `#3370ff` | `#7fa2ff` | `=` | `=` | `#7fa2ff` |
| `--channel-dingtalk` | `#0b7cff` | `#62a8ff` | `=` | `=` | `#62a8ff` |
| `--qr-canvas` | `#ffffff` | `=` | `=` | `=` | `=` |
| `--dialog-field-label` | `#707070` | `#a6abb2` | `#686b65` | `=` | `#b9b9b9` |
| `--dialog-field-line` | `#e2e4e7` | `#3b434a` | `#d7d9d3` | `#dddddd` | `#555555` |
| `--dialog-field-line-hover` | `#bcc3ca` | `#697983` | `#afb5ac` | `#b6b6b6` | `#828282` |

## 会话、队员与执行

| Token | day | night | horizon | classic-red | ember |
|---|---|---|---|---|---|
| `--pending-secondary-canvas` | `#ffffff` | `=` | `=` | `=` | `=` |
| `--pending-secondary-ink` | `#262626` | `=` | `=` | `=` | `=` |
| `--conversation-surface` | `#ffffff` | `#181d21` | `#fdfcf9` | `=` | `#1b1b1b` |
| `--conversation-user-message-surface` | `#f5f5f4` | `#24282b` | `#f0efeb` | `#f5f4f4` | `#282828` |
| `--conversation-user-message-line` | `#f5f5f4` | `#24282b` | `#f0efeb` | `#f5f4f4` | `#282828` |
| `--execution-running-surface` | `#fafafa` | `#1b2024` | `#f4f4f2` | `#f7f6f6` | `#242424` |
| `--execution-surface` | `#ffffff` | `#181d21` | `=` | `=` | `#1b1b1b` |
| `--conversation-find-match` | `#f4e4c3` | `#5a4725` | `=` | `=` | `#5a4725` |
| `--conversation-find-current` | `#edc66f` | `#845f23` | `=` | `=` | `#845f23` |
| `--conversation-find-line` | `#bd8a38` | `#d2ac70` | `=` | `=` | `#d2ac70` |
| `--inspector-surface` | `#ffffff` | `#171d21` | `=` | `=` | `#242424` |
| `--conversation-inspector-line` | `#c7cfd6` | `#53616b` | `#d6d8d3` | `#d6d6d2` | `#5b5b5b` |
| `--conversation-selection-surface` | `#efefef` | `#2d2d2d` | `#e9e9e9` | `#e6e6e6` | `#2a2a2a` |
| `--conversation-action` | `#2b2b2c` | `#e5e5e7` | `#303733` | `#ce3e4e` | `#cd3434` |
| `--conversation-action-ink` | `#2b2b2c` | `#e5e5e7` | `#303733` | `#373437` | `#e6e6e6` |
| `--conversation-action-hover` | `#1a1a1b` | `#ffffff` | `#212723` | `#b83242` | `#d53a3a` |
| `--conversation-action-contrast` | `#ffffff` | `#171719` | `=` | `=` | `=` |
| `--conversation-control-line` | `#949494` | `#767a7e` | `#90958c` | `#948f92` | `#6e6e6e` |
| `--conversation-focus` | `#2b2b2c` | `#d4d4d8` | `#4f6256` | `#373437` | `#f17777` |
| `--conversation-focus-soft` | `rgba(43, 43, 44, 0.12)` | `rgba(212, 212, 216, 0.16)` | `rgba(79,98,86,.12)` | `rgba(55,52,55,.12)` | `rgba(205,52,52,.20)` |
| `--conversation-route-accent` | `#7a7d80` | `#a2a6aa` | `#8b918a` | `#8d8d8d` | `#cc8d8d` |
| `--conversation-unread` | `#1683ff` | `#5aa7ff` | `=` | `=` | `#ef5555` |
| `--mention-ink` | `#2f61c8` | `#9cc7e2` | `=` | `=` | `#f1b2b2` |
| `--mention-ink-hover` | `#244ea7` | `#c2ddeb` | `=` | `=` | `#ffd0d0` |
| `--mention-feedback` | `rgba(47, 97, 200, 0.08)` | `rgba(156, 199, 226, 0.08)` | `=` | `=` | `rgba(241,178,178,.09)` |
| `--mention-popover-portrait-scrim` | `rgba(32, 36, 56, 0.10)` | `rgba(0, 0, 0, 0.15)` | `=` | `=` | `rgba(0, 0, 0, 0.15)` |
| `--mention-popover-label-line` | `rgba(255, 255, 255, 0.45)` | `rgba(255, 255, 255, 0.34)` | `=` | `=` | `rgba(255, 255, 255, 0.34)` |
| `--mention-popover-label-surface` | `rgba(32, 36, 56, 0.34)` | `rgba(9, 17, 22, 0.72)` | `=` | `=` | `rgba(9, 17, 22, 0.72)` |
| `--mention-popover-arrow-x` | `28px` | `=` | `=` | `=` | `=` |
| `--mention-popover-accent` | `var(--brand)` | `=` | `=` | `=` | `=` |
| `--conversation-inline-code-canvas` | `#eef0f1` | `#343536` | `#ebeeec` | `#f2f2f2` | `#363232` |
| `--conversation-code-block-canvas` | `#f4f5f5` | `#28292a` | `#f5f6f5` | `#f7f7f7` | `#222222` |
| `--conversation-code-line` | `#d9dee1` | `#3d3f41` | `#dfe3e0` | `#e6e6e6` | `#383838` |
| `--member-avatar-size` | `32px` | `=` | `=` | `=` | `=` |
| `--member-avatar-accent` | `var(--identity-1)` | `=` | `=` | `=` | `=` |
| `--conversation-prose-width` | `76ch` | `=` | `=` | `=` | `=` |
| `--conversation-artifact-width` | `930px` | `=` | `=` | `=` | `=` |
| `--conversation-avatar-gutter` | `42px` | `=` | `=` | `=` | `=` |
| `--conversation-composer-width` | `790px` | `=` | `=` | `=` | `=` |
| `--conversation-user-message-max-width` | `690px` | `=` | `=` | `=` | `=` |
| `--conversation-user-message-width-offset` | `36px` | `=` | `=` | `=` | `=` |

## 文件、证据与差异

| Token | day | night | horizon | classic-red | ember |
|---|---|---|---|---|---|
| `--file-canvas` | `#ffffff` | `#1b1b1b` | `=` | `=` | `#1b1b1b` |
| `--file-hover` | `#f0f0f0` | `#2b2b2b` | `=` | `=` | `#2b2b2b` |
| `--file-selected` | `#e8e8e8` | `#343434` | `=` | `=` | `#343434` |
| `--file-line` | `#e5e5e5` | `#343434` | `=` | `=` | `#343434` |
| `--file-ink` | `#282828` | `#dedede` | `=` | `=` | `#dedede` |
| `--file-muted` | `#707070` | `#a0a0a0` | `=` | `=` | `#a0a0a0` |
| `--file-preview-width` | `56%` | `=` | `=` | `=` | `=` |
| `--file-update-marker` | `#b7791f` | `#d2ac70` | `=` | `=` | `#d2ac70` |
| `--resource-link` | `#2b66d9` | `#84b0ff` | `=` | `=` | `#9dc2f5` |
| `--resource-link-hover` | `#1e4fb8` | `#b3d0ff` | `=` | `=` | `#c1dafd` |
| `--inline-code-canvas` | `#e9eceb` | `#353b3f` | `#ebeeec` | `#f0f0f0` | `#363636` |
| `--shell-result-canvas` | `#f3f4f3` | `#373f43` | `#f0f2f0` | `#f5f5f2` | `#292929` |
| `--code-block-canvas` | `#eef2f5` | `#1d252b` | `#f5f6f5` | `#f7f7f7` | `#242424` |
| `--evidence-canvas` | `#f4f6f3` | `#12191d` | `#f4f5f4` | `#f6f6f6` | `#1b1b1b` |
| `--evidence-surface` | `#ffffff` | `#171f24` | `=` | `=` | `#262626` |
| `--evidence-ink` | `#252a36` | `#dce4e9` | `#303532` | `#303030` | `#e1e1e1` |
| `--evidence-muted` | `#5f6678` | `#9eabb3` | `#666d68` | `#686868` | `#b3b3b3` |
| `--evidence-line` | `#d5dad3` | `#35424a` | `#dce0dc` | `#e3e3e3` | `#444444` |
| `--diff-add` | `#137333` | `#92c7a5` | `=` | `=` | `#92c7a5` |
| `--diff-add-soft` | `#d9f1e2` | `#21412e` | `=` | `=` | `#21412e` |
| `--diff-remove` | `#b3261e` | `#e09a94` | `=` | `=` | `#e09a94` |
| `--diff-remove-soft` | `#f5dede` | `#4c2221` | `=` | `=` | `#4c2221` |
| `--diff-hunk-soft` | `#f3f4f4` | `#1b272a` | `=` | `=` | `#292929` |
| `--file-change-surface` | `#ffffff` | `#191e22` | `=` | `=` | `#222222` |
| `--file-change-hover` | `#f3f4f4` | `#24292d` | `#f5f6f4` | `#f6f6f3` | `#2c2c2c` |
| `--file-change-selected` | `#eeefef` | `#303538` | `#e9ede8` | `#efefef` | `#393232` |
| `--file-change-selected-line` | `#d6d9dc` | `#4b5257` | `#cfd5ce` | `#d7d7d7` | `#695151` |
| `--file-change-add-soft` | `#ecf7f0` | `#223029` | `=` | `=` | `#223029` |
| `--file-change-remove-soft` | `#fcf0ef` | `#342626` | `=` | `=` | `#342626` |
| `--file-change-hunk` | `#f5f5f4` | `#252b2f` | `=` | `=` | `#2b2b2b` |
| `--attachment-web` | `#a65f4a` | `#c98572` | `=` | `=` | `#c98572` |
| `--attachment-code` | `#39777a` | `#70b0ae` | `=` | `=` | `#70b0ae` |
| `--attachment-notes` | `#5f6678` | `#abb5bc` | `=` | `=` | `#abb5bc` |
| `--attachment-pdf` | `#9a4b46` | `#d6857f` | `=` | `=` | `#d6857f` |
| `--attachment-word` | `#4e6ea8` | `#80abd1` | `=` | `=` | `#80abd1` |
| `--attachment-sheet` | `#3e775c` | `#82b695` | `=` | `=` | `#82b695` |
| `--attachment-slide` | `#9a6a32` | `#d0a46c` | `=` | `=` | `#d0a46c` |
| `--attachment-image` | `#74628f` | `#a89ac8` | `=` | `=` | `#a89ac8` |
| `--attachment-archive` | `#8c6146` | `#b58b68` | `=` | `=` | `#b58b68` |
| `--attachment-generic` | `#616a73` | `#abb5bc` | `=` | `=` | `#abb5bc` |

## 使命、身份与监控

| Token | day | night | horizon | classic-red | ember |
|---|---|---|---|---|---|
| `--monitoring-input` | `#393b3d` | `#d5d6d8` | `=` | `=` | `#d5d6d8` |
| `--monitoring-output` | `#657f9b` | `#8ca7c6` | `=` | `=` | `#8ca7c6` |
| `--monitoring-read` | `#698273` | `#86b098` | `=` | `=` | `#86b098` |
| `--monitoring-write` | `#997b4d` | `#c9aa75` | `=` | `=` | `#c9aa75` |
| `--mission-unread-ink` | `#0967d2` | `#79b8ff` | `=` | `=` | `#ff9292` |
| `--identity-1` | `#a65f4a` | `#c98572` | `=` | `=` | `#c98572` |
| `--identity-2` | `#39777a` | `#70b0ae` | `=` | `=` | `#70b0ae` |
| `--identity-3` | `#74628f` | `#a89ac8` | `=` | `=` | `#a89ac8` |
| `--identity-4` | `#9a6a32` | `#d0a46c` | `#96662f` | `=` | `#d0a46c` |
| `--identity-5` | `#4f729b` | `#80abd1` | `=` | `=` | `#80abd1` |
| `--identity-6` | `#8a5c75` | `#b37d9a` | `=` | `=` | `#b37d9a` |
| `--identity-7` | `#547245` | `#89a878` | `=` | `=` | `#89a878` |
| `--identity-8` | `#8c6146` | `#b58b68` | `=` | `=` | `#b58b68` |
| `--mission-label-1` | `#ae4e3e` | `#e28f7b` | `=` | `=` | `#e28f7b` |
| `--mission-label-2` | `#27777b` | `#72c5c1` | `=` | `=` | `#72c5c1` |
| `--mission-label-3` | `#71579a` | `#b7a6e0` | `=` | `=` | `#b7a6e0` |
| `--mission-label-4` | `#95610f` | `#deb26b` | `=` | `=` | `#deb26b` |
| `--mission-label-5` | `#3f6fa7` | `#81b8e8` | `=` | `=` | `#81b8e8` |
| `--mission-label-6` | `#914f78` | `#d18cac` | `=` | `=` | `#d18cac` |
| `--mission-label-7` | `#4d752f` | `#93bb77` | `=` | `=` | `#93bb77` |
| `--mission-label-8` | `#98542e` | `#d79b6c` | `=` | `=` | `#d79b6c` |
| `--identity-clamp-lines` | `3` | `=` | `=` | `=` | `=` |

## 记忆库

| Token | day | night | horizon | classic-red | ember |
|---|---|---|---|---|---|
| `--memory-rail` | `#f3f3f3` | `#151515` | `=` | `=` | `#151515` |
| `--memory-overlay` | `rgba(24, 24, 24, .42)` | `rgba(0, 0, 0, .58)` | `=` | `=` | `rgba(0, 0, 0, .58)` |
| `--memory-canvas` | `#ffffff` | `#1b1b1b` | `=` | `=` | `#1b1b1b` |
| `--memory-surface` | `#f5f5f5` | `#202020` | `=` | `=` | `#202020` |
| `--memory-raised` | `#ffffff` | `#242424` | `=` | `=` | `#242424` |
| `--memory-selected` | `#ededed` | `#303030` | `=` | `=` | `#303030` |
| `--memory-hover` | `#f3f3f3` | `#262626` | `=` | `=` | `#262626` |
| `--memory-line` | `#e2e2e2` | `#383838` | `=` | `=` | `#383838` |
| `--memory-ink` | `#222222` | `#ededed` | `=` | `=` | `#ededed` |
| `--memory-muted` | `#626262` | `#b6b6b6` | `=` | `=` | `#b6b6b6` |
| `--memory-input-line` | `#dedede` | `#444444` | `=` | `=` | `#444444` |

## 浮层和布局

| Token | day | night | horizon | classic-red | ember |
|---|---|---|---|---|---|
| `--rail-width` | `270px` | `=` | `=` | `=` | `=` |
| `--project-menu-slot` | `24px` | `=` | `=` | `=` | `=` |
| `--project-create-slot` | `26px` | `=` | `=` | `=` | `=` |
| `--scrollbar-thumb` | `#e9ecee` | `#222c33` | `#e9e9e4` | `#dedede` | `#373737` |
| `--overlay` | `rgba(28, 32, 43, 0.42)` | `rgba(0, 0, 0, 0.58)` | `=` | `=` | `rgba(0,0,0,.64)` |
| `--shadow-float` | `0 18px 56px rgba(38, 45, 58, 0.14)` | `0 22px 64px rgba(0, 0, 0, 0.42)` | `0 18px 56px rgba(29,36,26,.14)` | `0 18px 56px rgba(38,30,28,.13)` | `0 14px 40px rgba(0,0,0,.5),0 1px 0 rgba(255,255,255,.04)` |
| `--shadow-menu` | `var(--shadow-float)` | `=` | `=` | `=` | `=` |
| `--shadow-dialog` | `var(--shadow-float)` | `=` | `=` | `=` | `=` |
| `--shadow-card` | `none` | `=` | `=` | `=` | `=` |
| `--shadow-composer` | `0 1px 2px rgb(15 23 42 / 4%), 0 4px 16px rgb(15 23 42 / 5%)` | `0 1px 2px rgb(0 0 0 / 30%), 0 4px 16px rgb(0 0 0 / 22%)` | `=` | `=` | `0 1px 2px rgb(0 0 0 / 30%), 0 4px 16px rgb(0 0 0 / 22%)` |
| `--lightbox-overlay` | `rgb(12 18 24 / 72%)` | `rgb(3 7 10 / 84%)` | `=` | `=` | `rgb(3 7 10 / 84%)` |
| `--lightbox-surface` | `#10171d` | `=` | `=` | `=` | `=` |
| `--lightbox-ink` | `#f7fafb` | `=` | `=` | `=` | `=` |
| `--lightbox-line` | `rgb(255 255 255 / 18%)` | `=` | `=` | `=` | `=` |
| `--lightbox-control` | `rgb(255 255 255 / 10%)` | `=` | `=` | `=` | `=` |
| `--lightbox-shadow` | `0 28px 80px rgb(0 0 0 / 42%)` | `0 28px 80px rgb(0 0 0 / 52%)` | `=` | `=` | `0 28px 80px rgb(0 0 0 / 52%)` |
| `--scrollbar-gutter-size` | `12px` | `=` | `=` | `=` | `=` |
| `--scrollbar-thumb-inset` | `2px` | `=` | `=` | `=` | `=` |

Composer 在各档窗口共用 790px 上限，头像在两侧各占 42px。响应式规则见[阅读列与消息排版](../components/conversation-reading.md#阅读列与消息排版)。
