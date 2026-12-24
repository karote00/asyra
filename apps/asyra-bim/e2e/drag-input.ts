import type { Page } from '@playwright/test'

// Keep the same input coordinates, browser tasks and timing window in both
// the instrumented developer build and the unmodified production bundle.
export function createDragInput(
  page: Page,
  { x, y }: { x: number; y: number },
  step = 0.2
) {
  return page.evaluateHandle(
    (point) => {
      const inputCanvas = document.querySelector('#viewport canvas')

      if (!inputCanvas) {
        throw new Error('Missing viewport input canvas')
      }

      const move = (i: number) => {
        // Browsers emit precise PointerEvent metadata before compatibility mouse input.
        inputCanvas.dispatchEvent(
          new PointerEvent('pointermove', {
            pointerId: 1,
            pointerType: 'mouse',
            isPrimary: true,
            bubbles: true,
            buttons: 1,
            clientX: point.x + 6 + i * point.step,
            clientY: point.y + 3 + (i * point.step) / 2
          })
        )
        inputCanvas.dispatchEvent(
          new MouseEvent('mousemove', {
            bubbles: true,
            buttons: 1,
            clientX: point.x + 6 + i * point.step,
            clientY: point.y + 3 + (i * point.step) / 2
          })
        )
      }

      return {
        move,

        async warmup(move: (index: number) => void) {
          for (let i = 0; i < 8; i++) {
            move(i)
            await new Promise(requestAnimationFrame)
          }

          await new Promise(requestAnimationFrame)
        },

        async measure(move: (index: number) => void, intervals?: number[]) {
          const slots: number[] = []
          const tasks = new MessageChannel()

          const nextInputTask = () =>
            new Promise<void>((resolve) => {
              tasks.port1.onmessage = () => resolve()
              tasks.port2.postMessage(null)
            })

          try {
            for (let i = 0; i < 121; i++) {
              await new Promise<void>((resolve) =>
                requestAnimationFrame((time) => {
                  slots.push(time)
                  if (i === 0) {
                    performance.mark('multi-drag-start')
                  }

                  if (i === 120) {
                    performance.mark('multi-drag-end')
                  }

                  resolve()
                })
              )
              if (i < 120) {
                // DOM input is a task, not an earlier callback in Render's own RAF
                // batch. Otherwise even the one-member control coalesces every pair.
                await nextInputTask()
                move(i + 8)
              }
            }

            await new Promise(requestAnimationFrame)
            await new Promise(requestAnimationFrame)

            // Extract cadence after the measured span using the same RAF
            // timestamps, without adding a second clock or scheduling work.
            if (intervals) {
              for (let i = 1; i < slots.length; i++) {
                intervals.push(slots[i] - slots[i - 1])
              }
            }

            return slots[120] - slots[0]
          } finally {
            tasks.port1.close()
            tasks.port2.close()
          }
        }
      }
    },
    { x, y, step }
  )
}
