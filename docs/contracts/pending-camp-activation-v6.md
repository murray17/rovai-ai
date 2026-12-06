---
document_type: protocol-contract
contract: pending-camp-activation-v6
authority: camp-first-input-atomic-member-invitations
status: accepted
version: 6
source_version: v1.72
last_updated: 2026-12-06
---

# Pending Camp Activation v6

继承 [v5](pending-camp-activation-v5.md) 的首发事务、名单配置、presence 与清理规则。普通会话入口先保存当前输入，再按客户端、目录项目或快速对话查找有内容的 Pending Thread，命中时使用原 Thread ID，落空时才创建空草稿。AI 创建队员仍在快速对话新建一份带引导语的草稿。

草稿随 Thread ID 保存在本机。可信客户端的 presence 保护草稿免于启动清理，并允许按 ID 读取。分组、计数、项目汇总和导航搜索只列出已激活的会话。首发成功后，该会话进入导航。清空输入后离开，沿用受保护的空草稿丢弃流程。

一个范围可能保留旧草稿、移动过项目的草稿或改写过的 AI 预填。本客户端按最近编辑顺序取回。选中、切换名单与查找失败见 [Composer Draft v25](camp-composer-draft-v25.md)。
