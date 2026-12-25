import type { CDPSession } from '@playwright/test'

export interface TraceEvent {
  name: string
  pid: number
  tid: number
  ts: number
  dur?: number
  ph: string
  args: { id?: string; data?: { type?: string } }
}

const frame = 'AnimationFrame'
const presentation = 'AnimationFrame::Presentation'
const rendering = ['UpdateLayoutTree', 'Layout', 'Paint']
export const prefix = 'marquee-'

export function intervals(times: number[]) {
  const gaps = times
    .slice(1)
    .map((t, i) => t - times[i])
    .sort((a, b) => a - b)

  return {
    count: times.length,
    hz: gaps.length
      ? (1000 * gaps.length) / (times[times.length - 1] - times[0])
      : null,
    medianMs: gaps[Math.floor(gaps.length / 2)],
    p95Ms: gaps[Math.ceil(gaps.length * 0.95) - 1],
    maxMs: gaps[gaps.length - 1]
  }
}

export function report(events: TraceEvent[], sent: number[]) {
  events.sort((a, b) => a.ts - b.ts)
  const first = events.find((e) => e.name.startsWith(prefix + 'input-'))

  if (!first) {
    throw new Error('No trusted area input')
  }

  const thread = events.filter(
    (e) => e.pid === first.pid && e.tid === first.tid
  )
  const presented = new Map(
    thread.filter((e) => e.name === presentation).map((e) => [e.args.id, e.ts])
  )
  const inputs = new Map<string, number>()
  const visible = new Set<number>()
  let active: TraceEvent | undefined
  let previous = 0
  let mouseUs = 0
  let callbacksUs = 0
  const samples = []

  for (const e of thread) {
    if (e.name === frame && e.ph === 'b') {
      active = e
    }

    if (e.name === frame && e.ph === 'e' && active?.args.id === e.args.id) {
      active = undefined
    }

    if (e.name.startsWith(prefix + 'input-')) {
      inputs.set(e.name.slice((prefix + 'input-').length), e.ts)
    }

    if (
      e.name === 'EventDispatch' &&
      e.args.data?.type === 'mousemove' &&
      e.ts >= first.ts
    ) {
      mouseUs += e.dur ?? 0
    }

    if (e.name === 'FireAnimationFrame' && e.ts >= first.ts) {
      callbacksUs += e.dur ?? 0
    }

    if (!e.name.startsWith(prefix + 'done-')) {
      continue
    }

    const index = e.name.slice((prefix + 'done-').length)
    const start = inputs.get(index)
    const earliest = inputs.get(String(previous + 1))

    if (
      Number(index) <= previous ||
      start === undefined ||
      earliest === undefined ||
      start > e.ts
    ) {
      throw new Error('Missing input mark for frame ' + index)
    }

    const show =
      active?.args.id !== undefined ? presented.get(active.args.id) : undefined
    const matched = show !== undefined && show >= e.ts

    if (matched) {
      visible.add(show)
    }

    samples.push({
      index: Number(index),
      inputCount: Number(index) - previous,
      firstInputAtMs: (earliest - first.ts) / 1000,
      firstInputToCompleteMs: (e.ts - earliest) / 1000,
      mouseDispatchMs: mouseUs / 1000,
      animationCallbacksMs: callbacksUs / 1000,
      completeAtMs: (e.ts - first.ts) / 1000,
      presentationAtMs: matched ? (show - first.ts) / 1000 : null,
      firstInputToPresentationMs: matched ? (show - earliest) / 1000 : null,
      latestInputToPresentationMs: matched ? (show - start) / 1000 : null,
      inputToCompleteMs: (e.ts - start) / 1000,
      completeToPresentationMs: matched ? (show - e.ts) / 1000 : null
    })
    previous = Number(index)
    mouseUs = 0
    callbacksUs = 0
  }

  if (previous !== inputs.size) {
    throw new Error('Unfinished area inputs')
  }

  const times = [...visible].sort((a, b) => a - b)
  const drawing = rendering.map((name) => {
    const phases = thread.filter(
      (e) =>
        e.name === name &&
        e.ts >= first.ts &&
        e.ts <= times[times.length - 1] &&
        e.dur
    )

    return {
      name,
      count: phases.length,
      totalMs: phases.reduce((sum, e) => sum + Number(e.dur), 0) / 1000
    }
  })

  return {
    unmatched: samples.filter((x) => x.presentationAtMs === null).length,
    completed: intervals(samples.map((s) => s.completeAtMs)),
    sent: intervals(sent),
    input: intervals([...inputs.values()].map((t) => t / 1000)),
    presentation: intervals(times.map((t) => t / 1000)),
    drawing,
    samples
  }
}

export async function startTrace(session: CDPSession, continuous = false) {
  const events: TraceEvent[] = []

  const receive = ({ value }: { value: object[] }) => {
    for (const e of value as TraceEvent[]) {
      if (
        e.name.startsWith(prefix) ||
        e.name === frame ||
        e.name === 'FireAnimationFrame' ||
        (e.name === 'EventDispatch' && e.args.data?.type === 'mousemove') ||
        e.name === presentation ||
        rendering.includes(e.name) ||
        e.name === 'MinorGC' ||
        e.name === 'MajorGC' ||
        e.name === 'GPUTask'
      ) {
        events.push(e)
      }
    }
  }

  session.on('Tracing.dataCollected', receive)
  await session.send('Tracing.start', {
    categories:
      '-*,devtools.timeline,blink.user_timing,disabled-by-default-devtools.timeline.frame,gpu',
    transferMode: 'ReportEvents',
    options: continuous ? 'record-continuously' : 'record-until-full'
  })

  return async () => {
    try {
      const complete = new Promise<boolean>((resolve) =>
        session.once('Tracing.tracingComplete', (e) =>
          resolve(e.dataLossOccurred)
        )
      )

      await session.send('Tracing.end')
      if (await complete) {
        throw new Error('Incomplete area trace')
      }

      return events
    } finally {
      session.off('Tracing.dataCollected', receive)
    }
  }
}
