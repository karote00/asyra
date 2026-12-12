import { createHash } from 'node:crypto'
import { basename } from 'node:path'
import type { Attempt, Run, Status } from '../src/work/contracts'
import type { Request } from './connection'

export function digest(value: unknown) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex')
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw Error('Invalid record')
  }

  return value as Record<string, unknown>
}

function list(value: unknown) {
  if (!Array.isArray(value)) {
    throw Error('Invalid list')
  }

  return value as unknown[]
}

function id(value: unknown) {
  if (
    typeof value !== 'string' ||
    !/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(value)
  ) {
    throw Error('Invalid source ID')
  }

  return value
}

function time(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
    ? value * 1000
    : null
}

function cause(error: unknown) {
  if (!error) {
    return null
  }

  const { codexErrorInfo: code, message } = record(error)

  if (code === 'other' && typeof message === 'string') {
    try {
      const kind = JSON.parse(message)?.error?.type

      return [
        'invalid_request_error',
        'rate_limit_error',
        'authentication_error',
        'server_error'
      ].includes(kind)
        ? String(kind)
        : null
    } catch {
      return null
    }
  }

  const name = code && typeof code === 'object' ? Object.keys(code)[0] : code

  return typeof name === 'string' &&
    /^[a-zA-Z]{2,60}$/.test(name) &&
    name !== 'other'
    ? name
    : null
}

export async function loaded(request: Request) {
  const page = record(await request('thread/loaded/list', { limit: 100 }))
  const ids = [...new Set(list(page.data).map(id))]

  return {
    ids: ids.slice(0, 100),
    partial: !!page.nextCursor || ids.length > 100
  }
}

function readAttempt(data: unknown) {
  const turn = record(data)
  const status = turn.status as Status

  if (!['inProgress', 'interrupted', 'completed', 'failed'].includes(status)) {
    throw Error('Invalid status')
  }

  const items = list(turn.items).map(record)
  const inputs = items
    .filter((item) => item.type === 'userMessage')
    .map((item) => item.content)
  const step =
    inputs.length &&
    inputs.every((input) => Array.isArray(input) && input.length)
      ? digest(inputs)
      : null
  const outputs = items.filter(
    (i) =>
      i.type !== 'userMessage' &&
      i.type !== 'reasoning' &&
      i.status !== 'inProgress'
  )
  const attempt: Attempt = {
    id: id(turn.id),
    status,
    start: time(turn.startedAt),
    end: time(turn.completedAt),
    cause: cause(turn.error)
  }

  return { attempt, step, progress: digest(outputs) }
}

export async function readRun(request: Request, thread: string) {
  const info = record(
    record(
      await request('thread/read', { threadId: thread, includeTurns: false })
    ).thread
  )

  if (
    id(info.id) !== thread ||
    typeof info.cwd !== 'string' ||
    !time(info.updatedAt)
  ) {
    throw Error('Missing identity')
  }

  const state = record(info.status)
  const page = record(
    await request('thread/turns/list', {
      threadId: thread,
      limit: 4,
      sortDirection: 'desc',
      itemsView: 'summary'
    })
  )
  const turns = list(page.data).map(readAttempt)

  if (!turns.length) {
    return null
  }

  const latest = turns[0]
  const attempts = turns.map((t) => t.attempt)

  if (
    new Set(attempts.map((t) => t.id)).size !== attempts.length ||
    attempts.slice(1).some((t) => t.status === 'inProgress')
  ) {
    throw Error('Inconsistent source')
  }

  const flags = state.type === 'active' ? list(state.activeFlags) : []
  let wait: Run['wait'] = null

  if (flags.includes('waitingOnApproval')) {
    wait = 'approval'
  } else if (flags.includes('waitingOnUserInput')) {
    wait = 'input'
  }

  const status = latest.attempt.status
  const active =
    status === 'inProgress' &&
    state.type === 'active' &&
    flags.every((f) =>
      ['waitingOnApproval', 'waitingOnUserInput'].includes(String(f))
    )
  const recent = turns.slice(status === 'inProgress' ? 1 : 0).slice(0, 3)
  const repeated =
    (active || status === 'failed') &&
    !!latest.step &&
    recent.length === 3 &&
    !!recent[0].attempt.cause &&
    recent.every(
      (t) =>
        t.step === latest.step &&
        t.attempt.status === 'failed' &&
        t.attempt.cause === recent[0].attempt.cause
    )
  const name = info.name || info.agentNickname

  return {
    thread,
    turn: latest.attempt.id,
    project: basename(info.cwd).slice(0, 80) || 'Local project',
    title: typeof name === 'string' ? name.slice(0, 128) : 'Untitled thread',
    parent: info.parentThreadId ? id(info.parentThreadId) : null,
    status,
    attempts,
    active,
    wait,
    repeated,
    updated: Number(info.updatedAt) * 1000,
    identity: digest([
      info.cwd,
      info.sessionId,
      info.modelProvider,
      info.parentThreadId,
      info.model,
      flags,
      info.updatedAt,
      turns,
      state.type,
      name
    ]),
    progress: latest.progress
  }
}

export type Reading = NonNullable<Awaited<ReturnType<typeof readRun>>>

export function usage(packet: Record<string, unknown>) {
  if (packet.method !== 'thread/tokenUsage/updated') {
    return null
  }

  const params = record(packet.params)
  const value = record(record(params.tokenUsage).total).totalTokens

  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    return null
  }

  return { thread: id(params.threadId), turn: id(params.turnId), value }
}
