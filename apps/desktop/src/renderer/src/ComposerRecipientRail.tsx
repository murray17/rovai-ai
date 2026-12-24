import { useState, type JSX } from 'react'
import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import type { ThreadSnapshot } from '@contracts'
import { MemberAvatar } from './MemberAvatar'
import { NavigationIcon } from './NavigationIcon'
import { composerAddress, needsRecipientChoice, type ComposerRecipients } from './composer-document'
import { useComposerMenuFocus } from './composer-menu-focus'
import { uiAttribute, useInterfaceLanguage } from './interface-language'
import './composer-recipient-rail.css'

interface Props {
  members: ThreadSnapshot['members']
  /** Mentioned people who are not in this Thread. All of them join when the message is sent; a tick only decides who receives it. */
  outsiders: ReadonlyArray<{ agentId: string; displayName: string; avatarRef: string | null }>
  recipients: ComposerRecipients
  /** Receives while nobody mentioned does. With it, the last tick can be removed too. */
  untickedId: string | null
  candidateId: string | null
  selectedId: string | null
  defaultLeadId: string | null
  disabled: boolean
  onSelectContinuation(toLead: boolean): void
  onReceivingChange(agentId: string, receives: boolean): void
  /** Puts the caret back where it was. Absent on touch screens. */
  onReturnFocus?(): void
}

const MAX_AVATARS = 4

export function ComposerRecipientRail({
  members, outsiders, recipients, untickedId, candidateId, selectedId, defaultLeadId, disabled, onSelectContinuation, onReceivingChange, onReturnFocus
}: Props): JSX.Element | null {
  const language = useInterfaceLanguage()
  const [refusal, setRefusal] = useState<{ id: string; alternate: boolean } | null>(null)
  const menuFocus = useComposerMenuFocus(onReturnFocus)
  const { memberAgentIds, hasAllMembers } = recipients
  const invited = outsiders.map(person => person.agentId)
  const { addressMode, addressedAgentIds } = composerAddress(recipients, members, selectedId ?? defaultLeadId)
  // Outsiders join before the message is sent, so 「@所有队员」 reaches them too.
  const receiving = hasAllMembers ? [...addressedAgentIds, ...invited] : addressedAgentIds
  const switching = addressMode === 'default' && candidateId !== null && defaultLeadId !== null
  const continuing = addressMode === 'default' && selectedId !== null
  const choosing = needsRecipientChoice(recipients)
  const rows = addressMode === 'explicit' ? memberAgentIds
    : switching ? [candidateId, defaultLeadId]
      : receiving
  if (!rows.length) return null
  const people = new Map<string, { displayName: string; avatarRef: string | null }>([...outsiders, ...members].map(person => [person.agentId, person]))
  const name = (id: string): string => people.get(id)?.displayName ?? uiAttribute('不可用队员')
  const avatar = (id: string): JSX.Element =>
    <MemberAvatar agentId={id} avatarRef={people.get(id)?.avatarRef ?? null} displayName={name(id)} size="execution" decorative />
  const label = choosing ? uiAttribute('选择接收者')
    : continuing ? uiAttribute('继续发给')
      : hasAllMembers ? uiAttribute('由所有队员')
        : addressMode === 'default' ? uiAttribute('默认由队长') : uiAttribute('由')
  const list = (ids: readonly string[]): string => ids.map(name).join(uiAttribute('、'))
  const accessibleLabel = choosing ? label
    : continuing ? uiAttribute('继续发给{0}，查看接收者', list(receiving))
      : addressMode === 'default' ? uiAttribute('默认由队长{0}接收，查看接收者', list(receiving))
        : invited.length ? uiAttribute('由{0}接收，发送时邀请{1}，查看接收者', list(receiving), list(invited))
          : uiAttribute('由{0}接收，查看接收者', list(receiving))
  const checked = new Set(receiving)
  const extra = receiving.length - MAX_AVATARS
  return <div className="composer-route-rail" role="group" aria-label={uiAttribute('接收者')}>
    <DropdownMenu.Root modal={false} onOpenChange={() => setRefusal(null)}>
      <DropdownMenu.Trigger asChild>
        <button type="button" className="recipient-rail-trigger" disabled={disabled}
          aria-label={accessibleLabel}>
          <svg className="recipient-rail-arrow" aria-hidden="true" viewBox="0 0 16 16">
            <path d="M3 3.5v3.25c0 1.8 1.45 3.25 3.25 3.25H13M10.5 7.5l2.5 2.5-2.5 2.5" />
          </svg>
          <span className="recipient-rail-text">{label}</span>
          {!choosing && <span className="recipient-rail-stack">
            {receiving.slice(0, MAX_AVATARS).map(id =>
              <span key={id} className="recipient-rail-person" title={invited.includes(id) ? `${name(id)} · ${uiAttribute('发送时邀请')}` : name(id)}>{avatar(id)}</span>)}
            {extra > 0 && <span className="recipient-rail-more">+{extra}</span>}
          </span>}
          {!choosing && !continuing && language === 'zh-CN' && <span>{uiAttribute('接收')}</span>}
          <svg className="recipient-rail-chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="m4.5 6.5 3.5 3 3.5-3" /></svg>
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className="sidebar-action-menu recipient-menu" side="top" align="start" sideOffset={6} collisionPadding={10} {...menuFocus}>
          {rows.map(id => {
            const receives = checked.has(id)
            const last = receiving.length === 1 && (!untickedId || untickedId === id)
            const locked = !switching && receives && (hasAllMembers || last)
            const lead = addressMode === 'default' && id === defaultLeadId
            // An @ always invites. The tick only adds or removes 「不接收」.
            const invitation = invited.includes(id) ? [uiAttribute('发送时邀请')] : []
            const note = [...invitation, ...(!switching && !receives ? [uiAttribute('不接收')] : [])].join(' · ')
            // The longer wording keeps its width free, so the list does not jump when this row is clicked.
            const reserve = invitation.length && !hasAllMembers ? [...invitation, uiAttribute('不接收')].join(' · ') : undefined
            return <DropdownMenu.CheckboxItem key={id} className="sidebar-action-menu-item recipient-row"
              textValue={name(id)} checked={receives} disabled={disabled}
              aria-description={locked ? (hasAllMembers ? uiAttribute('所有队员都会接收') : uiAttribute('至少要有一位队员接收')) : undefined}
              data-locked={locked ? '' : undefined}
              data-muted={!switching && !receives ? '' : undefined}
              data-refused={locked && refusal?.id === id ? (refusal.alternate ? 'a' : 'b') : undefined}
              onSelect={event => {
                event.preventDefault()
                if (switching) {
                  if (!receives) onSelectContinuation(lead)
                  return
                }
                if (locked) {
                  setRefusal(previous => ({ id, alternate: !previous?.alternate }))
                  return
                }
                setRefusal(null)
                onReceivingChange(id, !receives)
              }}>
              {avatar(id)}
              <span className="recipient-row-name">
                <span className="recipient-row-label">{name(id)}</span>
                {lead && <span className="recipient-row-lead" title={uiAttribute('队长')}>
                  <NavigationIcon name="crown" /><span className="sr-only">{uiAttribute('队长')}</span>
                </span>}
                {note && <span className="recipient-row-note" data-reserve={reserve}>{note}</span>}
              </span>
              <DropdownMenu.ItemIndicator className="recipient-row-check">✓</DropdownMenu.ItemIndicator>
            </DropdownMenu.CheckboxItem>
          })}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  </div>
}
