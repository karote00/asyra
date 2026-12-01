import * as T from 'three'
import { isHarvestJoint, type HarvestContact } from './harvester-contact'
import type { Point } from '../domain/harvester-session'

/** Diagnostic geometry is in the same station frame as the attempted motion. */
export function approachIndicator(
  point: Point,
  radius: number,
  contact?: HarvestContact,
  link?: T.Object3D
) {
  const group = new T.Group()
  const color = contact ? 0xff421d : 0x00bf90
  const ink = new T.MeshBasicMaterial({
    color,
    depthTest: false,
    depthWrite: false,
    side: T.DoubleSide
  })
  const ring = new T.Mesh(
    new T.TorusGeometry(radius, radius * 0.09, 8, 48),
    ink
  )

  ring.position.set(...point)
  ring.onBeforeRender = (_r, _s, camera) => {
    camera.getWorldQuaternion(ring.quaternion)
    ring.updateMatrixWorld()
  }

  ring.renderOrder = 1002
  group.add(ring)
  if (contact) {
    const box = new T.Box3(
      new T.Vector3(...contact.min),
      new T.Vector3(...contact.max)
    )
    const body = new T.Box3Helper(box, 0x0478fc)
    // Box3Helper updates its own transform from the local box.
    const frame = new T.Group()

    frame.matrix.fromArray(contact.transform)
    frame.matrixAutoUpdate = false
    for (const material of [body.material].flat()) {
      material.depthTest = false
      material.depthWrite = false
    }

    body.renderOrder = 1001
    if (link) {
      const ghost = new T.MeshBasicMaterial({
        color: 0x417eff,
        transparent: true,
        opacity: 0.23,
        depthWrite: false
      })

      link.updateWorldMatrix(true, true)
      const inverse = link.matrixWorld.clone().invert()

      function projectPart(part: T.Object3D) {
        if (!part.visible || (part !== link && isHarvestJoint(part.name))) {
          return
        }

        if (part instanceof T.Mesh) {
          const mesh = new T.Mesh(part.geometry.clone(), ghost)

          mesh.matrix.multiplyMatrices(inverse, part.matrixWorld)
          mesh.matrixAutoUpdate = false
          frame.add(mesh)
        }

        part.children.forEach(projectPart)
      }

      projectPart(link)
    }

    frame.add(body)
    group.add(frame)
    const geometry = new T.BufferGeometry().setFromPoints(
      contact.triangle.map((p) => new T.Vector3(...p))
    )
    const face = new T.Mesh(geometry, ink)

    face.renderOrder = 1000
    group.add(face)
  }

  return group
}
