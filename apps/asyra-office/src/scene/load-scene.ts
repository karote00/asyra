import { takeScene } from './scene-request'
import {
  readSpatialDescriptor,
  readSpatialSurface
} from '@asyra/preset/spatial-contract'
import {
  formatVersion,
  headerBytes,
  type SceneData,
  type SceneManifest
} from './scene-data'

const types = { 1: Uint8Array, 4: Uint32Array, 8: Float64Array }

function admitMesh(
  packed: SceneManifest['meshes'][number]['descriptor'],
  surfaces: SceneManifest['surfaces']
) {
  const { surface, ...fields } = packed

  if (
    surface !== undefined &&
    (!Number.isInteger(surface) || !surfaces[surface])
  ) {
    throw new Error('Missing Office scene surface')
  }

  const descriptor = readSpatialDescriptor(
    surface === undefined ? fields : { ...fields, surface: surfaces[surface] }
  )

  if (descriptor.kind !== 'mesh') {
    throw new Error('Expected Office mesh')
  }

  return descriptor
}

/** Numeric arrays cross the same Preset admission boundary as live authoring. */
export function unpackScene(buffer: ArrayBuffer): Omit<SceneData, 'labels'> {
  const view = new DataView(buffer)

  if (
    buffer.byteLength < headerBytes ||
    view.getUint32(0, true) !== formatVersion
  ) {
    throw new Error('Invalid Office scene version')
  }

  const end = view.getUint32(4, true)

  if (end < headerBytes || end >= buffer.byteLength || end % 8) {
    throw new Error('Invalid Office scene header')
  }

  const json = new TextDecoder().decode(new Uint8Array(buffer, end))
  let next = headerBytes
  let surfaces: SceneManifest['surfaces'] = []

  // The manifest emits surfaces first. Admit each descriptor as soon as its
  // blocks are decoded so scratch arrays can be reclaimed before the next mesh.
  const data: Omit<SceneData, 'labels'> = JSON.parse(json, (key, value) => {
    if (key === 'surfaces') {
      surfaces = value.map(readSpatialSurface)

      return surfaces
    }

    if (key === 'descriptor') {
      return admitMesh(value, surfaces)
    }

    if (value?.negativeZero === true) {
      return -0
    }

    if (
      !value ||
      typeof value !== 'object' ||
      !Object.hasOwn(value, 'stride')
    ) {
      return value
    }

    const { offset, count, stride } = value

    if (
      offset !== next ||
      !Number.isSafeInteger(count) ||
      count < 0 ||
      ![1, 4, 8].includes(stride) ||
      offset + count * stride > end
    ) {
      throw new Error('Invalid Office scene block')
    }

    next += Math.ceil((count * stride) / 8) * 8
    const values = new types[stride as keyof typeof types](
      buffer,
      offset,
      count
    )
    const result = new Array<number>(count)

    for (let i = 0; i < count; i++) {
      result[i] = values[i]
    }

    return result
  })

  if (
    next !== end ||
    !Number.isSafeInteger(data.assemblies) ||
    data.assemblies < 1 ||
    !data.meshes.length
  ) {
    throw new Error('Incomplete Office scene')
  }

  return { assemblies: data.assemblies, meshes: data.meshes }
}

export async function loadScene() {
  const [buffer, labels] = await takeScene()
  const scene = unpackScene(buffer)

  return { assemblies: scene.assemblies, meshes: [...scene.meshes, ...labels] }
}
