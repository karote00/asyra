import { describe, it, expect } from 'vitest'
import {
  compositorEvidence,
  type CompositorEvent
} from '../../e2e/compositor-evidence.js'

function trace(count = 120) {
  const events: CompositorEvent[] = [
    { name: 'phase-start', ph: 'I', ts: 0, pid: 1 },
    { name: 'phase-end', ph: 'I', ts: 2000000, pid: 1 }
  ]

  for (let i = 0; i < count; i++) {
    const ts = (i * 1000000) / 60

    events.push(
      {
        name: 'PipelineReporter',
        ph: 'b',
        pid: 1,
        ts,
        id2: { local: 'reused' },
        args: {
          frame_reporter: {
            state: 'STATE_PRESENTED_ALL',
            frame_sequence: i
          }
        }
      },
      {
        name: 'PipelineReporter',
        ph: 'e',
        pid: 1,
        ts: ts + 1000 + (i === count - 1 ? 8000 : 0),
        id2: { local: 'reused' }
      }
    )
  }

  return events
}

describe('complete compositor presentation evidence', () => {
  it('uses the complete window and preserves asynchronous feedback jitter', () => {
    const evidence = compositorEvidence(trace(), 'phase', 2000)

    expect(evidence.frames).toBe(120)
    expect(evidence.fps).toBe(60)
    expect(evidence.duration).toBe(evidence.budget)
    expect(evidence.span).toBeGreaterThan((119 * 1000) / 60)
    expect(compositorEvidence(trace(119), 'phase', 2000).fps).toBeLessThan(60)
    expect(compositorEvidence(trace(), 'phase', 2017).fps).toBeLessThan(60)
  })

  it('excludes dropped, partial, missing, foreign and unfinished frames', () => {
    const events = trace(6)
    const begins = events.filter((e) => e.ph === 'b')
    const reporters = begins.map((e) => e.args?.frame_reporter)

    if (reporters.some((r) => !r)) {
      throw new Error('Missing fixture reporter')
    }

    Object.assign(reporters[0] ?? {}, { state: 'STATE_DROPPED' })
    Object.assign(reporters[1] ?? {}, { state: 'STATE_PRESENTED_PARTIAL' })
    Object.assign(reporters[2] ?? {}, { has_missing_content: true })
    begins[3].pid = 2
    events.pop()
    expect(compositorEvidence(events, 'phase', 2000).frames).toBe(1)
  })

  it('deduplicates frame sequences and rejects missing phase markers', () => {
    const events = trace(2)

    events.push(...events.slice(2))
    expect(compositorEvidence(events, 'phase', 2000).frames).toBe(2)
    expect(() => compositorEvidence([], 'phase', 2000)).toThrow()
  })
})
