import type { CDPSession } from '@playwright/test'
const clock = new Int32Array(new SharedArrayBuffer(4))
const capacity = 8

export interface Point {
  x: number
  y: number
}
export type Rate = 60 | 120 | 240 | 500 | 1000 | 'sustained'

/** Skip elapsed slots. Never emit a backlog of obsolete positions. */
export function dueSlot(
  next: number,
  elapsed: number,
  hz: number,
  last: number
) {
  return Math.min(last, Math.max(next, Math.floor((elapsed * hz) / 1000)))
}

export async function offerDrag(
  session: CDPSession,
  from: Point,
  to: Point,
  rate: Rate,
  deep: boolean
) {
  const start = performance.now()
  const duration = 2000
  const sent: number[] = []
  const slots: number[] = []
  const pending = new Set<Promise<unknown>>()
  const acknowledgements: number[] = []
  let peak = 0
  let error: unknown

  function offer(progress: number) {
    const i = sent.push(performance.now() - start) - 1
    const ack = session
      .send('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        button: 'left',
        buttons: 1,
        modifiers: deep ? 4 : 0,
        force: 0.5,
        x: from.x + (to.x - from.x) * progress,
        y: from.y + (to.y - from.y) * progress
      })
      .then(
        () => {
          acknowledgements[i] = performance.now() - start - sent[i]
        },
        (reason) => {
          error = reason
        }
      )

    pending.add(ack)
    peak = Math.max(peak, pending.size)
    void ack.then(() => pending.delete(ack))
  }

  let planned: number | null = null

  if (rate === 'sustained') {
    // Keep the transport busy without queuing an unbounded tail after release.
    while (performance.now() - start < duration && !error) {
      if (pending.size >= capacity) {
        await Promise.race(pending)
      }

      const elapsed = performance.now() - start

      if (elapsed < duration) {
        offer(elapsed / duration)
      }
    }

    if (pending.size >= capacity) {
      await Promise.race(pending)
    }

    if (!error) {
      offer(1)
    }
  } else {
    const last = (duration * rate) / 1000

    planned = last + 1
    for (let next = 0; next <= last && !error;) {
      const deadline = start + (next * 1000) / rate

      if (pending.size >= capacity) {
        await Promise.race(pending)
      }

      // Sleep to the absolute deadline without occupying the protocol thread.
      for (;;) {
        const remaining = deadline - performance.now()

        if (remaining <= 0) {
          break
        }

        await Atomics.waitAsync(clock, 0, 0, remaining).value
      }

      const slot = dueSlot(next, performance.now() - start, rate, last)

      slots.push(slot)
      offer((slot + 1) / planned)
      next = slot + 1
    }
  }

  await Promise.all(pending)
  if (error) {
    throw error
  }

  return {
    rate,
    duration,
    planned,
    skipped: planned === null ? null : planned - sent.length,
    slots,
    sent,
    acknowledgements,
    peak,
    elapsed: performance.now() - start
  }
}
