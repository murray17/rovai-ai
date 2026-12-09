import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  NavigationPreferencesStore,
  readNavigationPreferences
} from './navigation-preferences'

const cleanup: string[] = []
const CAMP_A = 'rvcamp_01h47kvsy5fk1shh6w1g60eec0'
const CAMP_B = 'rvcamp_01h47kvsy5fk1shh6w1g60eec1'

afterEach(async () => {
  await Promise.all(cleanup.splice(0).map((path) => rm(path, { recursive: true, force: true })))
})

describe('navigation preferences', () => {
  it('moves pinned folders independently and appends a re-pinned folder in pin-time order', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'rovai-project-pins-'))
    cleanup.push(directory)
    const file = join(directory, 'navigation.json')
    const store = NavigationPreferencesStore.defaults(file)
    const paths = ['/a', '/b', '/c']
    const keys = paths.map(path => `directory:${path}`)
    const [a, b, c] = keys
    const pins = keys.map((targetKey, i) => ({ kind: 'project' as const, targetKey, pinnedAt: `2026-10-01T00:00:0${i}Z` }))
    await store.replacePins(pins)
    const malformed = ['directory:relative', 'directory:' + 'r'.repeat(8_192)]
    const partial = JSON.stringify({ ...store.get(), pins: [...pins, ...malformed.map(targetKey => ({ ...pins[0], targetKey }))],
      pinnedProjectOrder: [null, a, {}, ...malformed, 'directory:/gone', a] })
    await writeFile(file, partial)
    const reloaded = await NavigationPreferencesStore.load(file)
    expect(reloaded.loadDegradation).toBeNull()
    expect(reloaded.get().pins).toEqual(pins)
    expect(reloaded.get().pinnedProjectOrder).toEqual([a])
    expect(await readFile(file, 'utf8')).toBe(partial)
    await store.moveProject({ section: 'pinned', projectKey: c, beforeProjectKey: a })
    expect((await NavigationPreferencesStore.load(file)).get()).toMatchObject({ pinnedProjectOrder: [c, a, b], pins })
    await store.replacePins(pins.slice(0, 2))
    await store.replacePins([...pins.slice(0, 2), { ...pins[2], pinnedAt: '2026-11-01T00:00:00Z' }])
    expect(store.get().pinnedProjectOrder).toEqual([a, b])
    await store.moveProject({ section: 'pinned', projectKey: c, beforeProjectKey: b })
    await store.removePins([{ kind: 'project', targetKey: a }])
    expect(store.get().pinnedProjectOrder).toEqual([c, b])
  })

  it('persists manual reminders, merges concurrent pin writes and keeps read boundaries monotonic', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'rovai-navigation-read-'))
    cleanup.push(directory)
    const path = join(directory, 'navigation.json')
    const store = NavigationPreferencesStore.defaults(path)
    await Promise.all([
      store.setThreadReadState(CAMP_A, { manualUnread: true, readThroughGlobalSequence: 20 }),
      store.replacePins([{ kind: 'camp', targetKey: CAMP_A, pinnedAt: '2026-10-01T00:00:00Z' }]),
      store.setThreadReadState(CAMP_B, { manualUnread: false, readThroughGlobalSequence: 12 })
    ])
    const restarted = await NavigationPreferencesStore.load(path)
    expect(restarted.loadDegradation).toBeNull()
    expect(restarted.get().threadReadStates[CAMP_A].manualUnread).toBe(true)
    expect(restarted.get().pins).toHaveLength(1)
    await restarted.setThreadReadState(CAMP_A, { manualUnread: false, readThroughGlobalSequence: 3 })
    expect(restarted.get().threadReadStates[CAMP_A]).toEqual({ manualUnread: false, readThroughGlobalSequence: 20 })
    await restarted.setThreadReadState(CAMP_B, null)
    expect(restarted.get().threadReadStates[CAMP_B]).toBeUndefined()
  })

  it('rejects invalid read state and retains the previous snapshot when saving fails', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'rovai-navigation-read-'))
    cleanup.push(directory)
    const path = join(directory, 'navigation.json')
    const store = NavigationPreferencesStore.defaults(path)
    for (const sequence of [-1, NaN, Infinity, 1.5]) {
      await expect(store.setThreadReadState(CAMP_A, { manualUnread: true, readThroughGlobalSequence: sequence })).rejects.toThrow()
    }
    await expect(store.setThreadReadState('invalid', { manualUnread: true, readThroughGlobalSequence: 0 })).rejects.toThrow()
    await mkdir(path)
    await expect(store.setThreadReadState(CAMP_A, { manualUnread: true, readThroughGlobalSequence: 0 })).rejects.toThrow()
    expect(store.get().threadReadStates).toEqual({})
    await rm(path, { recursive: true })
    await store.setThreadReadState(CAMP_A, { manualUnread: true, readThroughGlobalSequence: 0 })
    expect((await readNavigationPreferences(path)).threadReadStates[CAMP_A].manualUnread).toBe(true)
  })

  it('upgrades valid schema 3 without a degradation or rewriting the old file', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'rovai-project-name-'))
    cleanup.push(directory)
    const filePath = join(directory, 'navigation.json')
    const source = JSON.stringify({ schemaVersion: 3, pins: [], removedProjects: [], projectOrder: ['directory:/a/frontend'] })
    await writeFile(filePath, source)
    const store = await NavigationPreferencesStore.load(filePath)
    expect(store.loadDegradation).toBeNull()
    expect(store.get()).toEqual({ schemaVersion: 9, pinnedProjectOrder: [], pins: [], threadReadStates: {} })
    expect(await readFile(filePath, 'utf8')).toBe(source)
  })

  it('normalizes legacy pins in memory without overwriting the source file', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'rovai-navigation-preferences-'))
    cleanup.push(directory)
    const filePath = join(directory, 'navigation.json')
    const persisted = {
      schemaVersion: 1,
      pins: [
        { kind: 'project', targetKey: 'directory:/work/b', pinnedAt: '2026-07-30T12:00:00Z' },
        { kind: 'camp', targetKey: CAMP_A, pinnedAt: '2026-07-30T10:00:00Z' }
      ]
    }
    await writeFile(filePath, JSON.stringify(persisted))

    const snapshot = await readNavigationPreferences(filePath)

    expect(snapshot).toEqual({
      schemaVersion: 9, pinnedProjectOrder: [],
      threadReadStates: {},
      pins: [
        { kind: 'camp', targetKey: CAMP_A, pinnedAt: '2026-07-30T10:00:00Z' },
        { kind: 'project', targetKey: 'directory:/work/b', pinnedAt: '2026-07-30T12:00:00Z' }
      ]
    })
    expect(JSON.parse(await readFile(filePath, 'utf8'))).toEqual(persisted)
    const store = await NavigationPreferencesStore.load(filePath)
    expect(store.get()).toMatchObject(snapshot)
    expect(store.get().readError).toBeTruthy()
    expect(store.loadDegradation?.code).toBe('navigation_preferences_invalid')
  })

  it('cleans malformed records in memory and leaves recovery evidence untouched', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'rovai-navigation-preferences-'))
    cleanup.push(directory)
    const filePath = join(directory, 'navigation.json')
    const persisted = {
      schemaVersion: 3,
      pins: [
        { kind: 'camp', targetKey: CAMP_A, pinnedAt: '2026-07-30T10:00:00Z' },
        { kind: 'camp', targetKey: CAMP_A, pinnedAt: '2026-07-30T11:00:00Z' },
        { kind: 'project', targetKey: '', pinnedAt: 'invalid' }
      ],
      removedProjects: [
        { targetKey: 'quick-chat', removedAt: '2026-08-11T08:00:00Z' },
        { targetKey: 'directory:/work/a', removedAt: '2026-08-11T08:01:00Z' },
        { targetKey: 'directory:/work/a', removedAt: '2026-08-11T08:02:00Z' }
      ],
      projectOrder: [
        'directory:/work/b',
        'invalid',
        'directory:/work/b',
        'directory:/work/a'
      ]
    }
    await writeFile(filePath, JSON.stringify(persisted))

    const snapshot = await readNavigationPreferences(filePath)

    expect(snapshot.pins).toHaveLength(1)
    expect(JSON.parse(await readFile(filePath, 'utf8'))).toEqual(persisted)
    const store = await NavigationPreferencesStore.load(filePath)
    expect(store.loadDegradation?.code).toBe('navigation_preferences_invalid')
  })

})
