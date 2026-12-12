import type { Object3D } from 'three'

/** Linear matrices are current; derive translation from local/parent values without drift. */
export function syncWorldTranslation(object: Object3D): void {
  const local = object.matrix.elements
  const world = object.matrixWorld.elements
  const parent = object.parent?.matrixWorld.elements
  const x = local[12],
    y = local[13],
    z = local[14]

  if (parent) {
    world[12] = parent[0] * x + parent[4] * y + parent[8] * z + parent[12]
    world[13] = parent[1] * x + parent[5] * y + parent[9] * z + parent[13]
    world[14] = parent[2] * x + parent[6] * y + parent[10] * z + parent[14]
  } else {
    world[12] = x
    world[13] = y
    world[14] = z
  }

  object.matrixWorldNeedsUpdate = false
  for (const child of object.children) {
    syncWorldTranslation(child)
  }
}
