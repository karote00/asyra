import process from 'node:process'
import type { IncomingMessage } from 'node:http'
import type { Plugin } from 'vite'
import { operationsEndpoint, type Target } from '../src/work/contracts'
import { Refused } from './host'
import { manageSessions, sessionFactory } from './sessions'

export function authorized(req: IncomingMessage, origin: string) {
  return (
    req.method === 'POST' &&
    req.headers.origin === origin &&
    req.headers.host === new URL(origin).host &&
    req.headers['content-type'] === 'application/json' &&
    req.headers['x-office'] === 'operations' &&
    ['::1', '127.0.0.1', '::ffff:127.0.0.1'].includes(
      req.socket.remoteAddress ?? ''
    )
  )
}

async function intent(req: IncomingMessage): Promise<Target | string | null> {
  let raw = ''

  for await (const chunk of req) {
    raw += chunk
    if (raw.length > 1024) {
      throw new Refused()
    }
  }

  const body = JSON.parse(raw)

  if (body.operation === 'read') {
    return null
  }

  if (body.operation === 'resetLab' && typeof body.labId === 'string') {
    return body.labId
  }

  const { thread, turn, revision } = body

  if (
    body.operation !== 'interrupt' ||
    ![thread, turn, revision].every(
      (value) => typeof value === 'string' && value.length > 0
    )
  ) {
    throw new Refused()
  }

  return { thread, turn, revision }
}

export function operationsPlugin(origin: string): Plugin {
  let sessions: ReturnType<typeof manageSessions> | undefined

  return {
    name: 'office-operations',

    async closeBundle() {
      await sessions?.close()
    },

    configureServer(server) {
      const port = Number(process.env.OFFICE_CODEX_PORT || 0)

      if (!Number.isInteger(port) || port < 0 || port > 65535) {
        throw Error('Invalid OFFICE_CODEX_PORT')
      }

      const lab = process.env.OFFICE_LAB === '1'

      const allowed = () => process.env.OFFICE_ALLOW_INTERRUPT === '1'

      const host = manageSessions(
        sessionFactory(server.config.root, port, lab, allowed),
        allowed
      )

      sessions = host
      server.middlewares.use(operationsEndpoint, async (req, res) => {
        res.setHeader('Cache-Control', 'no-store')
        res.setHeader('Content-Type', 'application/json')
        if (!authorized(req, origin)) {
          res.statusCode = 403
          res.end('{}')

          return
        }

        try {
          const target = await intent(req)

          if (typeof target === 'string') {
            res.end(JSON.stringify(await host.reset(target)))

            return
          }

          res.end(
            JSON.stringify(
              await (target ? host.interrupt(target) : host.read())
            )
          )
        } catch (error) {
          res.statusCode = error instanceof Refused ? 409 : 503
          if (error instanceof SyntaxError) {
            res.statusCode = 400
          }

          res.end('{}')
        }
      })
    }
  }
}
