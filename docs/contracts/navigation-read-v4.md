---
document_type: contract
contract: navigation-read
status: accepted
version: v4
last_updated: 2026-12-08
---

# Navigation Read v4

继承 [v3](navigation-read-v3.md) 的会话可见性和读取规则。本版替换 [v2 客户端目录偏好](navigation-read-v2.md#client-directory-preferences) 的目录清单、别名、普通排序和移除规则。客户端继续保存置顶、置顶顺序、展开状态和已读状态。

## Host 项目清单

`preferences.projects.get({})` 返回 `{revision, projects: [{projectPath, name}], removedProjectPaths}`。项目路径是规范绝对路径，`projects` 按 Host 顺序排列，`name: null` 使用目录名。Desktop IPC 和已登录 Host Web 共用该接口。

| 请求 | 行为 |
| --- | --- |
| `preferences.projects.restore({projectPath})` | 用户重新选择已验证的目录时登记或恢复目录，追加至清单末尾 |
| `preferences.projects.remove({projectPath})` | 持久化移除，与项目 Skill 访问状态一起提交 |
| `preferences.projects.rename({projectPath, name})` | 合并空白并校验非空及 80 个 Unicode scalar 上限，`null` 恢复目录名 |
| `preferences.projects.move({projectPath, beforeProjectPath})` | 在当前清单中移到目标之前，`null` 追加至末尾 |

Host 串行处理写入并返回同一事务中的新快照。Core 确认 revision 已提交后向在线客户端发出清单失效通知。Web 重新连接时重新读取。会话导航快照继续使用 schema 4。

普通会话首发激活或 Active 会话首次发送时，在业务事务中登记目录。只有目录绑定参与。目录的移除记录阻止自动登记。删除会话后保留项目。其他客户端收到移除后隐藏侧栏项目、清理相关本地置顶，当前会话和草稿继续可用。发起移除的客户端按现有离开流程处理。

## 升级

Migration 243 新增清单表。Host 首次启动以 Desktop 的旧目录清单、名称、排序和移除记录初始化，再补入有已发送会话的目录。已移除的目录优先保留其移除记录。浏览器旧目录、名称和顺序在升级时退出。浏览器之前登记的空目录和名称可在新版重新设置。

各端将导航展示偏好写为 schema 9，读取旧 schema 时保留合法置顶、置顶顺序和已读状态。Desktop 在 Host 启动时传入旧导航文件的绝对路径，导入完成标记与清单原子保存。
