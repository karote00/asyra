// @vitest-environment node
import { randomUUID } from 'node:crypto'
import type { IncomingMessage } from 'node:http'
import { it, expect, afterEach } from 'vitest'
import { createHost, Refused } from '../../../server/host'
import { journal } from '../../../server/journal'
import { authorized } from '../../../server/plugin'
import { projectRuns } from '../../../server/projection'
import { readRun } from '../../../server/source'
import { SourceRejection } from '../../../server/connection'
import { issue, targetOf } from '../contracts'

const hosts: ReturnType<typeof createHost>[] = []

afterEach(async () => {
  for (const host of hosts.splice(0)) {
    await host.close()
  }
})

function turn(status = 'inProgress', text = 'private input') {
  return {
    id: randomUUID(),
    status,
    startedAt: 10,
    completedAt: status === 'inProgress' ? null : 20,
    error:
      status === 'failed'
        ? { codexErrorInfo: 'badRequest', message: 'private detail' }
        : null,
    items: [{ type: 'userMessage', content: [{ type: 'text', text }] }]
  }
}

function fixture() {
  const thread = randomUUID()
  const sibling = randomUUID()
  const turns = [turn(), turn('failed'), turn('failed'), turn('failed')]
  const other = turn()
  const flags: string[] = []
  const options = {
    allowed: true,
    offline: false,
    result: 'interrupt',
    storage: true,
    failSave: false
  }
  const writes: object[] = []
  let calls = 0

  let event: (value: Record<string, unknown>) => void = () => undefined

  const request = async (method: string, params: object) => {
    calls++
    if (options.offline) {
      throw Error()
    }

    const { threadId } = params as { threadId: string }

    if (method === 'thread/loaded/list') {
      return { data: [thread, sibling] }
    }

    if (method === 'thread/read') {
      return {
        thread: {
          id: threadId,
          name: 'Same title',
          cwd: '/secret/test',
          status: { type: 'active', activeFlags: flags },
          updatedAt: 10
        }
      }
    }

    if (method === 'thread/turns/list') {
      return { data: threadId === thread ? turns : [other] }
    }

    if (method !== 'turn/interrupt') {
      throw Error('Unexpected dispatch')
    }

    writes.push(params)
    if (options.result === 'reject') {
      throw new SourceRejection()
    }

    if (options.result === 'lost') {
      throw Error('Offline')
    }

    if (options.result === 'interrupt') {
      turns[0].status = 'interrupted'
    }

    return {}
  }

  const log = journal(':memory:', 'test')

  const open = () => {
    const host = createHost({
      port: 123,
      labId: null,

      allowed: () => options.allowed,

      history: () => {
        if (!options.storage) {
          throw Error()
        }

        return {
          ...log,

          close: () => undefined,

          save: (...args) => {
            if (options.failSave) {
              throw Error()
            }

            log.save(...args)
          }
        }
      },

      dial: async (_, receive) => {
        event = receive

        return {
          request,
          closed: false,

          close: () => undefined
        }
      }
    })

    hosts.push(host)

    return host
  }

  return {
    thread,
    turns,
    flags,
    options,
    writes,
    open,
    request,

    usage: (totalTokens: number) =>
      event({
        method: 'thread/tokenUsage/updated',
        params: {
          threadId: thread,
          turnId: turns[0].id,
          tokenUsage: { total: { totalTokens } }
        }
      }),

    calls: () => calls
  }
}

