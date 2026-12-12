import { spawn } from 'node:child_process'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '../..')
const clipboardScript = resolve(import.meta.dirname, 'acceptance-clipboard.swift')

export function runProcess(command, args, { input } = {}) {
  return new Promise((resolveRun, rejectRun) => {
    const child = spawn(command, args, {
      cwd: root,
      stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe']
    })
    const stdout = []
    const stderr = []
    child.stdout.on('data', (chunk) => stdout.push(chunk))
    child.stderr.on('data', (chunk) => stderr.push(String(chunk)))
    child.once('error', rejectRun)
    child.once('close', (code, signal) => {
      if (code === 0) resolveRun(Buffer.concat(stdout).toString('utf8'))
      else rejectRun(new Error(`${command} exited with ${code ?? signal}: ${stderr.join('')}`))
    })
    if (input !== undefined) child.stdin.end(input)
  })
}

async function pasteboard(restore) {
  const output = await runProcess('/usr/bin/xcrun', ['swift', clipboardScript], {
    input: restore && JSON.stringify(restore)
  })
  return JSON.parse(output)
}

export async function preserveClipboard(exchange = pasteboard) {
  const initial = await exchange()
  let saved = initial.items
  let ownedRevision = null
  let changed = false
  return {
    itemCount: initial.items.length,
    async readItems() { return (await exchange()).items },
    async write(expectedText, action) {
      const before = await exchange()
      // A user copy between two test actions becomes the new restore point.
      if (before.changeCount !== ownedRevision) saved = before.items
      try {
        return await action()
      } finally {
        const after = await exchange()
        if (after.changeCount !== before.changeCount) {
          changed = true
          const text = after.items.flat().find(item => item.type === 'public.utf8-plain-text')
          // Multiple revisions can include a user copy with the same plain text.
          ownedRevision = after.changeCount === before.changeCount + 1
            && text && Buffer.from(text.data, 'base64').toString('utf8') === expectedText
            ? after.changeCount : null
        }
      }
    },
    async restore() {
      if (!changed) return true
      if (ownedRevision === null) return false
      return exchange({ items: saved, changeCount: ownedRevision })
    }
  }
}
