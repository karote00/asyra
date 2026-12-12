import {
  InstancedMesh,
  DodecahedronGeometry,
  MeshLambertMaterial,
  Color,
  Object3D
} from 'three'
import { sites, rng, levelLoss, surface, type Damage } from '../domain/district'

// The quantity and spread come from the scenario state. A repeatable seed
// preserves fragment locations on rewind and counterfactual comparison.
export function debris() {
  const mesh = new InstancedMesh(
    new DodecahedronGeometry(1, 0),
    new MeshLambertMaterial(),
    sites.length * 84
  )

  mesh.frustumCulled = false
  const pose = new Object3D()
  const colors = [0x9b8674, 0xcdb19e, 0xb3654e, 0x786658, 0xddd0b8].map(
    (n) => new Color(n)
  )

  return {
    mesh,

    update(stage: number, states: Damage[]) {
      let cursor = 0

      sites.forEach((s, i) => {
        const loss = levelLoss[states[i]]

        if (!loss) {
          return
        }

        const random = rng(302 + i)

        for (let j = 0; j < 84 * loss; j++) {
          const x = s.x + (random() - 0.45) * 69,
            y = s.y + (random() - 0.5) * 49
          const radius = 2 + random() * 4
          const onTop = Math.abs(x - s.x) < 26 && Math.abs(y - s.y) < 18
          const z = onTop
            ? s.levels * 5 * (1 - loss) + surface(s, stage)
            : surface({ x, y }, stage)

          pose.position.set(x, z + 1, y)
          pose.rotation.set(random(), random(), random())
          pose.scale.set(radius * 1.6, radius * 0.62, radius * 0.96)
          pose.updateMatrix()
          mesh.setMatrixAt(cursor, pose.matrix)
          mesh.setColorAt(cursor, colors[cursor % colors.length])
          cursor++
        }
      })
      mesh.count = cursor
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) {
        mesh.instanceColor.needsUpdate = true
      }
    }
  }
}
