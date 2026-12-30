---
document_type: contract
contract: runtime-images
version: v6
status: accepted
source_version: v1.72
last_updated: 2026-12-30
---

# Runtime Images v6

继承 [v5](runtime-images-v5.md)，仅替换 [v3 的缓存刷新失败规则](runtime-images-v3.md)。公屏准入、读取授权、缓存范围、淘汰和释放规则沿用前版。

v5 中显式 `rovai send --file` 经 Managed Attachment 发布的描述仅适用于历史记录。
新附件按 [Camp Attachment v15](camp-attachment-v15.md) 继承的[原路径规则](camp-attachment-v10.md#新-agent-发布)登记，仍不受 Runtime 图片自动展示条件限制。

## 刷新已显示的图片

- 先显示同一 Thread、同一图片的缓存。新内容成功解码后替换旧图并清除提示。
- 请求异常、正常返回 `null` 或新内容解码失败时，保留已显示的图片及其缓存，提示用户正在查看旧图。仍可打开大图、复制和保存已加载的内容。
- 没有可显示的图片时，读取或解码失败显示「图片已不可用」，禁用查看、复制和保存。

交互与附件差异见[消息图片](../ui/components/conversation-messages.md#runtime-图片与消息图片)。
