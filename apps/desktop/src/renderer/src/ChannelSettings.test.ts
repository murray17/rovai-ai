import { languageTestApi } from './interface-language-test-api'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, expectTypeOf, it } from 'vitest'
import { DEFAULT_GENERAL_PREFERENCES } from '../../shared/general-preferences-model'
import { changeInterfaceLanguage } from './interface-language'
import type {
  AgentProfile,
  ChannelKind,
  ChannelsApi,
  ChannelSettingsSnapshot,
  ExecutionWebSettingsSnapshot,
  GeneralPreferencesApi
} from '@contracts'
import {
  ChannelSettings,
  ChannelSettingsView,
  ExecutionWebSettingsPanel,
  channelActionErrorFor,
  channelErrorMessage,
  executionWebStatus,
  visibleChannelMembers
} from './ChannelSettings'

describe('Channel settings', () => {
  it('keeps the single global LAN execution setting collapsed with an explicit SVG disclosure', () => {
    const panel = renderToStaticMarkup(createElement(ExecutionWebSettingsPanel))
    expect(panel).toContain('<details class="channel-settings-section execution-web-settings">')
    expect(panel).not.toContain('<details class="channel-settings-section execution-web-settings" open=""')
    expect(panel).toContain('局域网执行台')
    expect(panel).toContain('class="execution-web-disclosure"')
    expect(panel).toContain('<svg viewBox="0 0 20 20"')
    expect(panel).toContain('class="execution-web-status-dot"')
    expect(panel).not.toContain('⌄')
    expect(panel).toContain('role="switch"')
    expect(panel).toContain('min="1024" max="65535"')
    expect(panel).toContain('修改端口后，此前发送的执行台链接可能失效。')
  })

  it('explains that an enabled setting waits for a published Bot before opening the port', () => {
    const snapshot: ExecutionWebSettingsSnapshot = {
      schemaVersion: 1,
      enabled: true,
      port: 8765,
      server: {
        state: 'no_published_bot',
        address: null,
        errorCode: 'execution_web_no_published_bot'
      }
    }
    expect(executionWebStatus(snapshot)).toEqual({
      label: '等待 Bot 发布 · 8765',
      tone: 'neutral'
    })
  })

  it('exposes only the provider choice on the typed connection boundary', () => {
    expectTypeOf<ChannelsApi['connect']>().parameters.toEqualTypeOf<[kind?: ChannelKind]>()
  })

  it('keeps published transport recovery distinct and retains reconciliation for terminal failures', () => {
    const snapshot = unavailableSnapshot()
    snapshot.channels[0].hostStatus = 'ready'
    snapshot.channels[0].memberBots = [{ agentId: 'agent-a', publicationStatus: 'published', published: true,
      connectionStatus: 'reconnecting', connectionFailureCode: 'transport_error', connectionNeedsAttention: true,
      botDisplayName: 'Bot', appId: 'cli_a', managementUrl: 'https://open.feishu.cn/app/cli_a/baseinfo', failureCode: null }]
    const render = () => renderToStaticMarkup(createElement(ChannelSettingsView, {
      snapshot, agents: [agent('agent-a', 0)], busy: null
    }))
    expect(render()).toContain('class="channel-connection-indicator needs-attention"')
    expect(render()).toContain('aria-label="Bot · 连接暂不可用，请检查网络或代理"')
    expect(render()).not.toContain('aria-describedby=')
    expect(render()).toContain('data-connection-icon="link-off"')
    expect(render()).not.toContain('data-signal-strength')
    expect(render()).not.toContain('channel-live-status')
    expect(render()).not.toContain('role="tooltip"')
    expect(render()).toContain('已发布')
    snapshot.channels[0].memberBots[0].rosterIssue = 'permission'
    expect(render()).toContain('缺少群名单读取权限')
    snapshot.channels[0].memberBots[0].rosterIssue = 'credentials'
    expect(render()).toContain('群名单读取凭据无效')
    delete snapshot.channels[0].memberBots[0].rosterIssue
    snapshot.channels[0].memberBots[0].connectionNeedsAttention = false
    expect(render()).toContain('aria-label="Bot · 连接不畅，正在重连"')
    expect(render()).not.toContain('检查网络或代理')
    snapshot.channels[0].memberBots[0].connectionNeedsAttention = true
    snapshot.channels[0].memberBots[0] = { ...snapshot.channels[0].memberBots[0], connectionStatus: 'online',
      connectionFailureCode: 'connection_confirmation_pending', canReconcile: false }
    expect(render()).not.toContain('channel-connection-indicator')
    expect(render()).not.toContain('连接已建立，正在保存结果')
    expect(render()).not.toContain('检查网络或代理')
    for (const connectionStatus of ['online', 'connecting', 'unknown', undefined] as const) {
      snapshot.channels[0].memberBots[0] = { ...snapshot.channels[0].memberBots[0],
        connectionStatus, connectionFailureCode: null, connectionNeedsAttention: false }
      expect(render()).toContain('已发布')
      expect(render()).not.toContain('channel-connection-indicator')
      expect(render()).not.toContain('继续核对')
    }
    snapshot.channels[0].memberBots[0] = { ...snapshot.channels[0].memberBots[0], connectionStatus: 'offline',
      connectionFailureCode: 'identity_conflict', canReconcile: true }
    expect(render()).toContain('继续核对')
    expect(render()).toContain('Bot 身份与已绑定应用不符，请检查凭据')
    expect(render()).toContain('data-connection-icon="link-off"')
    expect(render()).not.toContain('identity_conflict')
    snapshot.channels[0].memberBots[0] = { ...snapshot.channels[0].memberBots[0],
      connectionFailureCode: 'feishu_brand_moved_to_lark', canReconcile: false }
    expect(render()).toContain('应用所属平台已变更，当前连接已停用')
    expect(render()).not.toContain('继续核对')
  })

  it('keeps cancellation silent and distinguishes expired login from temporary connection failures', () => {
    expect(channelErrorMessage(new Error('dingtalk_operation_cancelled'))).toBeNull()
    expect(channelErrorMessage(new Error('dingtalk_developer_session_expired'))).toBe('登录已失效，请重新连接。')
    for (const code of ['dingtalk_open_platform_unavailable', 'dingtalk_open_platform_timeout', 'dingtalk_web_session_store_unavailable']) {
      expect(channelErrorMessage(new Error(code))).not.toMatch(/失效|重新连接/u)
    }
  })

  it.each(['Error', 'DingTalkConsoleError', 'DingTalkDeveloperApiError'])(
    'unwraps Electron %s failures without alerting on an exact cancellation', (name) => {
      const wrapped = (message: string): Error => new Error(
        `Error invoking remote method 'rovai:channels-connect': ${name}: ${message}`
      )
      expect(channelErrorMessage(wrapped('dingtalk_operation_cancelled'))).toBeNull()
      expect(channelErrorMessage(wrapped('dingtalk_open_platform_unavailable')))
        .toBe('暂时无法连接钉钉开放平台，请检查网络后重试。')
      expect(channelErrorMessage(wrapped('dingtalk_operation_cancelled_extra'))).not.toBeNull()
    }
  )

  it('renders the Rovai Settings header and an honest loading state before Main responds', () => {
    const markup = renderToStaticMarkup(createElement(ChannelSettings, {
      agents: [agent('agent-a', 0)]
    }))

    expect(markup).toContain('class="settings-page-heading"')
    expect(markup).toContain('<h1>渠道</h1>')
    expect(markup).toContain('正在读取渠道状态')
    expect(markup).not.toContain('本机管理')
    expect(markup).not.toContain('原型工具')
  })

  it('shows the selected provider, real local roster, and owner-only management boundary', () => {
    const snapshot = unavailableSnapshot()
    snapshot.channels.push({
      kind: 'dingtalk',
      displayName: '钉钉',
      hostStatus: 'ready',
      connection: { status: 'not_connected', account: null },
      memberBots: []
    })
    const markup = renderToStaticMarkup(createElement(ChannelSettingsView, {
      agents: [agent('removed', 0, 'removed'), agent('agent-b', 2), agent('agent-a', 1)],
      snapshot
    }))

    expect(markup).toContain('role="tablist" aria-label="渠道"')
    expect(markup).toContain('<strong>飞书</strong>')
    expect(markup).toContain('<strong>钉钉</strong>')
    expect(markup).not.toContain('敬请期待')
    expect(markup).not.toContain('aria-disabled="true"')
    expect(markup).not.toContain('channel-provider-tab is-disabled')
    expect(markup).not.toContain('Telegram')
    expect(markup).toContain('只有 Rovai Owner 可以从外部渠道触发队员')
    expect(markup).toContain('飞书中的 Owner 消息不获得本机管理权限')
    expect(markup).toContain('项目绝对路径不会发送到外部渠道')
    expect(markup).not.toContain('已授权用户')
    expect(markup).not.toContain('allowlist')
    expect(markup.match(/class="channel-member-bot-grid channel-member-bot-row"/g)).toHaveLength(2)
    expect(markup.indexOf('队员 agent-a')).toBeLessThan(markup.indexOf('队员 agent-b'))
    expect(markup).toContain('0 已发布 · 2 未发布')
    expect(markup).toContain('发布后沿用队员身份')
    expect(markup).toContain('assets/channel-logos/feishu.svg')
    expect(markup).not.toContain('默认沿用队员名称与头像')
    expect(markup).toContain('disabled="" title="飞书渠道宿主尚未接入"')
    expect(markup).toMatch(/class="channel-row-action" type="button" disabled="" aria-busy="false"><span class="busy-label"><span class="busy-label-content">等待连接<\/span>/)
  })

  it('opens DingTalk as a selectable provider and exposes its saved management facts', () => {
    const snapshot = unavailableSnapshot()
    snapshot.channels.push({
      kind: 'dingtalk',
      displayName: '钉钉',
      hostStatus: 'ready',
      connection: {
        status: 'connected',
        account: {
          accountId: 'dingtalk-account',
          userName: 'Murray',
          tenantName: '星海科技',
          brand: 'dingtalk',
          connectedAt: '2026-08-29T00:00:00Z',
          lastVerifiedAt: '2026-08-29T00:00:00Z'
        }
      },
      memberBots: [{
        agentId: 'agent-a',
        publicationStatus: 'published',
        botDisplayName: '芝士',
        appId: 'u-app-1',
        managementUrl: 'https://open-dev.dingtalk.com/fe/app#/corp/app?appId=u-app-1',
        failureCode: null
      }]
    })
    const markup = renderToStaticMarkup(createElement(ChannelSettingsView, {
      agents: [agent('agent-a', 0)],
      snapshot,
      selectedKind: 'dingtalk',
      onConnect: () => undefined
    }))

    expect(markup).toContain('<strong>飞书</strong>')
    expect(markup).toContain('<strong>钉钉</strong>')
    expect(markup).toMatch(/channel-mark-dingtalk[^>]*>\s*<img src=/u)
    expect(markup).toContain('2 个可用渠道')
    expect(markup.match(/role="tab"/gu)).toHaveLength(2)
    expect(markup).toMatch(/channel-provider-tab is-selected[^>]*role="tab"[^>]*aria-selected="true"[^>]*>.*?<strong>钉钉<\/strong>/u)
    expect(markup).not.toContain('敬请期待')
    expect(markup).not.toContain('aria-disabled="true"')
    expect(markup).not.toContain('channel-provider-tab is-disabled')
    expect(markup).toContain('钉钉连接')
    expect(markup).not.toContain('飞书连接')
    expect(markup).toContain('星海科技')
    expect(markup).toContain('芝士')
    expect(markup).toContain('href="https://open-dev.dingtalk.com/fe/app#/corp/app?appId=u-app-1"')
    expect(markup).toContain('>钉钉管理</a>')
    expect(snapshot.channels).toHaveLength(2)
    expect(snapshot.channels[1].memberBots[0].appId).toBe('u-app-1')
    expect(markup).not.toMatch(/app secret|client secret|access token/i)
    const account = snapshot.channels[1].connection.account!
    account.userName = null
    account.tenantName = null
    const unnamed = renderToStaticMarkup(createElement(ChannelSettingsView, {
      agents: [agent('agent-a', 0)], snapshot, selectedKind: 'dingtalk'
    }))
    expect(unnamed).toContain('钉钉用户')
    expect(unnamed).toContain('当前企业')
    expect(unnamed).toContain('登录态待校验')
    expect(unnamed).not.toContain('channel-connection-indicator')
    expect(unnamed).not.toContain('连接状态未知')
    expect(unnamed).not.toContain('连接在线')
    expect(account.userName).toBeNull()
    expect(account.tenantName).toBeNull()
  })

  it.each(['not_connected', 'session_expired', 'connected'] as const)(
    'keeps DingTalk manageable from a standalone %s snapshot',
    (status) => {
      const snapshot = unavailableSnapshot()
      snapshot.channels = [{
        kind: 'dingtalk', displayName: '钉钉', hostStatus: 'ready',
        connection: { status, account: status === 'not_connected' ? null : {
          accountId: 'dingtalk-account', userName: 'Murray', tenantName: '星海科技',
          brand: 'dingtalk', connectedAt: '2026-08-30T00:00:00Z',
          lastVerifiedAt: '2026-08-30T00:00:00Z'
        } },
        memberBots: []
      }]
      const markup = renderToStaticMarkup(createElement(ChannelSettingsView, {
        agents: [], snapshot, selectedKind: 'dingtalk', onConnect: () => undefined
      }))

      expect(markup).not.toContain('当前版本没有可用的渠道')
      expect(markup).toContain('role="tab"')
      expect(markup).toContain('<strong>钉钉</strong>')
      expect(markup).not.toContain('敬请期待')
      expect(markup).not.toContain('aria-disabled="true"')
      expect(markup).toContain('钉钉连接')
      expect(markup).toContain(status === 'connected' ? '管理连接（钉钉）' : status === 'not_connected' ? '连接钉钉' : '重新连接')
      expect(markup.includes('星海科技')).toBe(status !== 'not_connected')
      if (status === 'session_expired') expect(markup).toContain('登录已失效')
      expect(snapshot.channels[0].connection.status).toBe(status)
    }
  )

  it('renders connected account and published Bot facts without exposing credentials', () => {
    const snapshot: ChannelSettingsSnapshot = {
      schemaVersion: 4,
      channels: [{
        kind: 'feishu',
        displayName: '飞书',
        hostStatus: 'ready',
        connection: {
          status: 'connected',
          account: {
            accountId: 'account-1',
            userName: 'Murray',
            email: 'murray@example.com',
            tenantName: '星海科技',
            brand: 'feishu',
            connectedAt: '2026-08-27T00:00:00Z',
            lastVerifiedAt: '2026-08-27T00:00:00Z'
          }
        },
        memberBots: [{
          agentId: 'agent-a',
          publicationStatus: 'published',
          botDisplayName: '审阅员芝士',
          appId: 'cli_agent_a',
          managementUrl: 'https://open.feishu.cn/app/cli_agent_a/baseinfo',
          failureCode: null
        }, {
          agentId: 'agent-b',
          publicationStatus: 'disabled',
          botDisplayName: '资料员石墨',
          appId: 'cli_agent_b',
          managementUrl: 'https://open.feishu.cn/app/cli_agent_b/baseinfo',
          failureCode: null
        }]
      }],
      pendingBindingCount: 2,
      bindingIssueCount: 1,
      activeQrAttempt: null,
      activeProvisioning: null
    }
    const markup = renderToStaticMarkup(createElement(ChannelSettingsView, {
      agents: [agent('agent-a', 0), agent('agent-b', 1)],
      snapshot,
      onConnect: () => undefined,
      onDisconnect: () => undefined,
      onPublish: () => undefined
    }))

    expect(markup).toContain('Murray')
    expect(markup).toContain('星海科技')
    expect(markup).toContain('审阅员芝士')
    expect(markup).toContain('已发布')
    expect(markup).toContain('murray@example.com')
    expect(markup).toContain('aria-label="管理连接（飞书）"')
    expect(markup).toContain('aria-haspopup="menu"')
    expect(markup).toContain('aria-expanded="false"')
    expect(markup).not.toContain('>切换账号</button>')
    expect(markup).not.toContain('>断开</button>')
    expect(markup).toContain('href="https://open.feishu.cn/app/cli_agent_a/baseinfo"')
    expect(markup).toContain('target="_blank"')
    expect(markup).toContain('rel="noreferrer noopener"')
    expect(markup).toContain('>飞书管理</a>')
    expect(markup).toContain('<span class="busy-label-content">重新发布</span>')
    expect(markup).not.toContain('Owner 身份待核验')
    expect(markup).not.toContain('会话接入')
    expect(markup).not.toContain('2 个待选择')
    expect(markup).not.toContain('待处理绑定')
    expect(markup).not.toContain('绑定异常')
    expect(markup).not.toContain('绑定完成后不可换绑')
    expect(markup).not.toContain('>管理</button>')
    expect(markup).not.toContain('停用 Bot')
    expect(markup).not.toContain('兼容扫码发布')
    expect(markup).not.toMatch(/app secret|cookie|csrf|token/i)
  })

  it('keeps project paths, binding diagnostics, and manual binding controls off the local settings surface', () => {
    const snapshot = unavailableSnapshot()
    snapshot.pendingBindingCount = 1
    const markup = renderToStaticMarkup(createElement(ChannelSettingsView, {
      agents: [agent('agent-a', 0)],
      snapshot
    }))

    expect(markup).not.toContain('会话接入')
    expect(markup).not.toContain('私聊自动进入 Quick Chat')
    expect(markup).not.toContain('1 个待选择')
    expect(markup).not.toContain('待处理绑定')
    expect(markup).not.toContain('绑定异常')
    expect(markup).not.toContain('项目绑定完成后不可换绑')
    expect(markup).not.toContain('/private/quick-chat')
    expect(markup).not.toContain('添加项目')
    expect(markup).not.toContain('绑定会话')
    expect(channelErrorMessage(new Error(
      "Error invoking remote method 'rovai:channels-retry-member-bot': Error: feishu_console_remote_app_unavailable"
    ))).toBe('原飞书应用已删除或当前账号无权访问，无法按原 App ID 重试。')
    expect(channelErrorMessage(new Error(
      "Error invoking remote method 'rovai:channels-retry-member-bot': Error: feishu_connection_error"
    ))).toBe('飞书连接异常，请稍后重试。')
    expect(channelErrorMessage(new Error(
      "Error invoking remote method 'rovai:channels-retry-member-bot': Error: feishu_console_event_verification_failed"
    ))).toBe('飞书事件与长连接配置尚未确认生效；原应用已保留，可以稍后继续核对。')
    expect(channelErrorMessage(new Error(
      "Error invoking remote method 'rovai:channels-publish-member-bot': Error: feishu_console_create_app_from_template_http_500"
    ))).toBe('飞书开放平台操作尚未完成；请查看下方状态，排除问题后重试。')
    expect(channelErrorMessage(new Error(
      "Error invoking remote method 'rovai:channels-connect': Error: feishu_login_cancelled"
    ))).toBeNull()
    expect(channelErrorMessage(new Error(
      "Error invoking remote method 'rovai:channels-connect': Error: dingtalk_legacy_session_requires_reconnect"
    ))).toBe('钉钉已改用网页登录，请重新连接一次；已有 Bot 和应用绑定会保留。')
    expect(channelErrorMessage(new Error(
      "Error invoking remote method 'rovai:channels-publish-member-bot': Error: dingtalk_approval_mode_invalid"
    ))).toBe('钉钉开放平台操作尚未完成；请查看下方状态，排除问题后重试。')
    expect(channelErrorMessage(new Error('dingtalk_login_identity_timeout')))
      .toBe('读取钉钉账号与企业身份超时，请稍后重试。')
    expect(channelErrorMessage(new Error('dingtalk_login_protocol_incompatible')))
      .toBe('钉钉登录接口返回了暂不支持的结果，无法继续本次连接。')
  })

  it('orders the three provider tabs as Feishu, Lark, DingTalk and marks only Lark as unqualified', () => {
    const snapshot = threeProviderSnapshot()
    const lark = renderToStaticMarkup(createElement(ChannelSettingsView, {
      agents: [agent('agent-a', 0)], snapshot, selectedKind: 'lark', onConnect: () => undefined
    }))

    expect(lark.match(/role="tab"/gu)).toHaveLength(3)
    expect(lark).toContain('3 个可用渠道')
    const tabs = [...lark.matchAll(/role="tab"[^>]*>.*?<strong>([^<]+)<\/strong>/gu)].map((match) => match[1])
    expect(tabs).toEqual(['飞书', 'Lark', '钉钉'])
    expect(lark).toMatch(/channel-provider-tab is-selected[^>]*role="tab"[^>]*aria-selected="true"[^>]*>.*?<strong>Lark<\/strong>/u)
    expect(lark).toMatch(/channel-mark-lark[^>]*>\s*<img src="[^"]*lark\.svg"/u)
    expect(lark).toContain('Lark 连接')
    expect(lark).toContain('class="channel-qualification-note">Lark 支持尚未完成真实租户验收</p>')
    expect(lark).toContain('Lark 中的 Owner 消息不获得本机管理权限')

    for (const kind of ['feishu', 'dingtalk'] as const) {
      const other = renderToStaticMarkup(createElement(ChannelSettingsView, {
        agents: [agent('agent-a', 0)], snapshot, selectedKind: kind, onConnect: () => undefined
      }))
      expect(other).not.toContain('channel-qualification-note')
      expect(other).not.toContain('Lark 支持尚未完成真实租户验收')
    }
  })

  it('keeps Lark provider copy and actions in English mode', async () => {
    const languageApi = languageTestApi
    await changeInterfaceLanguage(languageApi, 'en')
    try {
      const markup = renderToStaticMarkup(createElement(ChannelSettingsView, {
        agents: [agent('agent-a', 0)],
        snapshot: threeProviderSnapshot(),
        selectedKind: 'lark',
        onConnect: () => undefined
      }))
      expect(markup).toContain('<h1>Channels</h1>')
      expect(markup).toContain('Connect Feishu, Lark, or DingTalk')
      expect(markup).toContain('<strong>Feishu</strong>')
      expect(markup).toContain('Lark Connection')
      expect(markup).toContain('Lark support has not yet been validated with a real tenant')
      expect(markup).toContain('Owner messages in Lark do not grant local administration access.')
      expect(markup).toContain('>Manage Lark</a>')
    } finally {
      await changeInterfaceLanguage(languageApi, 'zh-CN')
    }
  })

  it('shows only the selected provider account and Bots when Feishu and Lark are both connected', () => {
    const snapshot = threeProviderSnapshot()
    const render = (selectedKind: ChannelKind): string => renderToStaticMarkup(createElement(ChannelSettingsView, {
      agents: [agent('agent-a', 0)], snapshot, selectedKind, onConnect: () => undefined, onPublish: () => undefined
    }))
    const feishu = render('feishu')
    const lark = render('lark')

    expect(feishu).toContain('飞书租户')
    expect(feishu).toContain('飞书 Bot')
    expect(feishu).toContain('href="https://open.feishu.cn/app/cli_feishu/baseinfo"')
    expect(feishu).not.toContain('Lark 租户')
    expect(feishu).not.toContain('Lark Bot')
    expect(feishu).not.toContain('open.larksuite.com')

    expect(lark).toContain('Lark 租户')
    expect(lark).toContain('Lark Bot')
    expect(lark).toContain('href="https://open.larksuite.com/app/cli_lark/baseinfo"')
    expect(lark).toContain('>Lark 管理</a>')
    expect(lark).not.toContain('飞书租户')
    expect(lark).not.toContain('飞书 Bot')
    expect(lark).not.toContain('open.feishu.cn')
    expect(lark).not.toContain('>飞书管理</a>')
  })

  it('keeps one provider action failure off every other provider page and dialog', () => {
    const failure = { kind: 'feishu' as const, message: '飞书连接异常，请稍后重试。' }
    expect(channelActionErrorFor(failure, 'feishu')).toBe('飞书连接异常，请稍后重试。')
    expect(channelActionErrorFor(failure, 'lark')).toBeNull()
    expect(channelActionErrorFor(failure, 'dingtalk')).toBeNull()
    expect(channelActionErrorFor({ kind: 'lark', message: 'Lark 失败' }, 'feishu')).toBeNull()
    expect(channelActionErrorFor(null, 'lark')).toBeNull()

    const snapshot = threeProviderSnapshot()
    const lark = renderToStaticMarkup(createElement(ChannelSettingsView, {
      agents: [agent('agent-a', 0)], snapshot, selectedKind: 'lark',
      error: channelActionErrorFor(failure, 'lark')
    }))
    expect(lark).not.toContain('role="alert"')
    expect(lark).not.toContain('飞书连接异常')
  })

  it('keeps only present members in deterministic roster order', () => {
    expect(visibleChannelMembers([
      agent('later', 8),
      agent('removed', 0, 'removed'),
      agent('first', 1),
      agent('same-z', 4),
      agent('same-a', 4)
    ]).map((member) => member.agentId)).toEqual(['first', 'same-a', 'same-z', 'later'])
  })
})

