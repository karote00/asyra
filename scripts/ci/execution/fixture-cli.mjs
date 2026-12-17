import { fileURLToPath, URL } from 'node:url'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'

export async function fixtureCli({
  file,
  args,
  cwd,
  grants,
  preload,
  execute
}) {
  const harness = [
    'process-client',
    'exchange',
    ...(preload === 'evaluation-preload' ? ['node-probes'] : []),
    preload
  ].map((n) => fileURLToPath(new URL(n + '.mjs', import.meta.url)))
  const child = spawn(
    file,
    [
      '--permission',
      ...grants,
      ...harness.map((f) => '--allow-fs-read=' + f),
      '--import',
      harness.at(-1),
      ...args
    ],
    {
      cwd,
      env: { LANG: 'C', TZ: 'UTC' },
      stdio: ['ignore', 'pipe', 'pipe', 'ignore', 'pipe']
    }
  )
  const actions = []
  const channel = child.stdio[4]
  let failure

  createInterface({ input: channel }).on('line', (line) => {
    try {
      const response = execute(JSON.parse(line))

      actions.push(...response.event.actions)
      channel.write(JSON.stringify(response) + '\n')
    } catch (error) {
      failure = error
      child.kill('SIGKILL')
    }
  })
  let stdout = '',
    stderr = ''

  child.stdout.setEncoding('utf8').on('data', (s) => {
    stdout += s
  })
  child.stderr.setEncoding('utf8').on('data', (s) => {
    stderr += s
  })
  const result = await new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('close', (status, signal) =>
      resolve({ pid: child.pid, status, signal, stdout, stderr })
    )
  })

  if (failure) {
    throw failure
  }

  return { result, actions }
}
