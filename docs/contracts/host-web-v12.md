---
document_type: protocol-contract
contract: host-web-v12
status: accepted
version: 12
source_version: v1.72
last_updated: 2026-12-06
---

# Host Web v12

继承 [Host Web v11](host-web-v11.md)，浏览器协议版本继续为 7。以下访问规则适用于 Desktop 托管的 Web 与独立 Server。

## 反向代理与登录

浏览器通过代理的 HTTPS 域名访问页面、登录、订阅事件和使用文件。代理可保留外部 Host，也可将 Host 改为上游监听地址。Host 的地址列表用于发现与展示，`--public-origin` 可额外展示一个地址。身份由登录令牌和按请求提供的 Bearer 会话验证。浏览器明确报告跨站或不同源的同站业务 API 请求时返回 403，业务 API 不发出跨源读取许可。[Fetch Metadata](https://www.w3.org/TR/fetch-metadata/#sec-fetch-site-header)

此规则替换 [v2 的请求地址准入](host-web-v2.md#product-and-network-trust-model) 和 [v7 下载路由](host-web-v7.md#下载专用授权)中的地址比对。下载与预览继续验证各自的短时能力、会话及资源范围。预览资源保留沙箱与现有 CORS 规则。普通请求继续拒绝查询参数，登录限制与会话撤销规则继承 v11。

事件流返回 `X-Accel-Buffering: no`，使默认 Nginx 反向代理可以随时转发首次同步和后续更新。