function threeProviderSnapshot(): ChannelSettingsSnapshot {
  const account = (brand: 'feishu' | 'lark' | 'dingtalk', tenantName: string) => ({
    accountId: `${brand}-account`, userName: 'Murray', tenantName, brand,
    connectedAt: '2026-09-24T00:00:00Z', lastVerifiedAt: '2026-09-24T00:00:00Z'
  })
  return {
    schemaVersion: 4,
    channels: [{
      kind: 'feishu', displayName: '飞书', hostStatus: 'ready',
      connection: { status: 'connected', account: account('feishu', '飞书租户') },
      memberBots: [{
        agentId: 'agent-a', publicationStatus: 'published', botDisplayName: '飞书 Bot', appId: 'cli_feishu',
        managementUrl: 'https://open.feishu.cn/app/cli_feishu/baseinfo', failureCode: null
      }]
    }, {
      kind: 'lark', displayName: 'Lark', hostStatus: 'ready',
      connection: { status: 'connected', account: account('lark', 'Lark 租户') },
      memberBots: [{
        agentId: 'agent-a', publicationStatus: 'published', botDisplayName: 'Lark Bot', appId: 'cli_lark',
        managementUrl: 'https://open.larksuite.com/app/cli_lark/baseinfo', failureCode: null
      }]
    }, {
      kind: 'dingtalk', displayName: '钉钉', hostStatus: 'ready',
      connection: { status: 'not_connected', account: null },
      memberBots: []
    }],
    pendingBindingCount: 0,
    bindingIssueCount: 0,
    activeQrAttempt: null,
    activeProvisioning: null
  }
}

function unavailableSnapshot(): ChannelSettingsSnapshot {
  return {
    schemaVersion: 4,
    channels: [{
      kind: 'feishu',
      displayName: '飞书',
      hostStatus: 'unavailable',
      connection: { status: 'not_connected', account: null },
      memberBots: []
    }],
    pendingBindingCount: 0,
    bindingIssueCount: 0,
    activeQrAttempt: null,
    activeProvisioning: null
  }
}

function agent(
  agentId: string,
  memberOrder: number,
  presence: AgentProfile['presence'] = 'present'
): AgentProfile {
  return {
    agentId,
    displayName: `队员 ${agentId}`,
    avatarRef: null,
    accent: null,
    teamRole: '协作者',
    professionalResponsibilities: '',
    personalityTraits: [],
    workingPrinciples: '',
    growthTopic: '',
    defaultCapabilities: [],
    presence,
    runtimeConfiguration: null,
    runtimeReadiness: { status: 'runtime_not_configured', blockers: [] },
    memberOrder,
    version: 1,
    createdAt: '2026-08-27T00:00:00Z',
    updatedAt: '2026-08-27T00:00:00Z',
    removedAt: presence === 'removed' ? '2026-08-27T01:00:00Z' : null
  }
}
