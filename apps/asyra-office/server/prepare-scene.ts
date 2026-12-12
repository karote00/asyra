import type { SpatialSurface } from '@asyra/preset/spatial-contract'
import {
  createReferenceScene,
  buildSpatialMeshes
} from '../src/scene/reference-scene'
import { createSurfaces } from '../src/scene/surfaces'
import { prints } from '../src/scene/print-sources'
import {
  formatVersion,
  headerBytes,
  type SceneData,
  type SceneManifest
} from '../src/scene/scene-data'

/** Run the same procedural and Blender catalog once for each set of build inputs. */
export function prepareScene() {
  const scene = createReferenceScene()

  return packScene({
    assemblies: scene.assemblies.length,
    labels: scene.labels,
    meshes: buildSpatialMeshes(scene, createSurfaces())
  })
}

export function packScene(scene: SceneData) {
  const surfaceIds = new Map<SpatialSurface, number>()
  const names = new Map(
    Object.entries(prints).map(([name, url]) => [url, name])
  )
  const meshes = scene.meshes.map(({ descriptor, ...entry }) => {
    const { surface, ...fields } = descriptor

    if (surface && !surfaceIds.has(surface)) {
      surfaceIds.set(surface, surfaceIds.size)
    }

    return {
      ...entry,
      descriptor: { ...fields, surface: surface && surfaceIds.get(surface) }
    }
  })
  const labels = scene.labels.map((label) => {
    if (!label.artwork) {
      return label
    }

    const source = names.get(label.artwork.source)

    if (!source) {
      throw new Error('Unregistered Office print')
    }

    return { ...label, artwork: { ...label.artwork, source } }
  })
  const manifest: SceneManifest = {
    assemblies: scene.assemblies,
    surfaces: [...surfaceIds.keys()],
    meshes
  }

  // Keep every authored double. Only byte textures and integer indices use narrower storage.
  const blocks: Uint8Array[] = []
  let offset = headerBytes
  const json = JSON.stringify(manifest, function (key, value) {
    if (Object.is(value, -0)) {
      return { negativeZero: true }
    }

    if (!Array.isArray(value)) {
      return value
    }

    let data: Uint8Array | Uint32Array | Float64Array

    if (this.kind === 'triangles') {
      data =
        key === 'indices' ? new Uint32Array(value) : new Float64Array(value)
    } else if (key === 'albedo' || key === 'normals') {
      data = new Uint8Array(value)
    } else {
      return value
    }

    const block = { offset, count: data.length, stride: data.BYTES_PER_ELEMENT }

    blocks.push(new Uint8Array(data.buffer))
    offset += Math.ceil(data.byteLength / 8) * 8

    return block
  })
  const header = new TextEncoder().encode(json)
  const bytes = new Uint8Array(offset + header.length)
  const view = new DataView(bytes.buffer)

  view.setUint32(0, formatVersion, true)
  view.setUint32(4, offset, true)
  let start = headerBytes

  for (const block of blocks) {
    bytes.set(block, start)
    start += Math.ceil(block.byteLength / 8) * 8
  }

  bytes.set(header, offset)

  return { bytes, labels }
}
