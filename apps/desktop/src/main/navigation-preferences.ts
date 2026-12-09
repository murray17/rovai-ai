import { isThreadId } from '@contracts'
import { EMPTY_SNAPSHOT, sanitizeSnapshot, isNavigationThreadReadState, moveNavigationProject, sourceMatchesSupportedSnapshot, withoutNavigationPins } from '../shared/navigation-preferences-model'
import { readFile } from 'node:fs/promises'
import type {
  NavigationPin,
  NavigationPreferencesSnapshot,
  NavigationProjectMove,
  NavigationThreadReadState,
  StructuredError
} from '@contracts'
import { writePrivateJson } from './general-preferences'
export async function readNavigationPreferences(
  filePath: string
): Promise<NavigationPreferencesSnapshot> {
  return (await readNavigationPreferencesResult(filePath)).snapshot
}

async function readNavigationPreferencesResult(filePath: string): Promise<{
  snapshot: NavigationPreferencesSnapshot
  degradation: StructuredError | null
}> {
  let source: unknown
  try {
    source = JSON.parse(await readFile(filePath, 'utf8')) as unknown
  } catch (error) {
    return {
      snapshot: structuredClone(EMPTY_SNAPSHOT),
      degradation: isMissingPathError(error)
        ? null
        : navigationDegradation(
            'navigation_preferences_unreadable',
            'Navigation preferences could not be read; in-memory defaults are active and the original file was not changed.'
          )
    }
  }

  const snapshot = sanitizeSnapshot(source)
  const changed = !sourceMatchesSupportedSnapshot(source, snapshot)
  return {
    snapshot,
    degradation: changed
      ? navigationDegradation(
          'navigation_preferences_invalid',
          'Navigation preferences required in-memory normalization; the original file was not changed.'
        )
      : null
  }
}

export class NavigationPreferencesStore {
  readonly #filePath: string
  #snapshot: NavigationPreferencesSnapshot
  loadDegradation: StructuredError | null
  #writeTail: Promise<void> = Promise.resolve()

  private constructor(
    filePath: string,
    snapshot: NavigationPreferencesSnapshot,
    loadDegradation: StructuredError | null = null
  ) {
    this.#filePath = filePath
    this.#snapshot = snapshot
    this.loadDegradation = loadDegradation
  }

  static async load(
    filePath: string
  ): Promise<NavigationPreferencesStore> {
    const result = await readNavigationPreferencesResult(filePath)
    return new NavigationPreferencesStore(
      filePath,
      result.snapshot,
      result.degradation
    )
  }

  static defaults(
    filePath: string
  ): NavigationPreferencesStore {
    return new NavigationPreferencesStore(filePath, structuredClone(EMPTY_SNAPSHOT))
  }

  get(): NavigationPreferencesSnapshot {
    return { ...structuredClone(this.#snapshot), ...(this.loadDegradation ? { readError: this.loadDegradation.message } : {}) }
  }

  reload(): Promise<NavigationPreferencesSnapshot> {
    return this.#enqueue(async () => this.get())
  }

  replacePins(pins: NavigationPin[]): Promise<NavigationPreferencesSnapshot> {
    return this.#enqueue(async () => {
      const next = sanitizeSnapshot({
        ...this.#snapshot,
        pins
      })
      await this.#commit(next)
      return this.get()
    })
  }

  removePins(pins: Pick<NavigationPin, 'kind' | 'targetKey'>[]): Promise<NavigationPreferencesSnapshot> {
    return this.#enqueue(async () => {
      await this.#commit(sanitizeSnapshot({
        ...this.#snapshot,
        pins: withoutNavigationPins(this.#snapshot.pins, pins)
      }))
      return this.get()
    })
  }

  moveProject(move: NavigationProjectMove, onChanged?: (snapshot: NavigationPreferencesSnapshot) => void): Promise<NavigationPreferencesSnapshot> {
    return this.#enqueue(async () => {
      const changed = await this.#commit(moveNavigationProject(this.#snapshot, move))
      const snapshot = this.get()
      if (changed) onChanged?.(snapshot)
      return snapshot
    })
  }

  setThreadReadState(threadId: string, state: NavigationThreadReadState | null): Promise<NavigationPreferencesSnapshot> {
    if (!isThreadId(threadId) || (state !== null && !isNavigationThreadReadState(state))) {
      return Promise.reject(new Error('Invalid Thread read state'))
    }
    return this.#enqueue(async () => {
      const threadReadStates = { ...this.#snapshot.threadReadStates }
      if (state === null) delete threadReadStates[threadId]
      else threadReadStates[threadId] = {
        manualUnread: state.manualUnread,
        readThroughGlobalSequence: Math.max(state.readThroughGlobalSequence,
          threadReadStates[threadId]?.readThroughGlobalSequence ?? 0)
      }
      await this.#commit({ ...this.#snapshot, threadReadStates })
      return this.get()
    })
  }

  async #commit(next: NavigationPreferencesSnapshot): Promise<boolean> {
    if (this.loadDegradation) throw new Error(this.loadDegradation.message)
    if (JSON.stringify(next) === JSON.stringify(this.#snapshot)) return false
    await writePrivateJson(this.#filePath, next)
    this.#snapshot = next
    return true
  }

  #enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const update = async (): Promise<T> => {
      const latest = await readNavigationPreferencesResult(this.#filePath)
      this.loadDegradation = latest.degradation
      if (!latest.degradation) this.#snapshot = latest.snapshot
      return operation()
    }
    const result = this.#writeTail.then(update, update)
    this.#writeTail = result.then(() => undefined, () => undefined)
    return result
  }
}

function navigationDegradation(code: string, message: string): StructuredError {
  return { code, message, retryable: true, details: {} }
}

function isMissingPathError(error: unknown): boolean {
  return error instanceof Error
    && 'code' in error
    && (error as NodeJS.ErrnoException).code === 'ENOENT'
}
