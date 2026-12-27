---
document_type: implementation-plan
version: v1.72
authority: version-implementation-and-acceptance
status: in_progress
last_updated: 2026-12-27
---

# v1.72 实施与验收

Lark S1–S5 已完成自动化验收。S6 由真实租户和客户端逐项验证，剩余项及维护者口述证据见[租户验收矩阵](lark-tenant-qualification.md#gate-汇总)。

## 群成员申请

飞书与 Lark 暂时只允许 Owner 发起新消息。按群授权、卡片回调、移除和历史身份已在工作树通过[本地验证](channel-group-guests-implementation.md#本地实施与验证)。[PR 说明](channel-group-guests-implementation.md#pr-说明)记录了主线已绑定会话删除失败的复现及回复提醒的行为变化。飞书和 Lark [真实群验证](channel-group-guests-implementation.md#真机验证清单)及正式模型评测待验收。[模型身份 R2](model-context-change-channel-group-guests.md)记录输入兼容与验证要求。

## 实施切片

| 范围 | 对应证据 |
| --- | --- |
| 侧栏旧标记与使命板入口 | [迁移回滚、提醒保留与入口计数](attention-marks-noise-proposal.md#验证) |
| 侧栏分组标题 | [展开、折叠、置顶与分页的桌面和手机抽屉验收](expanded-group-status-proposal.md#验证) |
| 使命卡项目名与标签 | [两行折叠、标签筛选与队长徽标回归](mission-card-tags-proposal.md#6-实施结果2026-12-20) · [桌面与手机验收](acceptance-threads.md#使命卡标签2026-12-20) |
| 跨会话发送与自动加入 | [R12 实现和 R8 重判](model-context-change-cross-thread.md#r7-六轮离线回放2026-12-12) · [主线合并复验](acceptance-threads.md#跨会话发送与来源跳转2026-12-13)。Codex 与 Claude Code 专项通过，Antigravity 受配额限制 |
| 原生后台完成规则 | [22 个 Adapter 的字节对照与 Qwen、Copilot 首轮投递](model-context-change-background-rule-all-adapters.md#实施与验收) |
| Desktop 远程访问与重启恢复 | [R5 行为与实机验收](remote-access-proxy-proposal.md#33-测试) · [原生设置页回归](../../../scripts/lib/desktop-remote-access-live.test.mjs) |
| 首条消息、草稿与定时任务刷新 | [行为验收与隔离测量](acceptance-threads.md#首条消息与草稿2026-12-02) |
| 队员提及单独发送 | [实施与主线复验](mention-only-send-proposal.md#8-主线复验2026-12-08) |
| Desktop 文件卡片保存后定位 | [实施验证](attachment-saved-reveal-proposal.md#7-实施验证) |
| S1–S3 · Core 参数化、Lark 表与请求、Main 第二实例 | [原计划和负责人](acceptance-lark.md#实施切片)、[执行记录](acceptance-lark.md#增量验收记录) |
| S4–S5 · Desktop/Web 渠道入口、三渠道隔离及负向路径 | [自动化矩阵](acceptance-lark.md#验收矩阵)、[桌面与 Web 验收](acceptance-lark.md#2026-09-24s4-contractsrenderer-与-web) |
| S6 · 扫码、Bot、客户端协作、隔离与恢复 | [Q1–Q4 逐项证据](lark-tenant-qualification.md#q1-开发者账号扫码连接) |

## 验收矩阵

各记录保留当次构建、命令、测试环境和未覆盖项。`docs:check:ci` 和 `docs:check:decisions` 已退役。复跑时[查找当前命令](../../README.md#查找当前命令)。协议和平台的生效版本见[合同索引](../../contracts/README.md)。

| 验收记录 | 内容 |
| --- | --- |
| [Lark 渠道](acceptance-lark.md) · [钉钉出站附件](acceptance-lark.md#钉钉出站增量) | Lark 独立 Provider、表族、主机隔离、附件与渠道网页执行台。钉钉出站图片、文件和重试已有定向验证，真实租户上传与客户端呈现仍待验收 |
| [会话、消息与投递](acceptance-threads.md) | 成员与草稿、归档与分叉、公共历史、搜索、继续和撤回、Mission 与 Team |
| [界面、导航与平台](acceptance-shell.md) | 侧栏、操作反馈、Web 连接、快捷键、托盘、主题与[下载更新后继续检查新版本](acceptance-shell.md#下载更新后继续检查新版本) |
| [文件、附件与预览](acceptance-files.md) | 原路径、上传下载、粘贴、目录、预览与编辑 |
| [Runtime 发现、模型与队员配置](acceptance-catalog.md) | 安装探测、模型参数与配置、Member CLI、队员头像与环境 |
| [Runtime 接入与原生会话](acceptance-adapters.md) | 各适配器接入、权限、Host 清理、原生恢复、客户端与目标机实测 |
| [执行、插话与状态呈现](acceptance-execution.md) | Run 查询、排队与 Steer 回执、执行行与卡片、停止和后继执行 |
| [存储、上下文与运行指标](acceptance-storage.md) | 迁移、启动恢复、模型输入与记忆、用量与评测 |

## 定向验收证据

- <a id="2026-10-07-移除自定义-api-配置"></a>[2026-10-07 移除自定义 API 配置](acceptance-catalog.md#2026-10-07-移除自定义-api-配置)
- <a id="2026-10-10-kimi-官方-provider-配置"></a>[2026-10-10 Kimi 官方 Provider 配置](acceptance-catalog.md#2026-10-10-kimi-官方-provider-配置)
- <a id="dsh-native-web-models"></a>[DSH 原生 ACP 与 Web 模型配置兼容](acceptance-catalog.md#dsh-native-web-models)
- <a id="member-cli-最小增量"></a>[Member CLI 最小增量](acceptance-catalog.md#member-cli-最小增量)
- <a id="opencode-steer-局部接入2026-11-10"></a>[OpenCode Steer 局部接入（2026-11-10）](acceptance-execution.md#opencode-steer-局部接入2026-11-10)
- <a id="send-正文文件输入"></a>[Send 正文文件输入](acceptance-files.md#send-正文文件输入)
- <a id="一对一会话和内部构建清理"></a>[一对一会话和内部构建清理](acceptance-threads.md#一对一会话和内部构建清理)
- <a id="内部实现减重2026-10-12"></a>[内部实现减重（2026-10-12）](acceptance-storage.md#内部实现减重2026-10-12)
- <a id="安装版本按需刷新与-host-生命周期解耦2026-11-11"></a>[安装版本按需刷新与 Host 生命周期解耦（2026-11-11）](acceptance-catalog.md#安装版本按需刷新与-host-生命周期解耦2026-11-11)
- <a id="模型目录兼容与原生执行2026-10-29"></a>[模型目录兼容与原生执行（2026-10-29）](acceptance-catalog.md#模型目录兼容与原生执行2026-10-29)
- <a id="用户-steer2026-10-14"></a>[用户 Steer（2026-10-14）](acceptance-execution.md#用户-steer2026-10-14)
- <a id="队员头像简化2026-10-14"></a>[队员头像简化（2026-10-14）](acceptance-catalog.md#队员头像简化2026-10-14)
- <a id="队员环境按进程启动读取2026-10-12"></a>[队员环境按进程启动读取（2026-10-12）](acceptance-catalog.md#队员环境按进程启动读取2026-10-12)

本版早期并行交付的逐次构建、评审与发布说明候选保存在[该提交的版本记录](https://github.com/murray17/rovai-ai/blob/4f5597d089ddcdca52056f7e15757a059bb18944/docs/versions/v1.72/README.md)。