it('coalesces a read burst, keeps titles separate and never sends private evidence to the browser', async () => {
  const f = fixture()
  const host = f.open()
  const [s] = await Promise.all(
    Array.from({ length: 100 }, () => host.snapshot())
  )

  expect(f.calls()).toBe(5)
  expect(s.runs.map(issue)).toEqual(['3 matching failures', null])
  expect(JSON.stringify(s)).not.toMatch(/private|secret/)
  expect(s.runs[0].tokens).toBeNull()
  f.usage(950)
  const next = await host.snapshot()

  expect(next.runs[0].tokens).toBe(950)
  expect(next.runs[1]).toBe(s.runs[1])
  f.turns[2] = turn('failed', 'different step')
  expect((await host.snapshot()).runs[0].repeated).toBe(false)
  f.turns[2] = turn('failed')
  f.turns[2].error = null
  expect((await host.snapshot()).runs[0].repeated).toBe(false)
})
it('checks authorization, membership, replacement, fresh evidence and storage before dispatch', async () => {
  const f = fixture()
  const host = f.open()
  const run = (await host.snapshot()).runs[0]

  f.options.allowed = false
  await expect(host.interrupt(run)).rejects.toThrow(Refused)
  f.options.allowed = true
  await expect(
    host.interrupt({ ...run, thread: randomUUID() })
  ).rejects.toThrow(Refused)
  f.flags.push('waitingOnApproval')
  await expect(host.interrupt(run)).rejects.toThrow(Refused)
  expect(issue((await host.snapshot()).runs[0])).toBe('Approval requested')
  f.turns[0] = turn()
  await expect(host.interrupt(run)).rejects.toThrow(Refused)
  const replacement = (await host.snapshot()).runs[0]

  f.turns[0].status = 'completed'
  await expect(host.interrupt(replacement)).rejects.toThrow(Refused)
  f.options.offline = true
  expect((await host.snapshot()).runs).toEqual([])
  f.options.offline = false
  f.turns[0] = turn()
  f.options.storage = false
  const unavailable = await f.open().snapshot()

  expect(unavailable.storage).toBe(false)
  expect(unavailable.allowed).toBe(false)
  expect(f.writes).toEqual([])
})
it('settles exactly one interrupt against its original attempt, leaving its sibling alone', async () => {
  const f = fixture()
  const host = f.open()
  const target = targetOf((await host.snapshot()).runs[0])
  const [first, second] = await Promise.allSettled([
    host.interrupt(target),
    host.interrupt(target)
  ])

  expect(first.status).toBe('fulfilled')
  expect(second.status).toBe('rejected')
  expect(f.writes).toEqual([{ threadId: f.thread, turnId: target.turn }])
  expect((await host.snapshot()).history[0]).toMatchObject({
    ...target,
    outcome: 'verified',
    after: 'interrupted'
  })
  f.turns[0] = turn()
  expect(issue((await host.snapshot()).runs[0])).toBe('3 matching failures')
})
it.each([
  ['lost', 'unknown'],
  ['accept', 'acknowledged'],
  ['reject', 'rejected']
])('keeps %s distinct from verification', async (result, outcome) => {
  const f = fixture()

  f.options.result = result
  const host = f.open()
  const target = (await host.snapshot()).runs[0]
  const response = await host.interrupt(target)

  expect(response.history[0].outcome).toBe(outcome)
  await host.close()
  const restored = f.open()
  const current = await restored.snapshot()

  await expect(restored.interrupt(current.runs[0])).rejects.toThrow(Refused)
  f.turns[0].status = 'completed'
  expect((await restored.snapshot()).history[0].outcome).toBe(
    result === 'reject' ? 'rejected' : 'finished'
  )
  expect(f.writes).toHaveLength(1)
})
it('survives a lost durable receipt and reconciles the exact old turn after a later retry', async () => {
  const f = fixture()
  const host = f.open()

  f.options.failSave = true
  await expect(
    host.interrupt((await host.snapshot()).runs[0])
  ).rejects.toThrow()
  expect((await host.snapshot()).storage).toBe(false)
  f.turns.unshift(turn())
  f.options.failSave = false
  const restored = await f.open().snapshot()

  expect(restored.history[0].outcome).toBe('verified')
  expect(restored.runs[0].status).toBe('inProgress')
  expect(f.writes).toHaveLength(1)
})
it('counts uninterrupted observation, not heartbeats, approval waits, reconnects or unknown gaps', async () => {
  const f = fixture()
  const row = await readRun(f.request, f.thread)

  if (!row) {
    throw Error('Expected a running turn')
  }

  const { project } = projectRuns('test')
  let now = 0
  const initial = project(row, now, null)

  for (now = 15000; now < 10800000; now += 15000) {
    expect(project(row, now, null)).toBe(initial)
  }

  expect(project(row, now, null).stalled).toBe(true)
  expect(project({ ...row, progress: 'checkpoint' }, now, null).stalled).toBe(
    false
  )
  expect(project({ ...row, wait: 'input' }, now, null).stalled).toBe(false)
  expect(project(row, now + 10800000, null).stalled).toBe(false)
})
it('rejects cross-origin, cross-host, non-loopback and simple requests', () => {
  const origin = 'http://127.0.0.1:5194'
  const valid = {
    method: 'POST',
    headers: {
      origin,
      host: '127.0.0.1:5194',
      'x-office': 'operations',
      'content-type': 'application/json'
    },
    socket: { remoteAddress: '127.0.0.1' }
  }

  const check = (req: unknown) => authorized(req as IncomingMessage, origin)

  expect(check(valid)).toBe(true)
  for (const headers of [
    { origin: 'http://localhost:8080' },
    { host: 'other' },
    { 'x-office': '' },
    { 'content-type': 'text/plain' }
  ]) {
    expect(check({ ...valid, headers: { ...valid.headers, ...headers } })).toBe(
      false
    )
  }

  expect(check({ ...valid, socket: { remoteAddress: '192.0.2.1' } })).toBe(
    false
  )
})
