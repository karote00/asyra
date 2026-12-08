import type { Page } from '@playwright/test'

export function pickVisibleMember(page: Page) {
  return page.evaluate(async () => {
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    )
    const r = window.modelStudio
    const viewport = document.querySelector('#viewport')

    if (!viewport) {
      throw new Error('Missing viewport')
    }

    const rect = viewport.getBoundingClientRect()

    for (const y of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8]) {
      for (const x of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8]) {
        const point = {
          x: rect.left + rect.width * x,
          y: rect.top + rect.height * y
        }
        const picked = r.core.pickSpatialAtClientPoint(point)

        if (picked?.kind === 'spatial' && picked.hit.elementId) {
          return { ...point, id: picked.hit.elementId }
        }
      }
    }

    throw new Error('No visible logical member found')
  })
}
