import type { Page } from '@playwright/test'

/** The user's 2026-12-11 tower marquee, expressed in viewport-local coordinates. */
export async function dragRecordedMarquee(page: Page) {
  const bounds = await page.locator('#viewport').boundingBox()

  if (!bounds) {
    throw new Error('Missing viewport')
  }

  const start = {
    x: bounds.x + bounds.width * 0.309,
    y: bounds.y + bounds.height * 0.355
  }
  const end = {
    x: bounds.x + bounds.width * 0.7,
    y: bounds.y + bounds.height * 0.672
  }

  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(end.x, end.y, { steps: 15 })

  return bounds
}

export async function selectRecordedArea(page: Page, count?: number) {
  const bounds = await dragRecordedMarquee(page)

  await page.evaluate(() => {
    const r = window.modelStudio
    const host = document.querySelector('#viewport')

    if (!host) {
      throw new Error('Missing viewport')
    }

    host.addEventListener(
      'pointerup',
      () => {
        performance.mark('area-release-start')
        const release = r.core.subscribeToFrameComplete(() => {
          performance.mark('area-release-frame')
          release()
        })
      },
      { capture: true, once: true }
    )
    host.addEventListener(
      'pointerup',
      () => performance.mark('area-release-return'),
      { once: true }
    )
  })
  await page.mouse.up()

  return page.evaluate(
    async ({ bounds, count }) => {
      await new Promise(requestAnimationFrame)
      await new Promise(requestAnimationFrame)
      const r = window.modelStudio
      const ids = r.core.getUIProperty<string[]>('model.selected-members') ?? []
      const selected = new Set(ids)

      const mark = (name: string) =>
        performance.getEntriesByName(name)[0]?.startTime

      const start = mark('area-release-start')
      const end = mark('area-release-return')
      const frame = mark('area-release-frame')

      if (start === undefined || end === undefined || frame === undefined) {
        throw new Error('Missing selection completion evidence')
      }

      for (const y of [0.5, 0.45, 0.55, 0.6]) {
        for (const x of [0.5, 0.49, 0.51]) {
          const point = {
            x: bounds.x + bounds.width * x,
            y: bounds.y + bounds.height * y
          }
          const hit = r.core.pickSpatialAtClientPoint(point)

          if (
            hit?.kind === 'spatial' &&
            selected.has(hit.hit.elementId ?? '')
          ) {
            const control =
              count === undefined
                ? ids
                : [
                    hit.hit.elementId as string,
                    ...ids.filter((id) => id !== hit.hit.elementId)
                  ].slice(0, count)

            if (count !== undefined) {
              r.actions.selectMany(control)
              await new Promise(requestAnimationFrame)
              await new Promise(requestAnimationFrame)
            }

            return {
              ...point,
              ids: control,
              selection: { synchronous: end - start, firstFrame: frame - start }
            }
          }
        }
      }

      throw new Error(
        `No selected surface in the recorded drag area (${ids.length} members)`
      )
    },
    { bounds, count }
  )
}
