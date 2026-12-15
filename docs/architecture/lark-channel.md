---
document_type: architecture
architecture: lark-channel
authority: lark-channel-component-and-authority-boundaries
status: accepted
last_updated: 2026-12-14
---

# Lark 渠道架构

Lark 是与飞书、钉钉并列的独立 provider。它与飞书使用同一开放平台协议族和同一 SDK，因此复用飞书的 Host 实现与
Core 领域逻辑，但拥有自己的 provider 身份、表、请求名、可信域、登录配置和 SDK 域。字段与请求面见
[Lark Channel v2](../contracts/lark-channel-v2.md)，被继承的行为见 [Feishu Channel v18](../contracts/feishu-channel-v18.md)
与[飞书渠道架构](feishu-channel.md)，取舍理由见 [V1.72-D01](../versions/v1.72/decisions.md#v1-72-d01)。

## 组件与权威

Pi 原生问答复用飞书 Card JSON 2.0 展示与回调实现，使用独立 Lark Host 请求名、App 与 Owner identity；
不接受飞书 Host 跨 Provider 提交。请求权威仍是当前 PiRuntime，接口和 Outbox 归属见
[Native Interactions v1](../contracts/native-interactions-v1.md#渠道投影与答复)。

```text
Renderer 渠道设置（飞书 / Lark / 钉钉 三个 Provider 页签）
  └─ typed Preload API
       └─ Electron Main / ChannelSettingsCoordinator
          ├─ 飞书渠道服务实例 ← FeishuProviderProfile
          ├─ Lark 渠道服务实例 ← LarkProviderProfile
          │    ├─ 登录配置：accounts.larksuite.com / open.larksuite.com
          │    ├─ 可信域：larksuite.com 集合
          │    ├─ SDK：Domain.Lark
          │    ├─ Core 方法：channels.lark.*
          │    └─ 失败码与文案：lark_* / “Lark”
          └─ 钉钉渠道服务（既有）
                              │
                              ▼
                         Rust Core
          ├─ ChannelProviderSpec：provider、Host 组件、表名集合、请求前缀
          ├─ 参数化的账号 / Owner / Bot / 发布意图领域逻辑
          ├─ feishu_* 表族 与 lark_* 表族（结构等价，行级隔离）
          └─ provider-neutral：会话、绑定、roster、入站聚合、Delivery、执行台、凭据、Developer Session
```

飞书与 Lark 在 Main 中是同一个渠道服务类的两个实例，差异全部来自注入的 Provider Profile；在 Core 中是同一套
领域函数，差异全部来自 `ChannelProviderSpec`。两者都不以运行期字符串判断品牌。

Core 只从请求名决定 actor：`channels.lark.*` 以 `lark-channel-host` 执行，`channels.feishu.*` 与既有飞书
共享形式以 `feishu-channel-host` 执行；两家的 `account.disconnect` 例外，与钉钉一致以本地 Owner 执行，由请求名
选定服务的 Spec。领域函数再以 actor 选择 Spec，因此一个 Host 无法借请求 payload 写入另一个 provider 的表。

## 隔离

- **账号**：每个表族各有一条 connected 唯一索引。飞书与 Lark 可以同时连接，各自切换、断开和过期互不影响。
- **Bot**：每个表族以 `agent_id` 为主键。同一队员可同时拥有飞书 Bot 与 Lark Bot，二者是不同远端 App。
- **会话**：`channel_conversation` 以 provider 为唯一键的一部分，两家同名 chat 或 tenant 不会相撞。
- **可信域**：两组主机与 Cookie 根域不相交，任一跳越界即拒绝。
- **SDK 域**：每个 SDK 构造点显式传入 Profile 的域，缺省视为缺陷。

## 共享而不复制

凭据与 Developer Session 继续存放在 provider 分区的中立表中，Main 启动时仍以一次批量查询加载所有 Provider 的
已发布凭据再分发给各实例。Host 维护调度、执行台服务、Outbox 租约与重试、FIFO、项目卡和 Quick Chat 目录全部共用，
只以 provider 区分事实。

入站图片与文件也复用共享资源下载器和 Core 持久等待队列。Lark Host 只提交自身 Bot 可处理的 App ID，并使用
`Domain.Lark` 的消息资源接口下载；完成请求的 `channels.lark.` 方法名由 Profile 生成，Core 从请求名赋予
`lark-channel-host`，再以 Request 的 provider 和 App 校验。文件导入 Thread 的 `lark/` 子目录并作为 Source Ref
进入原有消息准入与 Agent 输入投影；失败时整条消息停止准入并向用户发送注意力提示。

## 群成员申请

Lark 与飞书共用群授权状态机，独立核验 Host、应用和租户。申请卡在本群或原话题发送，Owner 按人允许、拒绝。授权按群生效，批准前不创建队员消息。见 [Lark Channel v2](../contracts/lark-channel-v2.md)。

## 群名单按需读取

Lark 使用独立租户与应用凭据。普通群仅在有效 @ 入站和确认绑定时查父群。入站先提交 Core，每轮按已发布 Bot 分别查询 `isInChat`。只写成功项，失败项保留上次状态，实际收件 Bot 直接记为在群。整轮失败最多退避重试一次，然后按本地名单继续。绑定群的进出通知即时更新对应的线程成员。

桌面输入、转派、排队开工和重试直接使用本地成员。话题父群保留既有代次要求。名单允许短时过期，下一条 @ 或进出通知会校正。若离线漏收退群，此前的转派可能在本地执行一次，群回复按普通发送失败处理。[Channel Host Maintenance v7](../contracts/channel-host-maintenance-v7.md)

## 模型上下文

新公共 Session Bootstrap 为 active 飞书、Lark、钉钉绑定追加同一条文件交付提示；收件人需要文件本身时
使用 `rovai send --file`，普通引用优先 Markdown。该条件由 Core 读取 Thread 的有效绑定决定，
不依赖当前客户端；Single Chat、closed、无绑定和未知 provider 不追加。
三家渠道共用同一句通用提示。验证新公共 Bootstrap 时按 [Lark Channel v1 §7](../contracts/lark-channel-v1.md#7-模型上下文)检查；[§10](../contracts/lark-channel-v1.md#10-验证)列出的飞书专属提示不适用于 Lark。R3 生效前的 Lark Binding 仍读取其冻结 Charter，不补写新后缀或强制切换 Session。适用版本见[已确认的 R3](../versions/v1.72/model-context-change-send-file-guidance.md)，实际选择与回放见 [Core Context](../../crates/rovai-core/src/context.rs)。

## 验证 Gate

Provider 身份、存储、隔离和请求面由自动化测试验收。登录协议、控制台发布和客户端交互依赖 Lark 站点的真实行为，
在真实租户验收前保持未验证，Renderer 显示未验收提示，产品不宣称支持 Lark。

## References

- [Lark Channel v2](../contracts/lark-channel-v2.md)
- [Feishu Channel v18](../contracts/feishu-channel-v18.md)
- [飞书渠道架构](feishu-channel.md)
- [Channel Storage v4](../contracts/channel-storage-v4.md)
- [Channel Message Bridge v2](../contracts/channel-message-bridge-v2.md)
- [渠道设置](../ui/components/channel-settings.md)
- [V1.72-D01](../versions/v1.72/decisions.md#v1-72-d01)
