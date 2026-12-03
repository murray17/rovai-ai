import type { JSX, MouseEventHandler } from 'react'
import { useComposerSendShortcut } from './ShortcutProvider'
import { uiAttribute } from './interface-language'

type ComposerPrimaryActionProps = {
  action: 'send' | 'stop'
  busy: boolean
  disabled: boolean
  invite?: boolean
  onClick?: MouseEventHandler<HTMLButtonElement>
  type: 'button' | 'submit'
  'aria-describedby'?: string
}

export function ComposerPrimaryAction({
  action,
  busy,
  disabled,
  invite = false,
  onClick,
  type,
  'aria-describedby': describedBy
}: ComposerPrimaryActionProps): JSX.Element {
  const sendShortcut = useComposerSendShortcut()
  const label = action === 'stop'
    ? busy ?uiAttribute("正在提交停止请求") :uiAttribute("停止当前执行")
    : invite ? busy ? uiAttribute('正在邀请并发送') : uiAttribute('邀请并发送')
      : busy ?uiAttribute("正在发送消息") :uiAttribute("发送消息")

  const accessibleLabel = action === 'send' && sendShortcut ? `${label}（${sendShortcut.label}）` : label
  return (
    <button
      className={`composer-primary-action is-${action}${action === 'send' && invite ? ' is-invite' : ''}`}
      type={type}
      aria-label={accessibleLabel}
      aria-describedby={describedBy}
      title={accessibleLabel}
      aria-keyshortcuts={action === 'send' ? sendShortcut?.aria : undefined}
      aria-busy={busy}
      disabled={disabled}
      onClick={onClick}
    >
      <span className="composer-primary-action-icon" aria-hidden="true">
        {busy && <span className="composer-primary-action-spinner" />}
        {action === 'stop'
          ? (
              <svg className="composer-primary-action-glyph" viewBox="0 0 20 20">
                <rect className="composer-primary-action-stop-square" x="5.5" y="5.5" width="9" height="9" rx="1.4" />
              </svg>
            )
          : (
              <svg className="composer-primary-action-glyph" viewBox="0 0 20 20">
                <path d="M10 15.5v-11M5.5 9 10 4.5 14.5 9" />
              </svg>
            )}
      </span>
      {action === 'send' && invite && <span className="composer-primary-action-label">
        {uiAttribute('邀请并发送')}
      </span>}
    </button>
  )
}
