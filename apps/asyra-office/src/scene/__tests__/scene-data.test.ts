// @vitest-environment node
import { expect, it } from 'vitest'
import { isDeepStrictEqual } from 'node:util'
import { packScene } from '../../../server/prepare-scene'
import { createReferenceScene, buildSpatialMeshes } from '../reference-scene'
import { createSurfaces } from '../surfaces'
import { unpackScene } from '../load-scene'
import { restorePrints } from '../scene-request'

it('preserves the full catalog mesh, optical, surface, instance, distant-detail and print inputs', () => {
  const scene = createReferenceScene()
  const original = {
    assemblies: scene.assemblies.length,
    labels: scene.labels,
    meshes: buildSpatialMeshes(scene, createSurfaces())
  }
  const { bytes, labels } = packScene(original)
  const decoded = unpackScene(bytes.buffer)

  expect(decoded.assemblies).toEqual(original.assemblies)
  expect(restorePrints(JSON.parse(JSON.stringify(labels)))).toEqual(
    original.labels
  )
  expect(decoded.meshes.length).toBe(original.meshes.length)
  for (const [i, mesh] of original.meshes.entries()) {
    const output = decoded.meshes[i]

    if (!isDeepStrictEqual(output, mesh)) {
      const key = Object.keys(mesh.descriptor).find(
        (k) =>
          !isDeepStrictEqual(
            Reflect.get(output.descriptor, k),
            Reflect.get(mesh.descriptor, k)
          )
      )

      throw new Error('Mesh ' + mesh.id + ' field ' + key + ' mismatch')
    }
  }

  expect(new Set(decoded.meshes.map((m) => m.descriptor.surface)).size).toEqual(
    new Set(original.meshes.map((m) => m.descriptor.surface)).size
  )
})

it('rejects malformed assets before any frame submission', () => {
  expect(() => unpackScene(new ArrayBuffer(2))).toThrow('version')
  expect(() => unpackScene(new Uint32Array([1, 16]).buffer)).toThrow('header')
})
