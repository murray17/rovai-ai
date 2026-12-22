import { useState, type JSX } from 'react'
import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import type { ThreadSnapshot } from '@contracts'
import { MemberAvatar } from './MemberAvatar'
import { composerAddress, needsRecipientChoice, type ComposerRecipients } from './composer-document'
import { uiAttribute, useInterfaceLanguage } from './interface-language'
import './composer-recipient-rail.css'

interface Props {
  members: ThreadSnapshot['members']
  recipients: ComposerRecipients
  continuation: string | null
  defaultLeadId: string | null
  disabled: boolean
  onDismissContinuation(): void
  onReceivingChange(agentId: string, receives: boolean): void
}

const MAX_AVATARS = 4

export function ComposerRecipientRail({
  members, recipients, continuation, defaultLeadId, disabled, onDismissContinuation, onReceivingChange
}: Props): JSX.Element | null {
  const language = useInterfaceLanguage()
  const [refusal, setRefusal] = useState<{ id: string; alternate: boolean } | null>(null)
  const { memberAgentIds, hasAllMembers } = recipients
  const { addressMode, addressedAgentIds: receiving } = composerAddress(recipients, members, continuation ?? defaultLeadId)
  const switching = addressMode === 'default' && continuation !== null
  const choosing = needsRecipientChoice(recipients)
  const rows = addressMode === 'explicit' ? memberAgentIds
    : switching && defaultLeadId && defaultLeadId !== continuation ? [continuation, defaultLeadId]
      : receiving
  if (!rows.length) return null
  const names = new Map(members.map(member => [member.agentId, member]))
  const name = (id: string): string => names.get(id)?.displayName ?? uiAttribute('不可用队员')
  const avatar = (id: string): JSX.Element =>
    <MemberAvatar agentId={id} avatarRef={names.get(id)?.avatarRef ?? null} displayName={name(id)} size="execution" decorative />
  const label = choosing ? uiAttribute('选择接收者')
    : switching ? uiAttribute('继续发给')
      : hasAllMembers ? uiAttribute('由所有队员')
        : addressMode === 'default' ? uiAttribute('默认由队长') : uiAttribute('由')
  const checked = new Set(receiving)
  const extra = receiving.length - MAX_AVATARS
  return <div className="composer-route-rail" role="group" aria-label={uiAttribute('接收者')}>
    <DropdownMenu.Root onOpenChange={() => setRefusal(null)}>
      <DropdownMenu.Trigger asChild>
        <button type="button" className="recipient-rail-trigger" disabled={disabled}
          aria-label={choosing ? label : uiAttribute('由{0}接收，查看接收者', receiving.map(name).join(uiAttribute('、')))}>
          <svg className="recipient-rail-arrow" aria-hidden="true" viewBox="0 0 16 16">
            <path d="M3 3.5v3.25c0 1.8 1.45 3.25 3.25 3.25H13M10.5 7.5l2.5 2.5-2.5 2.5" />
          </svg>
          <span className="recipient-rail-text">{label}</span>
          {!choosing && <span className="recipient-rail-stack">
            {receiving.slice(0, MAX_AVATARS).map(id =>
              <span key={id} className="recipient-rail-person" title={name(id)}>{avatar(id)}</span>)}
            {extra > 0 && <span className="recipient-rail-more">+{extra}</span>}
          </span>}
          {!choosing && !switching && language === 'zh-CN' && <span>{uiAttribute('接收')}</span>}
          <svg className="recipient-rail-chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="m4.5 6.5 3.5 3 3.5-3" /></svg>
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className="sidebar-action-menu recipient-menu" side="top" align="start" sideOffset={4} collisionPadding={10}>
          {rows.map(id => {
            const receives = checked.has(id)
            const locked = !switching && receives && (hasAllMembers || receiving.length === 1)
            const note = addressMode === 'default' && id === defaultLeadId ? uiAttribute('队长')
              : !receives ? uiAttribute('不接收') : null
            return <DropdownMenu.CheckboxItem key={id} className="sidebar-action-menu-item recipient-row"
              textValue={name(id)} checked={receives} disabled={disabled}
              aria-description={locked ? (hasAllMembers ? uiAttribute('所有队员都会接收') : uiAttribute('至少要有一位队员接收')) : undefined}
              data-locked={locked ? '' : undefined}
              data-muted={!switching && !receives ? '' : undefined}
              data-refused={locked && refusal?.id === id ? (refusal.alternate ? 'a' : 'b') : undefined}
              onSelect={event => {
                if (switching && !receives) {
                  onDismissContinuation()
                  return
                }
                event.preventDefault()
                if (switching) return
                if (locked) {
                  setRefusal(previous => ({ id, alternate: !previous?.alternate }))
                  return
                }
                setRefusal(null)
                onReceivingChange(id, !receives)
              }}>
              {avatar(id)}
              <span className="recipient-row-name">{name(id)}{note && <span className="recipient-row-note">{note}</span>}</span>
              <DropdownMenu.ItemIndicator className="recipient-row-check">✓</DropdownMenu.ItemIndicator>
            </DropdownMenu.CheckboxItem>
          })}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  </div>
}
