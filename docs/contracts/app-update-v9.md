---
document_type: interface-contract
contract: app-update
version: 9
status: accepted
authority: desktop-app-update-recheck-after-download
source_version: v1.72
last_updated: 2026-12-27
---

# App Update v9 Contract

v9 继承 [v8](app-update-v8.md) 的 API、快照字段、发布说明、显式下载与安装和受控退出规则。
本版只调整桌面端的[检查调度](app-update-v1.md#1-main-ownership-and-schedule)、已下载时的检查结果与设置页操作。
Server 和桌面托管的 Web 行为不变。

## 自动检查与重试

正式打包 App 在首个主窗口加载完成 5 秒后开始自动检查。Main 每轮结束后再安排下一轮，
已下载但尚未安装时也继续检查。自动检查成功后等 6 小时，首次失败后等 1 分钟，
连续失败时等待时间逐次加倍，上限 6 小时。下一次自动检查成功后重置重试间隔。
`check_failed` 和已下载时保留安装入口的检查失败都按此规则重试，不弹错误提示。

手动检查可以发起或加入同一轮检查。单独手动检查不改变已安排的自动检查，也不生成全局提醒。
有自动来源参与且结果为 `available` 时，沿用[提醒代次规则](app-update-v1.md#3-prompt-generation-and-dismissal)。
下载中、安装中和安装失败待重试时不发起新检查。退出时取消计时器，不另设唤醒触发器。

## 已下载时的检查结果

Main 在 `ready_to_install` 收到检查请求时保留原下载快照。纯后台检查期间仍可“安装并重启”。
用户点“重新检查”后显示 `checking`，包括加入正在进行的后台检查。以官方正式通道相对**当前运行版本**
的结果决定下一步。

| 检查结果 | 快照与操作 |
| --- | --- |
| 可用版本与已下载版本相同 | 回到或保持 `ready_to_install`，保留下载进度和安装入口，清除失败原因，不提醒。 |
| 可用版本与已下载版本不同 | 用官方候选替换 `availableRelease`，清空旧进度和旧提醒，进入 `available`。只提供新候选的显式下载，不再提供旧包安装。 |
| 确认没有比当前运行版本更新的版本 | 进入 `up_to_date`，清空候选、进度和提醒。 |
| 检查失败，包括网络错误或无效发布信息 | 保持 `ready_to_install`，保留原候选、下载进度和安装入口，记录 `failureReason`，不提醒。 |

`checkedAt` 记录本轮开始时间，`lastSuccessfulCheckAt` 记录最近一次成功检查的完成时间，失败时保留上次成功时间。
`net::ERR_*` 按 `network` 处理。没有已下载包时，失败仍进入 `check_failed` 并保留已有候选。

用户在后台检查期间开始安装后，晚到的检查结果和检查错误不能覆盖安装状态。安装器本身报错仍进入
`install_failed`，保留“重试安装”。

## 设置页

桌面端在 `ready_to_install` 同时提供“安装并重启”和“重新检查”。已下载版本下方用 `checkedAt`
显示最近一次检查时间。`failureReason` 为空时说明这是最新版本，否则说明检查失败但这个版本仍可安装。
没有检查时间时不显示该行。检查本身不会下载、安装或重启。
