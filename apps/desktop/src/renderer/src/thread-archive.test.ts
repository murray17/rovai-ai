import type { ArchiveItem } from '@contracts'
import { expect, it } from 'vitest'
import { archiveView, normalizeArchiveText } from './thread-archive'

it('orders complete projects by their latest matching chat and keeps counts across filters', () => {
  const row = (threadId: string, projectKey: string, day: number | null, missionId: string | null = null): ArchiveItem => ({
    threadId, projectKey, title: 'Ｒｅｐｏｒｔ', missionId,
    lastMessageAt: day ? `2026-11-${day}T10:30:00Z` : null
  })
  const items = [row('f', 'P', null), row('b', 'Q', 14), row('c', 'P', 14), row('a', 'P', 14),
    row('d', 'S', null), row('mission-1', 'R', 19, 'm1'), row('other', 'Q', 13, 'm2')]
  const all = archiveView(items, 'chat', normalizeArchiveText('Report'), [])
  expect(all.groups.map(([key, rows]) => [key, rows.map(r => r.threadId)])).toEqual([
    ['P', ['a', 'c', 'f']], ['Q', ['b']], ['S', ['d']]
  ])
  expect(all.matchingCounts).toEqual({ chat: 5, mission: 2 })
  const landing = archiveView(items, 'chat', '', [], 'd')
  expect(landing.groups.map(([key]) => key)).toEqual(['S', 'P', 'Q'])
  expect(archiveView(items, 'chat', '', [], 'f').groups[0][1].map(row => row.threadId)).toEqual(['f', 'a', 'c'])
  expect(archiveView(items, 'chat', '', ['P'], 'd').groups).toEqual([all.groups[0]])
  const selected = archiveView(items, 'mission', 'mission-1', ['Q', 'R', 'empty'])
  expect(selected.matchingCounts).toEqual({ chat: 0, mission: 1 })
  expect(selected.projects.get('Q')).toBe(1)
  expect(selected.projects.get('empty')).toBe(0)
  expect(selected.projects.get('P')).toBe(0)
})

it('extracts a thread ID before normalization and keeps other links as ordinary archive text', () => {
  const threadId = 'rvcamp_01k87hrb9yfay8vvr14d2pf2db'
  const item = { threadId, title: '讨论', projectKey: 'P', missionId: null, lastMessageAt: null }
  const link = `rovai://thread/${threadId}`
  const matches = (input: string) => archiveView([item], 'chat', input, []).matchingCounts.chat
  for (const input of [threadId, link, ` [标题](${link}) `]) expect(matches(input)).toBe(1)
  for (const input of [`ROVAI://thread/${threadId}`, `${link} 备注`, 'rovai://mission/rvm_019abcde123470008000000000000001']) {
    expect(matches(input)).toBe(0)
    expect(archiveView([{ ...item, title: input }], 'chat', input, []).matchingCounts.chat).toBe(1)
  }
})
