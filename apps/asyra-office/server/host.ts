import { randomUUID } from 'node:crypto'
import type { Receipt, Run, Snapshot, Target } from '../src/work/contracts'
import { targetOf } from '../src/work/contracts'
import { connect, SourceRejection } from './connection'
import type { Journal } from './journal'
import { projectRuns } from './projection'
import { loaded, readRun, usage, digest } from './source'

interface Options {
  port: number
  allowed: () => boolean
  labId: string | null
  history: () => Journal
  dial?: typeof connect
}
export class Refused extends Error {}

export function createHost(options: Options) {
  const { port, labId, allowed, history, dial = connect } = options
  const source = port ? 'Codex - 127.0.0.1:' + port : null
  const tokens = new Map<string, { turn: string; value: number }>()
  let channel: Awaited<ReturnType<typeof connect>> | undefined
  let projection = projectRuns(randomUUID())
  let db: Journal | undefined
  let disposed = false
  let busy: Promise<unknown> = Promise.resolve()
  let reading: Promise<Snapshot> | undefined
  const issued = new Map<string, { revision: string; at: number }>()

  function serialize<T>(fn: () => Promise<T>) {
    const next = busy.then(fn)

    busy = next.catch(() => undefined)

    return next
  }

  async function session() {
    if (disposed || !source) {
      throw Error('Offline')
    }

    if (!channel || channel.closed) {
      projection = projectRuns(randomUUID())
      tokens.clear()
      issued.clear()
      channel = await dial(port, (packet) => {
        const entry = usage(packet)

        if (entry) {
          tokens.set(entry.thread, entry)
        }
      })
    }

    return channel.request
  }

  function journal() {
    db ??= history()

    return db
  }

  async function read(thread: string) {
    if (!channel || channel.closed) {
      throw Error('Source lost')
    }

    const input = await readRun(channel.request, thread)

    if (!input) {
      return null
    }

    const count = tokens.get(thread)

    return projection.project(
      input,
      Date.now(),
      count?.turn === input.turn ? count.value : null
    )
  }

  function reconcile(log: Receipt[], runs: Run[]) {
    for (const receipt of log) {
      if (!['pending', 'unknown', 'acknowledged'].includes(receipt.outcome)) {
        continue
      }

      const run = runs.find((row) => row.thread === receipt.thread)
      const attempt = run?.attempts.find((row) => row.id === receipt.turn)
      let outcome: Receipt['outcome'] = receipt.outcome

      if (attempt?.status === 'interrupted') {
        outcome = 'verified'
      } else if (
        attempt?.status === 'failed' ||
        attempt?.status === 'completed'
      ) {
        outcome = 'finished'
      } else if (receipt.outcome === 'pending') {
        outcome = 'unknown'
      }

      if (outcome === receipt.outcome) {
        continue
      }

      journal().save(receipt, {
        ...receipt,
        outcome,
        checked: Date.now(),
        after: attempt?.status ?? null,
        evidence: attempt ? digest(attempt) : null
      })
    }
  }

  async function collect(): Promise<Snapshot> {
    const state: Snapshot = {
      source,
      labId,
      connected: false,
      allowed: false,
      checked: Date.now(),
      runs: [],
      history: [],
      partial: false,
      storage: true
    }

    if (!source) {
      return state
    }

    const seen = new Set<string>()

    try {
      const { ids, partial } = await loaded(await session())

      state.partial = partial
      for (let offset = 0; offset < ids.length; offset += 6) {
        const rows = await Promise.allSettled(
          ids.slice(offset, offset + 6).map(read)
        )

        if (channel?.closed) {
          throw Error('Source lost')
        }

        for (const row of rows) {
          if (row.status === 'rejected') {
            state.partial = true
          } else if (row.value) {
            seen.add(row.value.thread)
            state.runs.push(row.value)
          }
        }
      }

      state.connected = true
      state.checked = Date.now()
      projection.retain(seen)
      for (const thread of tokens.keys()) {
        if (!seen.has(thread)) {
          tokens.delete(thread)
        }
      }
    } catch {
      channel?.close()
      state.runs = []
    }

    issued.clear()
    try {
      state.history = journal().list()
      reconcile(state.history, state.runs)
      state.history = journal().list()
      state.allowed = allowed() && state.connected
      if (state.allowed) {
        for (const run of state.runs) {
          if (run.active) {
            issued.set(run.thread, {
              at: state.checked,
              revision: run.revision
            })
          }
        }
      }
    } catch {
      state.storage = false
    }

    return state
  }

  async function interrupt(target: Target) {
    const proposed = issued.get(target.thread)

    if (
      !proposed ||
      proposed.revision !== target.revision ||
      Date.now() - proposed.at > 15000 ||
      !allowed() ||
      !channel ||
      channel.closed
    ) {
      throw new Refused()
    }

    const client = channel
    const run = await read(target.thread)

    if (
      !run?.active ||
      run.revision !== target.revision ||
      run.turn !== target.turn ||
      !allowed() ||
      client.closed ||
      client !== channel ||
      disposed
    ) {
      throw new Refused()
    }

    const log = journal()
    const receipt = log.begin(targetOf(run))

    if (!receipt) {
      throw new Refused()
    }

    issued.delete(target.thread)
    let outcome: Receipt['outcome']

    try {
      await client.request('turn/interrupt', {
        threadId: run.thread,
        turnId: run.turn
      })
      outcome = 'acknowledged'
    } catch (error) {
      outcome = error instanceof SourceRejection ? 'rejected' : 'unknown'
    }

    log.save(receipt, { ...receipt, outcome })

    return collect()
  }

  return {
    snapshot() {
      reading ??= serialize(collect).finally(() => {
        reading = undefined
      })

      return reading
    },

    interrupt: (target: Target) => serialize(() => interrupt(target)),

    async close() {
      disposed = true
      channel?.close()
      await busy
      channel?.close()
      db?.close()
    }
  }
}
