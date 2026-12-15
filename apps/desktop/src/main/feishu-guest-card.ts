import { createHash } from 'node:crypto'
import type { LarkChannel } from '@larksuiteoapi/node-sdk'

type CardPayload = Record<string, unknown>

function openId(value: unknown): string {
  if (typeof value !== 'string' || !/^ou_[A-Za-z0-9_-]{1,120}$/.test(value)) {
    throw new Error('channel_guest_identity_invalid')
  }
  return value
}

export function guestAction(value: unknown) {
  if (!value || typeof value !== 'object' || !('kind' in value) || value.kind !== 'guest_request') return null
  const data = value as CardPayload
  const { action, requestId, nonce, expectedVersion } = data
  if ((action !== 'approve' && action !== 'deny') || typeof requestId !== 'string' || !requestId
    || typeof nonce !== 'string' || !nonce || typeof expectedVersion !== 'number' || !Number.isSafeInteger(expectedVersion)) return null
  return { action, requestId, nonce, expectedVersion }
}

// Some published Apps have only the frozen digest until the Owner interacts with them.
export async function guestCardOwner(channel: LarkChannel, provider: string, appId: string, payload: CardPayload) {
  let candidate = payload.ownerOpenId
  if (!candidate) {
    const result = await channel.rawClient.application.v6.application.get({
      path: { app_id: appId }, params: { lang: 'zh_cn', user_id_type: 'open_id' }
    })
    if (result.code || result.data?.app?.app_id !== appId) throw new Error('channel_guest_owner_unavailable')
    candidate = result.data.app.creator_id
  }
  const id = openId(candidate)
  const digest = createHash('sha256').update(provider + '-open\0' + id).digest('hex')
  if (payload.ownerDigest !== 'sha256:' + digest) throw new Error('channel_guest_owner_mismatch')
  return id
}

export async function guestDisplayName(channel: LarkChannel, chatId: string, applicant: unknown): Promise<string> {
  const id = openId(applicant)
  const seen = new Set<string>()
  try {
    let token: string | undefined
    do {
      const page = await channel.rawClient.im.v1.chatMembers.get({
        path: { chat_id: chatId },
        params: { member_id_type: 'open_id', page_size: 100, ...(token && { page_token: token }) }
      })
      if (page.code) break
      const match = page.data?.items?.find(item => item.member_id === id)
      if (match) return match.name?.trim() || '群成员'
      token = page.data?.has_more ? page.data.page_token : undefined
      if (!token || seen.has(token)) break
      seen.add(token)
    } while (token)
  } catch {
    // A name is optional. Neither a missing permission nor an empty page blocks the card.
  }
  return '群成员'
}

export function guestCard(payload: CardPayload, owner?: string): Record<string, unknown> {
  const pending = payload.operation === 'send'
  const applicant = '<at id="' + openId(payload.applicantOpenId) + '"></at>'
  const text = pending ? '<at id="' + openId(owner) + '"></at> ' + applicant + ' 想在本群使用队员。'
    : payload.state === 'denied' ? applicant + ' 未获允许在本群使用队员。' : '申请已失效'
  const elements: CardPayload[] = [{ tag: 'markdown', content: text }]
  if (pending) {
    elements.push({
      tag: 'column_set', horizontal_spacing: '8px', flex_mode: 'stretch',
      columns: [['允许', 'approve', 'primary'], ['拒绝', 'deny', 'default']].map(([label, action, type]) => ({
        tag: 'column', width: 'weighted', weight: 1,
        elements: [{
          tag: 'button', width: 'fill', type, text: { tag: 'plain_text', content: label },
          behaviors: [{ type: 'callback', value: {
            kind: 'guest_request', requestId: payload.requestId, nonce: payload.nonce,
            expectedVersion: payload.version, action
          } }]
        }]
      }))
    })
  }
  return {
    schema: '2.0', config: { update_multi: true },
    header: { title: { tag: 'plain_text', content: '群成员申请' }, template: pending ? 'blue' : 'grey' },
    body: { elements }
  }
}
