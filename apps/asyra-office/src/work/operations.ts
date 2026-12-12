import core from '@asyra/core'
import {
  issue,
  operationsEndpoint,
  targetOf,
  type Run,
  type Snapshot,
  type Target
} from './contracts'

async function send(
  body:
    | { operation: 'read' }
    | ({ operation: 'interrupt' } & Target)
    | { operation: 'resetLab'; labId: string }
): Promise<Snapshot> {
  const response = await fetch(operationsEndpoint, {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    signal: AbortSignal.timeout(20000),
    headers: { 'Content-Type': 'application/json', 'X-Office': 'operations' },
    body: JSON.stringify(body)
  })

  if (response.status === 409) {
    throw Error(
      'The request was refused. Review the latest turn and its history.'
    )
  }

  if (
    !response.ok ||
    !response.headers.get('Content-Type')?.includes('application/json')
  ) {
    throw Error('Office host unavailable')
  }

  return response.json()
}

function defineOperations() {
  const { api } = core.defineFeature('office.operations', undefined, {
    priority: 10,
    exclusive: true,
    api: {
      read: () => send({ operation: 'read' }),

      interrupt: (target: Target) =>
        send({ operation: 'interrupt', ...targetOf(target) }),

      resetLab: (labId: string) => send({ operation: 'resetLab', labId })
    }
  })

  return { owner: core, api }
}

export function registerOperations() {
  let feature = defineOperations()

  // Scene teardown can retire the shared Core. Bind the next request to
  // its successor without replaying any command from the previous lifetime.
  function current() {
    if (feature.owner !== core) {
      feature = defineOperations()
    }

    return feature.api
  }

  return createFeed({
    read: () => current().read(),

    interrupt: (target) => current().interrupt(target),

    resetLab: (labId) => current().resetLab(labId)
  })
}

interface Api {
  read: () => Promise<Snapshot>
  interrupt: (target: Target) => Promise<Snapshot>
  resetLab: (labId: string) => Promise<Snapshot>
}
export type Feed = ReturnType<typeof createFeed>

export function createFeed(api: Api) {
  const listeners = new Set<() => void>()
  const clock = new Set<() => void>()
  const rowListeners = new Map<string, Set<() => void>>()
  let rows = new Map<string, Run>()
  let state: {
    data?: Omit<Snapshot, 'runs' | 'checked'>
    threads: string[]
    attention: string[]
    message: string
    busy: boolean
  } = { threads: [], attention: [], message: '', busy: false }
  let checked = 0
  let running: Promise<void> | undefined
  let timer: number | undefined

  function publish(change: Partial<typeof state>) {
    state = { ...state, ...change }
    listeners.forEach((fn) => fn())
  }

  function update(snapshot: Snapshot) {
    const { runs, checked: timestamp, ...data } = snapshot

    checked = timestamp
    clock.forEach((fn) => fn())
    const previous = rows

    rows = new Map()
    const changed = new Set(previous.keys())
    let reorder = false

    for (const run of runs) {
      const key = run.thread
      const old = previous.get(key)

      if (old && old.revision === run.revision && old.tokens === run.tokens) {
        rows.set(key, old)
        changed.delete(key)
      } else {
        rows.set(key, run)
        changed.add(key)
        if (!old || old.revision !== run.revision) {
          reorder = true
        }
      }
    }

    if (reorder || rows.size !== previous.size) {
      const attention: string[] = []

      for (const run of rows.values()) {
        if (issue(run)) {
          attention.push(run.thread)
        }
      }

      publish({ data, threads: [...rows.keys()], attention })
    } else if (JSON.stringify(data) !== JSON.stringify(state.data)) {
      publish({ data })
    }

    changed.forEach((key) => rowListeners.get(key)?.forEach((fn) => fn()))
  }

  async function sync(target?: Target) {
    try {
      const snapshot = await (target ? api.interrupt(target) : api.read())

      update(snapshot)
      if (!target && state.message === 'Cannot reach the Office host.') {
        publish({ message: '' })
      }
    } catch (error) {
      update({
        source: null,
        connected: false,
        labId: null,
        allowed: false,
        partial: false,
        storage: false,
        runs: [],
        history: [],
        checked: 0
      })
      let message = 'Cannot reach the Office host.'

      if (target) {
        message = 'Outcome unknown. Refresh history before acting again.'
        if (
          error instanceof Error &&
          error.message.startsWith('The request was refused')
        ) {
          message = error.message
        }
      }

      publish({ message })
    }
  }

  function refresh() {
    if (state.busy) {
      return
    }

    running ??= sync().finally(() => {
      running = undefined
    })
  }

  async function interrupt(target: Target) {
    if (state.busy) {
      return
    }

    publish({ busy: true, message: '' })
    try {
      await running
      if (
        rows.get(target.thread)?.revision !== target.revision ||
        !state.data?.allowed
      ) {
        publish({ message: 'This work changed. Review the current attempt.' })

        return
      }

      await sync(target)
    } finally {
      publish({ busy: false })
    }
  }

  async function resetLab() {
    const labId = state.data?.labId

    if (!labId || !state.data?.allowed || state.busy) {
      return false
    }

    publish({ busy: true, message: '' })
    try {
      await running
      if (state.data?.labId !== labId || !state.data.allowed) {
        return false
      }

      update(await api.resetLab(labId))

      return true
    } catch {
      publish({
        message:
          'Could not reset the lab. Refresh to check the current session.'
      })

      return false
    } finally {
      publish({ busy: false })
    }
  }

  function subscribe(listener: () => void) {
    listeners.add(listener)
    if (listeners.size === 1) {
      refresh()
      timer = window.setInterval(refresh, 4000)
    }

    return () => {
      listeners.delete(listener)
      if (!listeners.size) {
        window.clearInterval(timer)
      }
    }
  }

  return {
    refresh,
    interrupt,
    resetLab,
    subscribe,

    snapshot: () => state,

    attentionCount: () =>
      state.data?.connected ? state.attention.length : null,

    checked: () => checked,

    listenTime(listener: () => void) {
      clock.add(listener)

      return () => clock.delete(listener)
    },

    run: (thread: string) => rows.get(thread),

    listen(thread: string, listener: () => void) {
      const set = rowListeners.get(thread) ?? new Set()

      set.add(listener)
      rowListeners.set(thread, set)

      return () => {
        set.delete(listener)
        if (!set.size) {
          rowListeners.delete(thread)
        }
      }
    }
  }
}
