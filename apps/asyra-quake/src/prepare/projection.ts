import { floors, floorValue, type Sample } from './samples'

// Project metre-space floor corners into a small orthographic SVG. The
// drawing is an accessible diagram and uses no GPU or shared scene renderer.
const vertices = [
  [-5, -3.5],
  [5, -3.5],
  [5, 3.5],
  [-5, 3.5]
]
const rad = Math.PI / 180

export function camera(angle: number) {
  const sin = Math.sin(angle * rad),
    cos = Math.cos(angle * rad)

  return (x: number, y: number, z: number) => [
    155 + 15 * (x * cos - y * sin),
    301 + 4.7 * (x * sin + y * cos) - 14 * z
  ]
}

const path = (xy: number[]) => xy[0].toFixed(2) + ' ' + xy[1].toFixed(2)

export function project(
  view: ReturnType<typeof camera>,
  sample: Sample,
  step: number,
  gain: number,
  twist: boolean,
  cut: number
) {
  const alongX = sample.axis.endsWith('X')
  const levels = []

  for (let level = 0; level <= Math.min(floors, cut); level++) {
    const shift = (gain * floorValue(sample, step, level)) / 1000
    const rotation = twist ? shift / 6 : 0
    const a = Math.cos(rotation),
      b = Math.sin(rotation)
    const slide = twist ? 0 : shift
    const corners = vertices.map(([x, y]) =>
      path(
        view(
          x * a - y * b + (alongX ? slide : 0),
          x * b + y * a + (alongX ? 0 : slide),
          3 * level
        )
      )
    )
    const plate = 'M' + corners.join('L') + 'Z'
    let posts = '',
      brace = ''

    if (level) {
      const prev = levels[level - 1].corners

      posts = corners.map((c, j) => 'M' + prev[j] + 'L' + c).join('')
      if (sample.option) {
        brace =
          'M' + prev[2] + 'L' + corners[3] + 'M' + prev[3] + 'L' + corners[2]
      }
    }

    levels.push({ plate, corners, posts, brace })
  }

  return levels
}
