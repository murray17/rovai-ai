import type { HostWebStartInput, HostWebStatus, RemoteAccessPreferences, RemoteAccessRecovery, SupervisorSnapshot } from '@contracts'

type Started = HostWebStatus & { administratorToken: string }
type Controls = {
  preferences(): RemoteAccessPreferences
  prepare(): Promise<unknown>
  start(input: HostWebStartInput): Promise<Started>
  stop(): Promise<HostWebStatus>
  status(): Promise<HostWebStatus>
  changed(): void
}

/** The Desktop session survives a Core restart. Only confirmed bindings belong to it. */
export class DesktopRemoteAccess {
  #lastReady: number | null = null
  #generation: number | null = null
  #closeRevision = 0
  #listener: HostWebStartInput | null = null
  #tail: Promise<unknown> = Promise.resolve()
  #recovery: RemoteAccessRecovery | null = null

  constructor(private readonly controls: Controls) {}

  describe<T extends HostWebStatus>(status: T) {
    return { ...status, remoteAccess: this.controls.preferences(), recovery: this.#recovery }
  }

  observe({ generation, fullCoreState }: Pick<SupervisorSnapshot, 'generation' | 'fullCoreState'>): void {
    if (fullCoreState !== 'ready') {
      this.#generation = null
      return
    }
    this.#generation = generation
    if (generation === this.#lastReady) return
    const first = this.#lastReady === null
    this.#lastReady = generation
    this.#tail = Promise.resolve()
    let input = this.#listener
    if (first) {
      const { autoStart, port } = this.controls.preferences()
      input = autoStart ? { listen: `0.0.0.0:${port}`, allowInsecureLan: true } : null
    }
    if (!input) { this.#setRecovery(null); return }
    const target = input
    const recovery: RemoteAccessRecovery = { trigger: first ? 'startup' : 'core', listen: target.listen, error: null }
    const revision = this.#closeRevision
    this.#setRecovery(recovery)
    void this.#enqueue(async () => {
      try {
        await this.#start(target, generation, revision)
      } catch (error) {
        if (this.#current(generation, revision) && this.#recovery === recovery) {
          this.#listener = null
          this.#setRecovery({ ...recovery, error: error instanceof Error ? error.message : String(error) })
        }
      }
    })
  }

  start(input: HostWebStartInput): Promise<Started> {
    const generation = this.#generation
    const revision = this.#closeRevision
    return this.#enqueue(() => this.#start(input, generation, revision))
  }

  stop(): Promise<HostWebStatus> {
    const generation = this.#generation
    this.#closeRevision++
    this.#listener = null
    this.#setRecovery(null)
    return this.#enqueue(() => {
      if (generation === null || this.#generation !== generation) throw new Error('Core is unavailable')
      return this.controls.stop()
    })
  }

  async #start(input: HostWebStartInput, generation: number | null, revision: number): Promise<Started> {
    const current = () => this.#current(generation, revision)
    if (!current()) throw new Error('Remote access request superseded')
    await this.controls.prepare()
    if (!current()) throw new Error('Remote access request superseded')
    try {
      const started = await this.controls.start(input)
      if (!current()) throw new Error('Remote access request superseded')
      if (started.enabled && started.listen) this.#listener = { ...input, listen: started.listen }
      this.#setRecovery(null)
      return started
    } catch (error) {
      // A lost reply may follow a successful bind. Read once before reporting failure.
      if (current()) {
        const status = await this.controls.status().catch(() => null)
        if (current() && status?.enabled && status.listen === input.listen) {
          this.#listener = { ...input, listen: status.listen }
          this.#setRecovery(null)
        }
      }
      throw error
    }
  }

  #current(generation: number | null, revision: number): boolean {
    return generation !== null && generation === this.#generation && revision === this.#closeRevision
  }

  #enqueue<T>(action: () => Promise<T>): Promise<T> {
    const result = this.#tail.then(action)
    this.#tail = result.catch(() => undefined)
    return result
  }

  #setRecovery(value: RemoteAccessRecovery | null): void {
    if (this.#recovery === value) return
    this.#recovery = value
    this.controls.changed()
  }
}
