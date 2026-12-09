import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSavedCopies, revealSavedCopy } from './attachment-saved-copies'

describe('saved attachment copies', () => {
  let root: string
  let destination: string

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'rovai-attachment-saved-'))
    destination = join(root, 'renamed.md')
    await writeFile(destination, 'saved copy')
  })

  afterEach(async () => {
    await rm(root, { recursive: true, force: true })
  })

  it('refreshes order on repeated saves, evicts at 64 and leaves the files on disk', async () => {
    const copies = createSavedCopies().forWindow(1)
    for (let index = 0; index < 64; index++) copies.remember(String(index), destination)
    const replacement = join(root, 'another-location.md')
    await writeFile(replacement, 'newer copy')
    copies.remember('0', replacement)
    expect(copies.get('1')?.path).toBe(destination)
    expect(copies.get('0')?.path).toBe(replacement)

    const show = vi.fn()
    await expect(revealSavedCopy(copies, '1', show)).resolves.toEqual({ revealed: true, error: null })
    expect(show).toHaveBeenCalledExactlyOnceWith(destination)
    copies.remember('64', replacement)
    expect(copies.get('1')).toBeUndefined()
    expect(copies.get('0')?.path).toBe(replacement)
    expect(await readFile(destination, 'utf8')).toBe('saved copy')
  })

  it('scopes records to their window and rejects a save that finishes after clearing', async () => {
    const store = createSavedCopies()
    const first = store.forWindow(1)
    const second = store.forWindow(2)
    first.remember('file', destination)
    expect(second.get('file')).toBeUndefined()
    second.remember('file', destination)
    const show = vi.fn()
    const pending = revealSavedCopy(first, 'file', show)
    store.clear(1)
    first.remember('late', destination)
    expect(first.get('late')).toBeUndefined()
    expect(store.forWindow(1).get('file')).toBeUndefined()
    expect(second.get('file')?.path).toBe(destination)
    await expect(pending).resolves.toEqual({ revealed: false, error: 'no_record' })
    expect(show).not.toHaveBeenCalled()
  })

  it('distinguishes no record, a moved file and a broken parent path', async () => {
    const copies = createSavedCopies().forWindow(1)
    const show = vi.fn()
    await expect(revealSavedCopy(copies, 'file', show)).resolves.toEqual({ revealed: false, error: 'no_record' })
    copies.remember('file', destination)
    await rm(destination)
    await expect(revealSavedCopy(copies, 'file', show)).resolves.toEqual({ revealed: false, error: 'missing' })
    expect(copies.get('file')).toBeUndefined()

    const parent = join(root, 'parent')
    await mkdir(parent)
    copies.remember('child', join(parent, 'child.md'))
    await rm(parent, { recursive: true })
    await writeFile(parent, 'now a file')
    await expect(revealSavedCopy(copies, 'child', show)).resolves.toEqual({ revealed: false, error: 'missing' })
    expect(copies.get('child')).toBeUndefined()
    expect(show).not.toHaveBeenCalled()
  })

  it('retains the copy when the shell or file inspection fails', async () => {
    const copies = createSavedCopies().forWindow(1)
    const show = vi.fn(() => { throw Object.assign(new Error('shell failed'), { code: 'ENOENT' }) })
    copies.remember('file', destination)
    await expect(revealSavedCopy(copies, 'file', show)).resolves.toEqual({ revealed: false, error: 'reveal_failed' })
    expect(copies.get('file')?.path).toBe(destination)

    const invalidPath = destination + '\0'
    copies.remember('file', invalidPath)
    await expect(revealSavedCopy(copies, 'file', show)).resolves.toEqual({ revealed: false, error: 'reveal_failed' })
    expect(copies.get('file')?.path).toBe(invalidPath)
    expect(show).toHaveBeenCalledTimes(1)
  })

  it('does not apply a missing result to a newer save of the same attachment', async () => {
    const copies = createSavedCopies().forWindow(1)
    copies.remember('file', join(root, 'moved.md'))
    const show = vi.fn()
    const pending = revealSavedCopy(copies, 'file', show)
    copies.remember('file', destination)
    await expect(pending).resolves.toEqual({ revealed: true, error: null })
    expect(show).toHaveBeenCalledExactlyOnceWith(destination)
    expect(copies.get('file')?.path).toBe(destination)
  })
})
