import { spawn } from 'node:child_process'

export async function initializeGitFixture(cwd, { name, email, files = ['README.md'] }) {
  for (const args of [
    ['init', '-b', 'main'],
    ['config', 'user.name', name],
    ['config', 'user.email', email],
    ['add', '--', ...files],
    ['commit', '-m', 'fixture']
  ]) {
    await new Promise((resolve, reject) => {
      const child = spawn('git', args, { cwd, stdio: ['ignore', 'ignore', 'pipe'] })
      const stderr = []
      child.stderr.on('data', chunk => stderr.push(chunk))
      child.once('error', reject)
      child.once('close', (code, signal) => {
        if (code === 0) resolve()
        else reject(new Error(`git ${args[0]} failed (${code ?? signal}): ${Buffer.concat(stderr)}`))
      })
    })
  }
}
