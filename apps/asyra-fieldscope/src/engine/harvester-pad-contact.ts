import { Box3, Matrix4, Mesh, Object3D, Triangle, Vector3 } from 'three'
import type { Session } from '../domain/harvester-session'

// The authored Yu-Nu skin is an ellipsoid. Measure the actual three pad surfaces in its unit frame.
export function installedPadContact(machine: Object3D) {
  const pads = [0, 1, 2, 3].map((i) =>
    [0, 1, 2].map((j) => {
      const pad = machine
        .getObjectByName('arm-' + i)
        ?.getObjectByName('Finger-' + j)
        ?.getObjectByName('Contact_pad')

      if (!(pad instanceof Mesh)) {
        throw new Error('Missing mounted contact pad')
      }

      pad.geometry.computeBoundingBox()

      return pad
    })
  )
  const triangle = new Triangle(),
    zero = new Vector3(),
    nearest = new Vector3()
  const matrix = new Matrix4(),
    bounds = new Box3()

  return (s: Session, i: number) => {
    if (!s.target || s.arms[i].tool !== 'gripper') {
      return 'clear' as const
    }

    const { radius, halfHeight } = s.target
    const [x, y, z] = s.fruit.position
    const frame = new Matrix4()
      .makeScale(1 / radius, 1 / halfHeight, 1 / radius)
      .multiply(new Matrix4().makeTranslation(-x, -y, -z))

    if (machine.parent) {
      frame.multiply(machine.parent.matrixWorld.clone().invert())
    }

    let contacts = 0

    for (const pad of pads[i]) {
      pad.updateWorldMatrix(true, false)
      matrix.multiplyMatrices(frame, pad.matrixWorld)
      const g = pad.geometry

      if (
        bounds.copy(g.boundingBox).applyMatrix4(matrix).distanceToPoint(zero) >
        1
      ) {
        continue
      }

      let closest = Infinity
      const position = g.attributes.position

      for (let k = 0; k < (g.index?.count ?? position.count); k += 3) {
        triangle.a
          .fromBufferAttribute(position, g.index?.getX(k) ?? k)
          .applyMatrix4(matrix)
        triangle.b
          .fromBufferAttribute(position, g.index?.getX(k + 1) ?? k + 1)
          .applyMatrix4(matrix)
        triangle.c
          .fromBufferAttribute(position, g.index?.getX(k + 2) ?? k + 2)
          .applyMatrix4(matrix)
        closest = Math.min(
          closest,
          triangle.closestPointToPoint(zero, nearest).lengthSq()
        )
      }

      // Bound modelled pad compression to ten percent of the local fruit radius.
      if (closest < 0.9 ** 2) {
        return 'compressed' as const
      }

      if (closest <= 1) {
        contacts++
      }
    }

    return contacts === pads[i].length
      ? ('supported' as const)
      : ('clear' as const)
  }
}
