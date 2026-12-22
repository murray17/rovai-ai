---
document_type: protocol-contract
contract: message-reedit-v4
status: accepted
version: 4
source_version: v1.72
last_updated: 2026-12-20
---

# Message Reedit v4

继承 [v3](message-reedit-v3.md)。

撤回副本保留成员提及的 `mentionOnly`。回填保留当前回复关系，显示前按 [Composer Draft v29](camp-composer-draft-v29.md) 恢复被回复队员接收。再次发送使用可见草稿。

原地编辑也保留标记。显式名单为空时禁用保存。Core 按 [Camp Message Send v36](camp-message-send-v36.md) 校验并重算接收者。只改标记也会按现行编辑规则撤销旧投递、中止正在消费该输入的运行，并按新名单重新排队。旧冻结输入不变。编辑不重算已存在的下一份草稿。
