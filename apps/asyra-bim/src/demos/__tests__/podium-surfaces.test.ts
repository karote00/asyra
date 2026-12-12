import { it, expect } from 'vitest'
import { taipei101 } from '../taipei.js'
import { GeometryPreparation } from '../../geometry/prepare.js'

it('gives the exposed podium underside one surface owner at interior sample points', () => {
  const prepare = new GeometryPreparation()
  const members = taipei101()

  for (const [x, z] of [
    [4.3, 7.1],
    [45.1, 31.7],
    [0.3, 20.3]
  ]) {
    const owners: string[] = []

    for (const member of members) {
      if (member.position[1] !== 0 || member.rotation.join(',') !== '0,0,0,1') {
        continue
      }

      const mesh = prepare.prepare(member).shape

      for (let i = 0; i < mesh.positions.length; i += 9) {
        const p = mesh.positions.slice(i, i + 9)

        if (p[1] !== 0 || p[4] !== 0 || p[7] !== 0) {
          continue
        }

        const a = [p[0] + member.position[0], p[2] + member.position[2]]
        const b = [p[3] + member.position[0], p[5] + member.position[2]]
        const c = [p[6] + member.position[0], p[8] + member.position[2]]

        const side = (u: number[], v: number[]) =>
          (v[0] - u[0]) * (z - u[1]) - (v[1] - u[1]) * (x - u[0])

        const signs = [side(a, b), side(b, c), side(c, a)]

        if (signs.every((v) => v > 1e-8) || signs.every((v) => v < -1e-8)) {
          owners.push(member.name)
          break
        }
      }
    }

    expect(owners, `Underside (${x}, ${z})`).toHaveLength(1)
  }
})
