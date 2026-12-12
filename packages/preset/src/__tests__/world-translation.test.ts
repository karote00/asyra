import { expect, it } from 'vitest'
import { Group } from 'three'
import { syncWorldTranslation } from '../spatial/world-translation.js'

const hierarchy = (parented: boolean) => {
  const root = new Group()
  const child = new Group()
  const leaf = new Group()

  root.rotation.set(0.2, 0.7, -0.3)
  root.scale.set(0.5, 2, 3)
  child.position.set(0.125, -0.25, 0.5)
  child.rotation.set(0.4, -0.2, 0.1)
  leaf.position.set(-0.02, 0.04, 0.01)
  child.add(leaf)
  root.add(child)
  const parent = parented ? new Group() : root

  if (parented) {
    parent.position.set(18, -31, 2.5)
    parent.rotation.set(0.1, -0.3, 0.2)
    parent.scale.set(1.25, 0.75, 2)
    parent.add(root)
  }

  parent.updateMatrixWorld(true)

  return { parent, root, nodes: [root, child, leaf] }
}

it.each([false, true])(
  'matches full affine world synchronization without accumulating translation error (parented=%s)',
  (parented) => {
    const actual = hierarchy(parented)
    const oracle = hierarchy(parented)

    for (let sample = 0; sample < 128; sample++) {
      const x = (sample % 2 ? 1e9 : -1e9) + sample * 0.001
      const y = sample * 0.00001
      const z = -sample * 0.125

      actual.root.position.set(x, y, z)
      actual.root.matrix.setPosition(actual.root.position)
      actual.root.matrixWorldNeedsUpdate = true
      syncWorldTranslation(actual.root)
      oracle.root.position.set(x, y, z)
      oracle.parent.updateMatrixWorld(true)
      actual.nodes.forEach((node, index) => {
        expect(node.matrixWorld.elements).toEqual(
          oracle.nodes[index].matrixWorld.elements
        )
        expect(node.matrixWorldNeedsUpdate).toBe(false)
      })
    }
  }
)
