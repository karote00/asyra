import process from 'node:process'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import type { IncomingMessage } from 'node:http'
import type { Plugin } from 'vite'
import { operationsEndpoint, type Target } from '../src/work/contracts'
import { createHost, Refused } from './host'
import { journal } from './journal'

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

async function intent(req: IncomingMessage): Promise<Target | null> {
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
  return {
    name: 'office-operations',

    configureServer(server) {
      const port = Number(process.env.OFFICE_CODEX_PORT || 0)

      if (!Number.isInteger(port) || port < 0 || port > 65535) {
        throw Error('Invalid OFFICE_CODEX_PORT')
      }

      const lab = process.env.OFFICE_LAB === '1'
      const host = createHost({
        port,
        lab,

        allowed: () => process.env.OFFICE_ALLOW_INTERRUPT === '1',

        history: () => {
          const directory = resolve(server.config.root, '.office-data')

          mkdirSync(directory, { recursive: true, mode: 0o700 })

          return journal(
            resolve(directory, 'history.sqlite'),
            (lab ? 'lab:' : 'local:') + port
          )
        }
      })

      server.httpServer?.once('close', () => void host.close())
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

          res.end(
            JSON.stringify(
              await (target ? host.interrupt(target) : host.snapshot())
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
