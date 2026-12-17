---
document_type: protocol-contract
contract: camp-composer-draft-v28
status: accepted
version: 28
source_version: v1.72
last_updated: 2026-12-17
---

# Camp Composer Draft v28

继承 [v27](camp-composer-draft-v27.md)，替换 [v26 的长粘贴条款](camp-composer-draft-v26.md#长粘贴)中 Web 通过 `host.upload.pastedTextRoot` 准备目录的约定。Desktop Main 的准备方法保持不变。

Web 长粘贴与普通上传共用 [Host Web v13](host-web-v13.md#上传准备) 的 `host.upload.prepare`。Core 返回完整目标路径。长粘贴仍写入 `<Thread 文件目录>/<uuid>.txt`，保留 25 MiB 上限、编辑端登记、未发送时的移除资格和单向发送保护。未知结果仍按原命令核对回执。

普通 Web 上传使用 [Thread 文件目录](camp-attachment-v15.md#thread-文件目录)内独立的 UUID 子目录。移除附件只释放草稿引用，不删除普通文件。已保存的 Source Ref 与上传回执继续按原路径恢复，升级不改写草稿。
