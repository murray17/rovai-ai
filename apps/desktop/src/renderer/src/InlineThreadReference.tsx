import { createContext, useContext, type ReactNode } from 'react'
import type { ReferenceIdentity } from '@contracts'
import { MissionIcon } from './MissionIcon'
import { NavigationIcon } from './NavigationIcon'
import { projectReference, referenceIdentity, type ReferenceSegment } from './thread-reference'
import { uiAttribute } from './interface-language'
import './thread-reference.css'

type OpenReference = (reference: ReferenceIdentity) => void
const OpenContext = createContext<OpenReference | null>(null)
export const useOpenReference = () => useContext(OpenContext)

export function ThreadReferenceOpenProvider({ onOpen, children }: { onOpen: OpenReference; children: ReactNode }) {
  return <OpenContext.Provider value={onOpen}>{children}</OpenContext.Provider>
}

export function InlineThreadReference({ segment }: { segment: ReferenceSegment }) {
  const open = useOpenReference()
  const reference = referenceIdentity(segment)
  const icon = reference.kind === 'mission' ? <MissionIcon /> : <NavigationIcon name="messages" />
  const label = <span className="reference-token-label">{segment.titleAtSend}</span>
  const ariaLabel = uiAttribute(reference.kind === 'mission' ? '使命引用：{0}' : '会话引用：{0}', segment.titleAtSend)
  return open ? <button className="message-mention-token ref-message-link" type="button" data-reference-id={reference.id}
    aria-label={ariaLabel}
    data-quote-reference-source={projectReference(segment)}
    onClick={() => { if (!window.getSelection()?.toString()) open(reference) }}>
    {icon}{label}
  </button> : <span className="message-mention-token ref-message-link" aria-label={ariaLabel} data-quote-reference-source={projectReference(segment)}>{icon}{label}</span>
}
