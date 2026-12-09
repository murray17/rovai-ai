import { isThreadId } from '@contracts'
import type { NavigationPin, NavigationPreferencesSnapshot, NavigationProjectMove, NavigationThreadReadState } from '@contracts'
const MAX_PROJECT_PATH_LENGTH = 8_192
const PROJECT_KEY_PREFIX = 'directory:'

export const EMPTY_SNAPSHOT: NavigationPreferencesSnapshot = {
  schemaVersion: 9,
  pins: [],
  pinnedProjectOrder: [],
  threadReadStates: {}
}

function isSupportedVersion(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= EMPTY_SNAPSHOT.schemaVersion
}

export function sanitizeSnapshot(source: unknown): NavigationPreferencesSnapshot {
  if (!isRecord(source) || !isSupportedVersion(source.schemaVersion)) return structuredClone(EMPTY_SNAPSHOT)
  const version = source.schemaVersion
  const pins = sanitizePins(source)
  const threadReadStates = version >= 5 ? sanitizeThreadReadStates(source.threadReadStates) : {}
  const pinned = new Set(pins.filter(pin => pin.kind === 'project').map(pin => pin.targetKey))
  const pinnedProjectOrder = version >= 7 ? (sanitizeProjectOrder(source.pinnedProjectOrder) ?? []).filter(key => pinned.has(key)) : []
  return { schemaVersion: 9, pins, pinnedProjectOrder, threadReadStates }
}

export function sanitizePins(source: Record<string, unknown>): NavigationPin[] {
  if (
    !isSupportedVersion(source.schemaVersion)
    || !Array.isArray(source.pins)
  ) return []
  const seen = new Set<string>()
  const pins: NavigationPin[] = []
  for (const candidate of source.pins) {
    if (!isRecord(candidate)) continue
    const kind = candidate.kind
    const targetKey = candidate.targetKey
    if (
      (kind !== 'camp' && kind !== 'project')
      || typeof targetKey !== 'string'
      || (kind === 'camp'
        ? !isThreadId(targetKey)
        : !isProjectTargetKey(targetKey))
      || !isTimestamp(candidate.pinnedAt)
    ) continue
    const key = `${kind}:${targetKey}`
    if (seen.has(key)) continue
    seen.add(key)
    pins.push({
      kind,
      targetKey,
      pinnedAt: candidate.pinnedAt
    })
  }
  return pins.sort((left, right) =>
    left.pinnedAt.localeCompare(right.pinnedAt)
      || left.kind.localeCompare(right.kind)
      || left.targetKey.localeCompare(right.targetKey)
  )
}

export function sanitizeProjectOrder(source: unknown): string[] | null {
  if (source === null) return null
  if (!Array.isArray(source)) return null
  const seen = new Set<string>()
  const projectOrder: string[] = []
  for (const projectKey of source) {
    if (!isProjectTargetKey(projectKey) || seen.has(projectKey)) continue
    seen.add(projectKey)
    projectOrder.push(projectKey)
  }
  return projectOrder
}

export function isProjectTargetKey(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith(PROJECT_KEY_PREFIX)
    && isProjectPath(value.slice(PROJECT_KEY_PREFIX.length))
}

export function isTimestamp(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value))
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function isNavigationThreadReadState(value: unknown): value is NavigationThreadReadState {
  return isRecord(value) && typeof value.manualUnread === 'boolean'
    && Number.isSafeInteger(value.readThroughGlobalSequence)
    && (value.readThroughGlobalSequence as number) >= 0
}

export function sanitizeThreadReadStates(source: unknown): Record<string, NavigationThreadReadState> {
  if (!isRecord(source)) return {}
  return Object.fromEntries(Object.entries(source).flatMap(([id, state]) =>
    isThreadId(id) && isNavigationThreadReadState(state)
      ? [[id, { manualUnread: state.manualUnread, readThroughGlobalSequence: state.readThroughGlobalSequence }]]
      : []
  ))
}

export function isProjectPath(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > MAX_PROJECT_PATH_LENGTH || value.includes('\0')) return false
  const isPosixPath = value.startsWith('/')
  if (!isPosixPath && !/^[A-Za-z]:[\\/]/.test(value) && !value.startsWith('\\\\')) return false
  return !value.split(isPosixPath ? '/' : /[\\/]/).some(part => part === '.' || part === '..')
}

export function sourceMatchesSupportedSnapshot(source: unknown, snapshot: NavigationPreferencesSnapshot): boolean {
  if (!isRecord(source) || !isSupportedVersion(source.schemaVersion)) return false
  const version = source.schemaVersion
  // A stray folder pin does not prevent the remaining preferences from being edited.
  const pins = Array.isArray(source.pins) ? source.pins.filter(pin =>
    !isRecord(pin) || (pin.kind !== 'chat' || version < 8)
      && (pin.kind !== 'project' || isProjectTargetKey(pin.targetKey))) : source.pins
  const expected: Record<string, unknown> = { schemaVersion: version, pins: snapshot.pins }
  if (version >= 5) expected.threadReadStates = snapshot.threadReadStates
  if (version >= 7) {
    // Pins own membership. Stale or repeated display-order entries can be skipped on read.
    if (!Array.isArray(source.pinnedProjectOrder)) return false
    expected.pinnedProjectOrder = source.pinnedProjectOrder
  }
  const retired = version < 9
    ? new Set(['removedProjects', 'projectOrder', 'projectNames', 'registeredProjects', 'legacyProjectsSynced', 'chatReadStates'])
    : new Set<string>()
  return Object.keys(source).every(key => key in expected || retired.has(key))
    && Object.entries(expected).every(([key, value]) => JSON.stringify(key === 'pins' ? pins : source[key]) === JSON.stringify(value))
}

export function orderedPinnedProjects(pins: readonly NavigationPin[], order: readonly string[]): string[] {
  const pinned = new Set(pins.filter(pin => pin.kind === 'project').map(pin => pin.targetKey))
  return [...new Set([...order.filter(key => pinned.has(key)), ...pinned])]
}

export function moveProjectKey(order: string[], move: NavigationProjectMove): string[] {
  const { projectKey, beforeProjectKey } = move
  const from = order.indexOf(projectKey)
  if (from < 0 || beforeProjectKey === projectKey || (order[from + 1] ?? null) === beforeProjectKey
    || (beforeProjectKey !== null && !order.includes(beforeProjectKey))) return order
  const next = order.filter(key => key !== projectKey)
  next.splice(beforeProjectKey === null ? next.length : next.indexOf(beforeProjectKey), 0, projectKey)
  return next
}

export function moveNavigationProject(snapshot: NavigationPreferencesSnapshot, move: NavigationProjectMove): NavigationPreferencesSnapshot {
  if (move?.section !== 'pinned' || !isProjectTargetKey(move.projectKey)
    || (move.beforeProjectKey !== null && !isProjectTargetKey(move.beforeProjectKey))) return snapshot
  const base = orderedPinnedProjects(snapshot.pins, snapshot.pinnedProjectOrder)
  const order = moveProjectKey(base, move)
  return order === base ? snapshot : { ...snapshot, pinnedProjectOrder: order }
}

export function withoutNavigationPins(
  current: NavigationPin[],
  removed: Pick<NavigationPin, 'kind' | 'targetKey'>[]
): NavigationPin[] {
  const keys = new Set(removed.map(pin => `${pin.kind}:${pin.targetKey}`))
  return current.filter(pin => !keys.has(`${pin.kind}:${pin.targetKey}`))
}
