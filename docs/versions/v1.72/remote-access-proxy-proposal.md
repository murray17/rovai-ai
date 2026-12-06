---
document_type: implementation-proposal
version: v1.72
authority: implementation-proposal
status: accepted
revision: 5
last_updated: 2026-12-06
---

# 远程访问：内网穿透放行与重启恢复提案 R5

**建议：开启远程访问后，Web 服务不再按访问地址拦截请求，由登录令牌把关；Desktop 新增「启动时自动开启」选项，打开后每次启动自动开启远程访问。**
两项互不依赖，各开一个 PR，先做第 1 项。

R5 区分两种重启。重新打开 Rovai 时读取自启偏好。同一次运行中后台 Core 重启时，恢复断开前实际监听的地址和端口。用户已手动关闭时，远程访问保持关闭。

本机交互稿 `docs/prototypes/remote-autostart-20261206/index.html` 的场景 6 可分别模拟重开 Rovai 与后台 Core 重启。

R4 确定端口在有效输入离开输入框后独立保存，并更正了下载票据与预览 CORS 的描述。当时仅处理首次就绪，R5 补上了后台中途重启后的恢复。

R3 按交互稿把「启动时自动开启」的说明移到行内，与「端口」行一致，并修正行内错误的颜色。

R2 相对 R1 的修改（采纳爱丽丝评审）：
- 合同改为新增 Host Web v12，不再改写已冻结的 v2 与 v7；
- 明确下载票据和预览资源在放行后的规则，验收改为实际走一次 HTTPS 代理；
- 重启恢复改为显式选项「启动时自动开启」，不再隐式记住开关；开关与选项互不改写，消除 R1 的写盘顺序和状态不一致问题；
- 公网支持路径仍为 HTTPS 反向代理；
- 标明 0.5.20 是我们核对的版本，Issue 回复改为已发评论的口径。

未采纳：改回「用户登记外部 HTTPS 地址」。用户已在会话中明确否定登记和开关，理由见第 1 节。

