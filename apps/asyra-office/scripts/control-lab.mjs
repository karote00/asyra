import { createServer } from 'node:http'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { once } from 'node:events'
import process from 'node:process'
import {
  createNativeProviderConfig,
  startNativeProcess
} from '@asyra/ai-agent-runtime/node'
import { connect } from '../server/connection.ts'

// Two disposable native turns with an offline streaming endpoint. No model runs.
export async function openLab(root, failures = 0) {
  await mkdir(root, { recursive: true })
  const directory = await mkdtemp(join(root, 'lab-'))
  const reservation = createServer()

  reservation.listen(0, '127.0.0.1')
  await once(reservation, 'listening')
  const port = reservation.address().port

  reservation.close()
  await once(reservation, 'close')
  const env = {
    PATH: process.env.PATH,
    HOME: directory,
    CODEX_HOME: directory,
    TMPDIR: directory
  }
  const model = 'gpt-6-astra'
  const config = await createNativeProviderConfig({
    executable: 'codex',
    model,
    directory
  })
  let requests = 0
  const endpoint = createServer((req, res) => {
    req.resume()
    requests++
    if (requests <= failures) {
      res.writeHead(400, { 'content-type': 'application/json' })
      res.end(
        JSON.stringify({
          error: {
            type: 'invalid_request_error',
            message: 'Offline test failure'
          }
        })
      )

      return
    }

    res.writeHead(200, { 'content-type': 'text/event-stream' })
    const response = {
      id: 'local-' + requests,
      object: 'response',
      status: 'in_progress',
      output: []
    }

    res.write(
      'event: response.created\ndata: ' +
        JSON.stringify({ type: 'response.created', response }) +
        '\n\n'
    )
  })

  endpoint.listen(0, '127.0.0.1')
  await once(endpoint, 'listening')
  const settings = {
    model_provider: 'offline',
    project_doc_max_bytes: 0,
    'model_providers.offline.name': 'Offline',
    'model_providers.offline.base_url':
      'http://127.0.0.1:' + endpoint.address().port + '/v1',
    'model_providers.offline.wire_api': 'responses',
    'model_providers.offline.requires_openai_auth': false,
    'model_providers.offline.supports_websockets': false,
    'model_providers.offline.stream_idle_timeout_ms': 86400000,
    'model_providers.offline.request_max_retries': 0,
    'model_providers.offline.stream_max_retries': 0,
    'features.shell_tool': false,
    'features.unified_exec': false,
    'features.multi_agent': false,
    // A marketplace sync can outlive the server and keep writing to its temporary home.
    'features.plugins': false,
    'features.hooks': false,
    'features.memories': false,
    web_search: 'disabled'
  }
  const child = startNativeProcess(
    'codex',
    [
      'app-server',
      '--listen',
      'ws://127.0.0.1:' + port,
      ...config.arguments,
      ...Object.entries(settings).flatMap(([key, value]) => [
        '-c',
        key + '=' + JSON.stringify(value)
      ])
    ],
    { cwd: directory, env }
  )
  const closed = new Promise((resolve) => child.once('close', resolve))

  const terminate = () => child.kill()

  process.once('exit', terminate)
  child.once('error', () => endpoint.close())
  child.stderr.resume()
  child.stdout.resume()
  let owner

  const dispose = async () => {
    owner?.close()
    child.kill()
    endpoint.closeAllConnections()
    endpoint.close()
    await closed
    process.off('exit', terminate)
    await config.dispose()
    await rm(directory, { recursive: true, force: true })
  }

  try {
    const deadline = Date.now() + 15000

    while (!owner) {
      if (!child.pid || child.exitCode !== null || Date.now() > deadline) {
        throw Error('Offline server failed to start')
      }

      await delay(100)
      owner = await connect(port, () => undefined).catch(() => null)
    }

    for (const name of [
      'Review the release notes',
      'Check the project timeline'
    ]) {
      const { thread } = await owner.request('thread/start', {
        model,
        modelProvider: 'offline',
        ephemeral: false,
        environments: [],
        runtimeWorkspaceRoots: [],
        selectedCapabilityRoots: [],
        approvalPolicy: 'never',
        sandbox: 'read-only',
        baseInstructions: 'Wait for input.'
      })

      await owner.request('thread/name/set', { threadId: thread.id, name })

      const run = () =>
        owner.request('turn/start', {
          threadId: thread.id,
          input: [{ type: 'text', text: name, text_elements: [] }]
        })

      if (requests === 0) {
        for (let i = 0; i < failures; i++) {
          const { turn } = await run()

          while (true) {
            if (Date.now() > deadline) {
              throw Error('Failure evidence missing')
            }

            await delay(80)
            const { data } = await owner.request('thread/turns/list', {
              threadId: thread.id,
              limit: 1
            })

            if (data[0]?.id === turn.id && data[0].status === 'failed') {
              break
            }
          }
        }
      }

      await run()
    }

    while (requests < failures + 2) {
      if (owner.closed || Date.now() > deadline) {
        throw Error('Offline jobs failed to start')
      }

      await delay(40)
    }

    return {
      directory,
      port,
      dispose,
      pid: child.pid,

      get requests() {
        return requests
      }
    }
  } catch (error) {
    await dispose()
    throw error
  }
}
