import type { Rect } from '@asyra/utils'

export function formatZoom(zoom: number) {
  const percent = zoom * 100

  return `${percent < 1 ? Number(percent.toPrecision(2)) : Math.round(percent)}%`
}

/** Read current UI occlusion only when a fit command requests a viewport. */
export function fitViewport(scope: HTMLElement): Rect | null {
  if (!scope.isConnected) {
    return null
  }

  const canvas = scope.getBoundingClientRect()
  let top = canvas.top,
    right = canvas.right,
    bottom = canvas.bottom

  for (const control of scope.querySelectorAll<HTMLElement>(
    '[data-viewport-inset]'
  )) {
    const box = control.getBoundingClientRect()

    if (!box.width || !box.height) {
      continue
    }

    switch (control.dataset.viewportInset) {
      case 'top':
        top = Math.max(top, box.bottom)
        break
      case 'right':
        right = Math.min(right, box.left)
        break
      case 'bottom':
        bottom = Math.min(bottom, box.top)
        break
    }
  }

  const horizontalInset = canvas.right - right
  const verticalInset = Math.max(top - canvas.top, canvas.bottom - bottom)

  return {
    x: horizontalInset,
    y: verticalInset,
    width: canvas.width - horizontalInset * 2,
    height: canvas.height - verticalInset * 2
  }
}
