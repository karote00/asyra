import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, it, vi } from 'vitest'
import { checkLocalAiProvider } from '../local-ai-provider'

const { spawn } = vi.hoisted(() => ({ spawn: vi.fn() }))

vi.mock('node:child_process', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:child_process')>()

  return { ...actual, spawn, default: { ...actual, spawn } }
})

interface Packet {
  result?: unknown
  id?: number
  method: string
  params: Record<string, unknown>
}

it('checks installed native registration without inference', async () => {
  const directory = resolve('tmp/native-registration')

  mkdirSync(directory, { recursive: true })
  const nativeHome = mkdtempSync(resolve(directory, 'home-'))
  const native =
    await vi.importActual<typeof import('node:child_process')>(
      'node:child_process'
    )
  const children: import('node:child_process').ChildProcess[] = []
  const requests: Packet[] = []
  const notifications: string[] = []
  let diagnostics = ''
  let nativeIsolation: unknown

  spawn.mockImplementation((...args: Parameters<typeof native.spawn>) => {
    const child = native.spawn(
      args[0],
      [
        '-c',
        'features.hooks=true',
        '-c',
        'features.multi_agent_v2=true',
        '-c',
        'notify=["missing-notification-probe"]',
        ...(args[1] as string[]),
        '-c',
        'mcp_servers.startup_probe.command="missing-startup-probe"',
        '-c',
        'mcp_servers.startup_probe.enabled=true'
      ],
      { ...args[2], env: { ...process.env, CODEX_HOME: nativeHome } }
    )

    if (!child.stdin || !child.stdout) {
      throw new Error('Missing native protocol pipes')
    }

    child.stderr?.on('data', (chunk) => {
      diagnostics = (diagnostics + String(chunk)).slice(-4096)
    })

    const stdin = child.stdin
    const stdout = child.stdout
    const write = stdin.write.bind(stdin)

    stdin.write = ((chunk: string, ...rest: unknown[]) => {
      const packet = JSON.parse(String(chunk))

      requests.push(packet)
      // Registration isolation does not consume personal login credentials.
      // Account rejection is covered by the provider's separate admission tests.
      if (packet.method === 'account/read') {
        queueMicrotask(() =>
          stdout.emit(
            'data',
            Buffer.from(
              JSON.stringify({
                id: packet.id,
                result: { account: { type: 'chatgpt' } }
              }) + '\n'
            )
          )
        )

        return true
      }

      return write(chunk, ...(rest as []))
    }) as typeof stdin.write
    let buffer = ''

    stdout.on('data', (chunk: Buffer) => {
      buffer += chunk.toString()
      let index: number

      while ((index = buffer.indexOf('\n')) >= 0) {
        const packet = JSON.parse(buffer.slice(0, index))

        buffer = buffer.slice(index + 1)
        const request = requests.find(({ id }) => id === packet.id)

        if (packet.id !== undefined && request?.method === 'config/read') {
          const config = packet.result?.config

          nativeIsolation = {
            hooksDisabled: config?.features?.hooks === false,
            agentsDisabled: config?.features?.multi_agent === false,
            agentV2Disabled: config?.features?.multi_agent_v2 === false,
            notifyDisabled:
              Array.isArray(config?.notify) && config.notify.length === 0
          }
        }

        if (packet.method === 'mcpServer/startupStatus/updated') {
          notifications.push(packet.params.name)
        }
      }
    })
    children.push(child)

    return child
  })
  try {
    const executable = process.env.LOCAL_AI_PROTOCOL_EXECUTABLE

    if (!executable) {
      throw new Error('Missing native registration probe configuration')
    }

    await checkLocalAiProvider({
      model: 'gpt-6-astra',
      executable,
      signal: AbortSignal.timeout(30_000)
    }).catch((error: Error) => {
      throw new Error(
        `${error.message}\nNative diagnostics: ${diagnostics}\nRequests: ${requests.map((packet) => packet.method).join(', ')}`,
        { cause: error }
      )
    })
    expect(requests.some(({ method }) => method === 'turn/start')).toBe(false)
    const config = requests.find(({ method }) => method === 'thread/start')
      ?.params.config as Record<string, unknown>

    expect(config.mcp_servers).toMatchObject({
      startup_probe: { enabled: false }
    })
    expect(
      Object.values(
        config.mcp_servers as Record<string, { enabled: boolean }>
      ).every(({ enabled }) => enabled === false)
    ).toBe(true)
    expect(nativeIsolation).toEqual({
      hooksDisabled: true,
      agentsDisabled: true,
      agentV2Disabled: true,
      notifyDisabled: true
    })
    expect(notifications).toEqual([])
    expect(children).toHaveLength(1)
    expect(
      children[0].exitCode !== null || children[0].signalCode !== null
    ).toBe(true)
  } finally {
    for (const child of children) {
      if (child.exitCode === null && child.signalCode === null) {
        child.kill('SIGKILL')
      }
    }

    rmSync(nativeHome, { recursive: true, force: true })
  }
})
