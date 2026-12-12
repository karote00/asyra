import { WeatherGrid, grid, type WeatherSummary } from '../domain/weather'
import type { Terrain } from '../domain/terrain'
import { extent, type View } from '../domain/viewport'

export function weatherLayer(terrain: Terrain, host: HTMLElement) {
  const layer = document.createElement('canvas')

  layer.width = grid.width
  layer.height = grid.height
  layer.style.position = 'absolute'
  layer.style.inset = '0'
  layer.style.pointerEvents = 'none'
  const context = layer.getContext('2d')

  if (!context) {
    throw new Error('Cannot render weather grid')
  }

  const gridData = new WeatherGrid(terrain)
  const image = new ImageData(gridData.pixels, grid.width, grid.height)

  host.append(layer)
  let previous: WeatherSummary | undefined

  return {
    at: gridData.at.bind(gridData),

    move(view: View) {
      const scale = (view.scale * extent.width) / grid.width

      layer.style.transform =
        'translate3d(' + view.x + 'px,' + view.y + 'px,0) scale(' + scale + ')'
    },

    present(time: number) {
      const next = gridData.sample(time)

      if (next !== previous) {
        context.putImageData(image, 0, 0)
        previous = next
      }

      return next
    },

    dispose() {
      layer.remove()
    }
  }
}
