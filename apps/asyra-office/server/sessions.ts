import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { dirname, resolve } from 'node:path'
import { mkdirSync } from 'node:fs'
import type { Snapshot, Target } from '../src/work/contracts'
import { createHost, Refused } from './host'
import { journal } from './journal'

interface Session {
  labId: string | null
  snapshot: () => Promise<Snapshot>
  interrupt: (target: Target) => Promise<Snapshot>
  close: () => Promise<void>
}

export function sessionFactory(
  root: string,
  port: number,
  lab: boolean,
  allowed: () => boolean
) {
  if (lab && port) {
    throw Error('A disposable lab cannot use an external Codex port')
  }

  if (!lab) {
    return async () => ({
      ...createHost({
        port,
        labId: null,
        allowed,

        history: () => {
          const directory = resolve(root, '.office-data')

          mkdirSync(directory, { recursive: true, mode: 0o700 })

          return journal(resolve(directory, 'history.sqlite'), 'local:' + port)
        }
      }),
      labId: null
    })
  }

  const common = execFileSync(
    'git',
    ['rev-parse', '--path-format=absolute', '--git-common-dir'],
    { cwd: root, encoding: 'utf8' }
  ).trim()
  const directory = resolve(dirname(common), 'tmp', 'office-direct-control')

  return async () => {
    const { openLab } = await import('../scripts/control-lab.mjs')
    const instance = await openLab(directory, 3)
    const labId = randomUUID()
    const host = createHost({
      port: instance.port,
      labId,
      allowed,

      history: () =>
        journal(resolve(instance.directory, 'history.sqlite'), labId)
    })

    const close = async () => {
      try {
        await host.close()
      } finally {
        await instance.dispose()
      }
    }

    try {
      const state = await host.snapshot()

      if (
        !state.storage ||
        state.runs.length !== 2 ||
        !state.runs.every((run) => run.active) ||
        state.runs.filter((run) => run.repeated).length !== 1
      ) {
        throw Error('Lab not ready')
      }

      return { ...host, labId, close }
    } catch (error) {
      await close()
      throw error
    }
  }
}

// Keep a turn confirmation and a lab swap from crossing in flight.
export function manageSessions(
  open: () => Promise<Session>,
  allowed: () => boolean
) {
  let current: Session | undefined
  let pending: Promise<unknown> = Promise.resolve()
  let closing = false
  let reading: Promise<Snapshot> | undefined

  function schedule(action: () => Promise<Snapshot>) {
    const task = pending.then(() => {
      if (closing) {
        throw new Refused()
      }

      return action()
    })

    pending = task.catch(() => undefined)

    return task
  }

  return {
    read() {
      reading ??= schedule(async () => {
        current ??= await open()

        return current.snapshot()
      }).finally(() => {
        reading = undefined
      })

      return reading
    },

    interrupt(target: Target) {
      return schedule(async () => {
        if (!current) {
          throw new Refused()
        }

        return current.interrupt(target)
      })
    },

    reset(labId: string) {
      return schedule(async () => {
        if (!current?.labId || labId !== current.labId || !allowed()) {
          throw new Refused()
        }

        const previous = current
        const next = await open()

        current = next
        await previous.close()

        return next.snapshot()
      })
    },

    async close() {
      closing = true
      await pending
      const previous = current

      current = undefined
      await previous?.close()
    }
  }
}
