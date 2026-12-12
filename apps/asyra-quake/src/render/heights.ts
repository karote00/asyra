import { height, shift } from '../domain/district'
interface Positions {
  count: number
  getX: (i: number) => number
  getZ: (i: number) => number
}

export function prepareHeights(
  position: Positions,
  elevation = height,
  displacement = shift
) {
  const rows = Array.from({ length: 3 }, () => new Float32Array(position.count))

  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getZ(i)
    const base = elevation(x, y)

    rows[0][i] = base
    rows[1][i] = base + displacement(x, y, 1)
    rows[2][i] = base + displacement(x, y, 2)
  }

  return (stage: number) => rows[stage]
}
