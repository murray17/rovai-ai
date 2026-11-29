import type { ThreadComposerDraftView, ThreadCreationPreflight } from '@contracts'
import { isNewConversationMemberAvailable } from './new-conversation-availability'
import { uiAttribute } from './interface-language'
import { emptyLocalThreadComposerDraft } from './camp-composer-local-store'
import { composerDocumentFromText } from './composer-document'

export function memberCreationInitialDraft(threadId: string): ThreadComposerDraftView {
  const body = uiAttribute('帮我添加一位新队员。先聊聊我的需求，再一起确定角色、职责和性格。')
  return { ...emptyLocalThreadComposerDraft(threadId), body, content: composerDocumentFromText(body) }
}

export function memberCreationHelper(preflight: ThreadCreationPreflight, defaultLeadAgentId: string | null): string | null {
  const available = [...preflight.presentMembers].filter(isNewConversationMemberAvailable)
    .sort((left, right) => left.memberOrder - right.memberOrder)
  for (const id of [preflight.lastMemberCreationHelperAgentId, defaultLeadAgentId]) {
    if (id && available.some((member) => member.agentId === id)) return id
  }
  return available[0]?.agentId ?? null
}
