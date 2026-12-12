export interface CompositorEvent {
  name: string
  ph: string
  ts: number
  pid: number
  id2?: { local?: string }
  args?: {
    frame_reporter?: {
      state?: string
      frame_sequence?: number
      has_missing_content?: boolean
    }
  }
}

/** Count completed presentation of frames originating in one measured input window.
 * Reporter completion timestamps include asynchronous feedback latency; keep that
 * span as diagnostics, not as a substitute for the complete window duration.
 */
export function compositorEvidence(
  events: CompositorEvent[],
  prefix: string,
  duration: number
) {
  const start = events.find((event) => event.name === `${prefix}-start`)
  const end = events.find((event) => event.name === `${prefix}-end`)

  if (!start || !end || !Number.isFinite(duration) || duration <= 0) {
    throw new Error('Missing or invalid compositor phase window')
  }

  const times = new Map<number, number>()

  for (const event of events) {
    const reporter = event.args?.frame_reporter

    if (
      event.name !== 'PipelineReporter' ||
      event.ph !== 'b' ||
      event.pid !== start.pid ||
      event.ts < start.ts ||
      event.ts >= end.ts ||
      !event.id2?.local ||
      reporter?.state !== 'STATE_PRESENTED_ALL' ||
      reporter.has_missing_content ||
      reporter.frame_sequence === undefined
    ) {
      continue
    }

    // Trace IDs may be reused: match the next completion, within this renderer.
    const finish = events.find(
      (item) =>
        item.name === 'PipelineReporter' &&
        item.ph === 'e' &&
        item.pid === event.pid &&
        item.id2?.local === event.id2?.local &&
        item.ts >= event.ts
    )

    if (finish) {
      times.set(reporter.frame_sequence, finish.ts)
    }
  }

  const sorted = [...times.values()].sort((a, b) => a - b)

  return {
    frames: sorted.length,
    duration,
    fps: (sorted.length * 1000) / duration,
    span:
      sorted.length > 1 ? (sorted[sorted.length - 1] - sorted[0]) / 1000 : 0,
    drain: sorted.length
      ? Math.max(0, (sorted[sorted.length - 1] - end.ts) / 1000)
      : 0,
    budget: (sorted.length * 1000) / 60
  }
}
