import type { Point } from './exercises'
import { randomSource, type Terrain } from './terrain'
import { extent } from './viewport'

export const columns = 150,
  rows = 112

// Own all numeric preparation once per exercise. GPU objects remain per context.
export function prepareLandscape(terrain: Terrain, blocks: Point[]) {
  const { width, height } = extent
  const surface = new Float32Array((columns + 1) * (rows + 1))

  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= columns; i++) {
      surface[j * (columns + 1) + i] = terrain.sample(
        (i * width) / columns,
        (j * height) / rows
      )
    }
  }

  const random = randomSource(31)
  const buildings = blocks.map(({ x, y }) => {
    const h = 1.2 + random() * 3.4

    return {
      x,
      y,
      z: terrain.sample(x, y) + h / 2 - 0.3,
      h,
      color: random() > 0.7 ? 0xc78761 : 0xccc6a8
    }
  })
  const trees = []

  for (let i = 0; i < 4000; i++) {
    const x = random() * width,
      y = random() * height,
      z = terrain.sample(x, y)

    if (
      z < 5 ||
      blocks.some((b) => Math.abs(b.x - x) < 6 && Math.abs(b.y - y) < 6)
    ) {
      continue
    }

    const h = 3 + random() * 5

    trees.push({
      x,
      y,
      z: z + h * 0.25,
      h,
      color: random() > 0.4 ? 0x285040 : 0x46714d
    })
  }

  return { surface, buildings, trees }
}