来源：[Issue #1225](https://github.com/murray17/rovai-ai/issues/1225)。反馈者开启 Desktop 远程访问（未填写版本号，我们按 0.5.20 核对），用 frp 把端口映射到公网，浏览器打开公网地址后收到 `{"error":{"code":"origin_not_allowed"}}`。另外每次重启 Desktop 都要重新打开远程访问。

## 0. 反馈时的现状（0.5.20）

- **地址拦截。** Web 服务的入口中间件 `boundary` 先调用 `Network::allows`：请求的 `Host` 必须等于本机某个网卡地址或可选的 `publicOrigin`，带 `Origin` 时还必须和同一地址完全一致，否则返回 403 `origin_not_allowed`。[入口中间件](../../../crates/rovai-web/src/lib.rs) · [地址比对](../../../crates/rovai-web/src/network.rs) · [Web 访问契约](../../contracts/host-web-v2.md#product-and-network-trust-model)
- **Desktop 无处登记外部地址。** Main 进程的 `rovai:host-web` 已接受 `publicOrigin`，但设置页开启时固定传 `{ listen: "0.0.0.0:<port>", allowInsecureLan: true }`。frp、Nginx、Caddy 等转发进来的公网地址一律被拒。[设置页](../../../apps/desktop/src/renderer/src/HostWebSettings.tsx) · [Main 校验](../../../apps/desktop/src/main/index.ts)
- **独立 Server** 可以用 `--public-origin` 登记一个代理地址，但只能登记一个，且协议、域名、端口都要与浏览器地址栏完全一致。Nginx 默认把转发请求的 `Host` 改成上游地址，即使登记了也会因 `Origin` 不一致被拒。[Server 预览文档](../../development/server-preview.md)
- **真正的门槛是登录。** `/api/v1` 下所有业务接口都经过 `authenticate`，要求 `Authorization: Bearer`，浏览器不会自动附带。管理员令牌为 32 字节随机数；登录每 60 秒最多 12 次尝试；扫码票据短时、一次性，只能由本机显式生成；下载链接用短时令牌。免登录路由只有登录、票据兑换、带令牌的下载与预览资源、首页、预览壳和静态资源。[认证与限流](../../../crates/rovai-web/src/auth.rs)
- **开关不持久。** 远程访问状态只存在于 Core 进程内，端口草稿只存在于设置页的 React 状态里。Desktop 重启后监听关闭，端口回到默认值 `8766`。

## 1. 地址拦截的价值

`Host`/`Origin` 比对主要防 DNS 重绑定：用户在同一台电脑或同一局域网里打开恶意网页，网页把自己的域名临时解析到 Rovai 地址，浏览器就会把它当同源站点，网页脚本可以直接向 Rovai 发请求并读到响应。

在当前的 Bearer 认证下，这类网页拿不到用户浏览器里保存的登录状态（IndexedDB 按来源隔离），能做的只有：读取首页和静态资源，以及尝试登录。令牌无法猜中，所以地址比对只是额外一层保险。代价却落在所有走代理的正常用户身上：frp 直接失败，Nginx 默认配置失败，登记地址需要用户自己弄清楚准确的来源格式。

用开关或登记地址把选择交给用户也不合适：用户已经决定从外网访问，多数人也无法判断「DNS 重绑定」值不值得防。

## 2. 第 1 项：开启远程访问后不再按地址拦截

### 2.1 规则

1. 入口中间件移除本机接口和外部域名比对。浏览器明确报告跨来源的业务 API 请求，或业务请求携带不透明来源 `Origin: null` 时返回 403。同源代理请求可使用外部域名，代理也可改写上游 Host。
2. 其余边界不变：URL 查询参数仍返回 `query_not_allowed`，业务接口仍要求 Bearer，登录限流、请求容量、上传与下载限制、预览沙箱和响应安全头保持原样。
3. 普通业务接口仍不加任何 CORS 响应头，其他站点无法读取它们的响应，浏览器同源策略继续有效。预览资源沿用现有的 `Access-Control-Allow-Origin: *`，不改变。
4. 地址发现只用于展示：设置页的本机地址列表、推荐标记和二维码不变；198.18.0.0/15 过滤不变。
5. 下载票据路由 `GET /api/v1/downloads/{token}` 不再执行 Host/Origin 规则，256-bit 短时票据仍是唯一授权；有效期内允许重试、`HEAD` 不消耗票据、过期与 Session 撤销、无查询参数等现有规则都不变。预览资源 `/preview-assets/{token}/…` 的令牌绑定、沙箱 CSP 与 `null` 来源处理不变，只是不再额外比对地址。
6. 独立 Server 保留 `--public-origin`（含旧参数 `--web-public-origin`），含义改为「在地址列表和二维码中额外显示该地址」。已有启动脚本和更新重启参数无需修改。
7. Desktop 不新增任何设置项。

### 2.2 代码

| 位置 | 修改 |
| --- | --- |
| `crates/rovai-web/src/lib.rs` `boundary` | 移除 `allows` 地址比对。业务 API 使用浏览器提供的 Fetch Metadata 识别跨来源请求。预览资源保留对沙箱来源的支持。 |
| `crates/rovai-web/src/network.rs` | 删除 `allows`。`Network::new` 仍校验 `publicOrigin` 格式，作为展示地址。 |
| `crates/rovai-host/src/server.rs` | 行为不变；帮助文本改为「额外显示的访问地址」。 |
| Desktop `HostWebSettings.tsx`、Main `rovai:host-web` | 不改。Main 继续接受可选的 `publicOrigin`，供以后展示用。 |

### 2.3 测试

- `network.rs` 现有用例中关于「陌生地址被拒」的断言删除，保留地址发现、过滤与推荐的断言。
- `rovai-web` 新增一个路由级用例：`Host: frp.example.com:7000`、`Origin: http://frp.example.com:7000` 访问首页返回 200；同样的地址访问 `/api/v1/capabilities` 未带 Bearer 返回 401，带有效 Bearer 返回 200；Nginx 改写后的 `Host: 127.0.0.1:8766` 与 `Origin: https://rovai.example.com` 组合同样能登录。
- 查询参数用例保持 400 `query_not_allowed`。
- 下载票据与预览资源在陌生 `Host` 下照常可用，过期或伪造的票据仍被拒绝。
- **实机验收**：Desktop 开启远程访问，经一个 HTTPS 反向代理（Caddy 或 frp HTTPS 均可，另测一次改写 `Host` 的 Nginx 默认配置）用令牌登录，打开原有会话，下载一个附件，打开一次 HTML 预览。未登录访问业务接口返回 401。

### 2.4 文档

- v1.72 `decisions.md` 新增一条决定：地址比对退出入口边界，理由见第 1 节，剩余风险见第 4 节。
- 新增 Host Web v12，继承 [v11](../../contracts/host-web-v11.md)，只替换两处：[v2 的来源准入段落](../../contracts/host-web-v2.md#product-and-network-trust-model)（监听器不按 `Host`/`Origin` 准入，`publicOrigin` 仅为展示地址，仍无带凭据的 CORS，仍拒绝查询参数，并删除 `origin_not_allowed`）与 [v7 下载路由的 Host/Origin 规则](../../contracts/host-web-v7.md#下载专用授权)。同步合同索引的当前入口、架构文档与验收记录。
- [Server 预览文档](../../development/server-preview.md)中 `--public-origin` 的说明同步改为展示用途。
- 官网远程访问指南：删除「Desktop 没有外部域名或 Origin 设置」的限制说明，补一段 frp 和反向代理用法。公网的支持路径仍是 HTTPS 反向代理，与 [Server 访问指南](../../guides/server-access.md#访问方式)一致；Rovai 不在技术上阻止 `http://`，文档说明此时令牌明文传输、不属于支持路径。

## 3. 第 2 项：Rovai 启动时自动开启远程访问

「远程访问」控制当前连接，「启动时自动开启」控制下次打开 Rovai。桌面进程在本次运行中记住所用的监听地址，以便后台恢复后接回同一条连接。

### 3.1 规则

1. **新增选项「启动时自动开启」。** 沿用本页「端口」行的样式（标题、下方说明文字、右侧开关），放在「端口」行之后、页脚提示之前。说明文字：「每次打开 Rovai 时自动开启远程访问。」新安装和从旧版本升级默认关闭。它与「远程访问」开关互不改写，打开它不影响当前是否在运行。
2. **端口是保存的偏好。** 设置页初始显示上次保存的端口，默认 `8766`。离开输入框时校验完整输入，范围为 1–65535。输入无效时在「端口」行提示范围，保留上次保存的值。保存失败时在同一行标明下次打开 Rovai 自动开启时会使用哪个端口。本次手动开启可以使用输入框里的有效值。
3. **重新打开 Rovai。** Core 首次就绪时，Main 按「启动时自动开启」和最后成功保存的端口执行一次，启动阶段重试后才就绪也算首次。桌面进程退出时，本次运行的监听记录随之结束。
4. **只有后台 Core 重启。** 手动或自动开启成功后，Main 在内存中记下实际监听的地址和端口。后续 Core 就绪时，有记录就按原地址恢复一次，原来关闭就保持关闭。这也适用于自启选项关闭、当次手动开启的连接。修改下次启动端口只更新偏好。用户点关闭时立即清除恢复记录，即使此时 Core 恰好退出，也尊重这次关闭。关闭操作返回失败时页面按实际监听状态显示。
   例如，当前连接用 `8888`，用户已将下次启动端口保存为 `8891`。后台恢复用 `8888`，原有 frp 转发仍可连接。整次重开 Rovai 且启用自启时用 `8891`。
5. **恢复进度与失败。** 自动开启或恢复期间，「远程访问」开关显示忙碌。原端口占用等明确失败时，服务保持关闭，设置行显示本次失败的原因。后台恢复失败的提示带原监听端口。用户可用设置页当前有效端口手动开启，成功后清除提示。每次 Core 就绪最多尝试一次，旧 Core 的迟到结果不得覆盖新的开关状态。
6. **选项保存失败。** 沿用通用设置的规则：开关保留上次保存的值，并在该行显示错误。
7. 页脚提示由「HTTP 明文连接，请仅在可信网络开启。」改为「HTTP 明文连接，请仅在可信网络开启；公网访问请使用 HTTPS 代理。」
8. 令牌、登录会话不受影响，沿用 Core 数据目录下已有的 `web-auth.json`，不写入偏好文件。
9. 不涉及系统开机启动。[Host 生命周期合同](../../contracts/host-lifecycle-v2.md)规定默认不建立后台服务或开机启动，Desktop 也已清理旧的 macOS 登录项。需要开机即可远程访问的用户，可自行把 Rovai 加入系统登录项，再配合本选项。

### 3.2 代码

| 位置 | 修改 |
| --- | --- |
| `apps/desktop/src/shared/general-preferences-model.ts`、`packages/contracts` | `GeneralPreferencesStorage` 新增 `remoteAccess: { autoStart: boolean, port: number }`，默认 `{ autoStart: false, port: 8766 }`；`schemaVersion` 由 8 升到 9，旧文件按默认值补齐。 |
| `apps/desktop/src/main/general-preferences.ts` | 新增 `setRemoteAccessAutoStart` 与 `setRemoteAccessPort`，沿用现有的串行写入和私有 JSON 写法。 |
| `apps/desktop/src/main/index.ts` | Main 从监督器区分首次就绪和同次运行中的新 Core。首次使用偏好，后续使用本次成功开启时 Core 返回的 `listen`。收到关闭操作即撤销恢复。设置页读取当前 Core 的结果与失败原因。 |
| `apps/desktop/src/renderer/src/remote-connection.css` | 生产的 `.remote-copy p` 会把行内 `.remote-error` 压成次要文字色，补 `.remote-copy p.remote-error { color: var(--danger) }`。 |
| `apps/desktop/src/renderer/src/HostWebSettings.tsx` | 展示启动选项与已保存端口，在同一「远程访问」行呈现启动或后台恢复的进度与失败原因。连接地址取自当前运行中的服务。 |
| `docs/ui/host-remote-connection.md` | 交互规则见 [Desktop 重启与远程访问恢复](../../ui/host-remote-connection.md#desktop-重启与远程访问恢复)。 |

### 3.3 测试

- 偏好模型：v8 文件升级为 v9 后 `remoteAccess` 为默认值；非法端口按默认值处理。
- 首次打开选项并重启使用 `8766`。改成 `8888` 后直接打开选项，重启使用 `8888`。模拟端口保存失败时，核对行内提示、本次手动开启使用的端口，以及重启后使用的上次保存值。逐字输入 `65536` 再离开输入框，重启仍使用上次保存值。
- Desktop 首次就绪（含启动阶段重试）的自启只执行一次。覆盖自启关闭时手动开、手动关闭后 Core 重启，以及关闭请求与 Core 退出相遇。重复就绪通知和旧代回包都不得额外启动监听。
- 同次运行原来监听 `8888`、保存端口为 `8891` 时，Core 恢复仍提供 `8888`。整次重开 Desktop 时，自启打开则用 `8891`，关闭则保持关闭。原端口被占时显示恢复失败，用户手动开启成功后提示消失。
- 设置页：打开、关闭、保存失败保留原值；自动开启失败时显示原因，打开远程访问成功后提示消失。
- 按 [独立 UI 验收](../../development/ui-acceptance.md#独立-ui-验收) 截取设置页日夜两套：远程访问开启且自动开启、自动开启但当前未运行、自动开启失败三种状态，与交互稿对照。

2026-12-06 已在独立 Chrome 中验证 R5 交互稿的日间与夜间两套场景。后台恢复后连接地址使用原端口 `8888`，输入框保持 `8891`。开启自启后重开 Rovai 则使用 `8891`。关闭与后台退出相遇、原端口占用后手动重试、恢复期间重开 Rovai 也已通过。

2026-12-06 实机验收使用独立的 Electron、Rust Host 和 Server 数据目录。Desktop 经 Caddy 与使用默认上游 Host 的 Nginx 均可登录、读取同一工作区、下载文件和预览 HTML 资源。独立 Server 在相同两种 HTTPS 代理下完成同样操作。Desktop 的后台 Core 重启后原端口和登录会话可继续使用。显式关闭后第二次 Core 重启保持关闭，整次重开 Desktop 则按自启偏好和已保存端口执行。独立 Server 按原 `--listen` 参数重启后仍接受原会话。

## 4. 风险与边界

- **DNS 重绑定网页可以访问首页、静态资源和登录接口。** 它拿不到令牌，也读不到已有会话。接受这一点是本提案的核心取舍。
- **登录限流是全局的。** 每 60 秒 12 次的限制不区分来源，能访问端口的人都能把它耗尽，让真实用户暂时无法用令牌登录；已登录的会话不受影响。这在开放到公网后本来就存在，与地址拦截无关，本提案不处理，可另开 Issue 讨论按来源限流。
- **明文 HTTP。** 只用 `http://` 暴露到公网时，令牌和会话凭据会被链路上的第三方看到。公开支持与验收只覆盖 HTTPS 反向代理；界面不拦截 `http://`，由用户自行决定。
- **以后的变更。** 如果将来新增免登录可读的接口，或改用 Cookie 认证，必须重新评估是否需要地址或来源校验。这一条写进契约。

## 5. Issue 回复

已于 2026-12-06 以「奥黛丽」署名回复，确认两项反馈，说明方案正在评审、实现与发布时间待定，并给出 Tailscale 临时方案：[#1225 评论](https://github.com/murray17/rovai-ai/issues/1225#issuecomment-7454868783)。实施合入后在同一 Issue 同步。

## 6. 确认结果

用户于 2026-12-06 确认 R2：
1. 第 1 项取消地址拦截，Desktop 与独立 Server 一并放开。独立 Server 已有部署在升级后接受的地址变多，门槛仍是登录令牌，写进版本发布说明。
2. 第 2 项采用显式选项「启动时自动开启」，不隐式记住开关。系统开机启动 Rovai 不在本提案范围。

用户于 2026-12-06 确认 R5 的后台恢复规则。重新打开 Rovai 尊重已保存的偏好，同次运行中 Core 重启尊重用户当次的开关和实际监听地址。[版本决定](decisions.md#v1-72-d109)
