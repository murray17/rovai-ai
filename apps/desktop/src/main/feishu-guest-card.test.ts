import { createHash } from 'node:crypto'
import type { LarkChannel } from '@larksuiteoapi/node-sdk'
import { expect, it, vi } from 'vitest'
import { guestAction, guestCard, guestCardOwner, guestDisplayName } from './feishu-guest-card'

const payload = { operation: 'send', requestId: 'g', version: 1, nonce: 'n', applicantOpenId: 'ou_member' }

it('shows exactly one invitation and two buttons, and drops actions on either terminal update', () => {
  const card = guestCard(payload, 'ou_owner')
  const elements = (card.body as { elements: Array<Record<string, unknown>> }).elements
  expect(elements).toHaveLength(2)
  expect(elements[0].content).toBe('<at id="ou_owner"></at> <at id="ou_member"></at> 想在本群使用队员。')
  const actions = (elements[1].columns as Array<{ elements: Array<{ behaviors: Array<{ value: unknown }> }> }>)
    .map(column => guestAction(column.elements[0].behaviors[0].value))
  expect(actions.map(a => a?.action)).toEqual(['approve', 'deny'])
  for (const state of ['denied', 'expired']) {
    const updated = JSON.stringify(guestCard({ ...payload, operation: 'update', state }))
    expect(updated).not.toContain('button')
    expect(updated).toContain(state === 'expired' ? '申请已失效' : '未获允许')
  }
})

it('uses the same App owner digest and stops reading member pages on the match', async () => {
  const get = vi.fn().mockResolvedValueOnce({ data: { items: [], has_more: true, page_token: 'p2' } })
    .mockResolvedValueOnce({ data: { items: [{ member_id: 'ou_member', name: '林晓' }], has_more: true, page_token: 'p3' } })
    .mockRejectedValueOnce(new Error('unavailable'))
  const app = vi.fn(async () => ({ data: { app: { creator_id: 'ou_owner', app_id: 'cli' } } }))
  const channel = { rawClient: { im: { v1: { chatMembers: { get } } }, application: { v6: { application: { get: app } } } } } as unknown as LarkChannel
  const ownerDigest = 'sha256:' + createHash('sha256').update('feishu-open\0ou_owner').digest('hex')
  await expect(guestCardOwner(channel, 'feishu', 'cli', { ownerDigest })).resolves.toBe('ou_owner')
  await expect(guestCardOwner(channel, 'lark', 'cli', { ownerDigest })).rejects.toThrow('owner_mismatch')
  expect(await guestDisplayName(channel, 'chat', 'ou_member')).toBe('林晓')
  expect(get).toHaveBeenCalledTimes(2)
  expect(get.mock.calls[1][0].params).toMatchObject({ member_id_type: 'open_id', page_token: 'p2' })
  expect(await guestDisplayName(channel, 'chat', 'ou_member')).toBe('群成员')
})
