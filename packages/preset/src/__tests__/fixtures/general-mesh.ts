import * as THREE from 'three'
import { preparePlanarPatches } from './planar-patches.js'
import type { SpatialDescriptor } from '../../spatial-contract.js'
import type { ProjectedFace } from './general-coverage-reference.js'

export type TriangleMesh = Extract<SpatialDescriptor, { kind: 'mesh' }>
export type ProbeCamera = Extract<SpatialDescriptor, { kind: 'camera' }>
type ClipPoint = readonly [number, number, number, number]

export function clipTriangle(points: readonly ClipPoint[]) {
  let polygon = [...points]

  for (const [axis, sign] of [
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
    [2, 1],
    [2, -1]
  ]) {
    const next: ClipPoint[] = []

    for (let i = 0; i < polygon.length; i++) {
      const a = polygon[i],
        b = polygon[(i + 1) % polygon.length]
      const da = a[3] + sign * a[axis],
        db = b[3] + sign * b[axis]

      if (da >= 0) {
        next.push(a)
      }

      if (da >= 0 !== db >= 0) {
        const t = da / (da - db)

        next.push(
          a.map(
            (v, channel) => v + t * (b[channel] - v)
          ) as unknown as ClipPoint
        )
      }
    }

    polygon = next
  }

  return polygon
}

/** Source transforms are retained once; projection/index work is measured separately. */
export function prepareMeshes(sources: readonly TriangleMesh[]) {
  let triangles = 0,
    vertices = 0,
    topologyPreparations = 0,
    topologyFacesPrepared = 0
  const topologyCache = new Map<
    readonly number[],
    Map<readonly number[], ReturnType<typeof preparePlanarPatches>>
  >()
  const meshes = sources.map((source) => {
    if (
      source.shape.kind !== 'triangles' ||
      source.instances?.length ||
      source.surface ||
      source.optics?.transmission ||
      source.opacity !== 1 ||
      source.shape.colors
    ) {
      throw new Error(
        'The general coverage experiment requires opaque indexed triangles with constant surface color'
      )
    }

    const positions = source.shape.positions
    let byIndex = topologyCache.get(positions)

    if (!byIndex) {
      byIndex = new Map()
      topologyCache.set(positions, byIndex)
    }

    let topology = byIndex.get(source.shape.indices)

    if (!topology) {
      topology = preparePlanarPatches(positions, source.shape.indices)
      byIndex.set(source.shape.indices, topology)
      topologyPreparations++
      topologyFacesPrepared += topology.planeEvaluations
    }

    const matrix = new THREE.Matrix4().compose(
      new THREE.Vector3().fromArray(source.position),
      new THREE.Quaternion().fromArray(source.rotation),
      new THREE.Vector3().fromArray(source.scale ?? [1, 1, 1])
    )
    const world = new Float64Array(positions.length)
    const vertex = new THREE.Vector3()

    for (let i = 0; i < positions.length; i += 3) {
      vertex.fromArray(positions, i).applyMatrix4(matrix).toArray(world, i)
    }

    triangles += source.shape.indices.length / 3
    vertices += positions.length / 3

    return {
      world,
      clip: new Float64Array((positions.length / 3) * 4),
      indices: source.shape.indices,
      source: source.shape,
      topology,
      color: new THREE.Color(source.color).toArray() as [number, number, number]
    }
  })

  return {
    meshes,
    triangles,
    vertices,
    topologyPreparations,
    topologyFacesPrepared
  }
}

export function projectMeshes(
  prepared: ReturnType<typeof prepareMeshes>,
  view: ProbeCamera,
  width: number,
  height: number,
  tileSize = 8
) {
  const started = performance.now()
  const camera = new THREE.PerspectiveCamera(
    view.fov,
    width / height,
    view.near,
    view.far
  )

  camera.position.fromArray(view.position)
  camera.up.fromArray(view.up ?? [0, 1, 0])
  camera.lookAt(new THREE.Vector3().fromArray(view.target))
  camera.updateMatrixWorld()
  const matrix = new THREE.Matrix4().multiplyMatrices(
    camera.projectionMatrix,
    camera.matrixWorldInverse
  ).elements
  const faces: ProjectedFace[] = []
  const tileWidth = Math.ceil(width / tileSize),
    tileHeight = Math.ceil(height / tileSize)
  const tiles: number[][] = Array.from(
    { length: tileWidth * tileHeight },
    () => []
  )
  let references = 0,
    clippedTriangles = 0

  for (const mesh of prepared.meshes) {
    for (let i = 0, j = 0; i < mesh.world.length; i += 3, j += 4) {
      const x = mesh.world[i],
        y = mesh.world[i + 1],
        z = mesh.world[i + 2]

      for (let c = 0; c < 4; c++) {
        mesh.clip[j + c] =
          matrix[c] * x + matrix[c + 4] * y + matrix[c + 8] * z + matrix[c + 12]
      }
    }

    for (let i = 0; i < mesh.indices.length; i += 3) {
      const vertices = [0, 1, 2].map((c) => {
        const start = mesh.indices[i + c] * 4

        return [
          mesh.clip[start],
          mesh.clip[start + 1],
          mesh.clip[start + 2],
          mesh.clip[start + 3]
        ] as ClipPoint
      })
      let reject = false,
        needsClip = false

      for (const [axis, sign] of [
        [0, 1],
        [0, -1],
        [1, 1],
        [1, -1],
        [2, 1],
        [2, -1]
      ]) {
        const outside = vertices.filter((p) => p[3] + sign * p[axis] < 0).length

        if (outside === 3) {
          reject = true
          break
        }

        needsClip ||= outside > 0
      }

      if (reject) {
        continue
      }

      const polygon = needsClip ? clipTriangle(vertices) : vertices

      if (needsClip) {
        clippedTriangles++
      }

      const projected = polygon.map((p) => [
        ((p[0] / p[3] + 1) * width) / 2,
        ((p[1] / p[3] + 1) * height) / 2,
        p[2] / p[3]
      ])

      for (let j = 1; j + 1 < projected.length; j++) {
        const a = projected[0],
          b = projected[j],
          c = projected[j + 1]
        const area =
          (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])

        if (Math.abs(area) < 1e-14) {
          continue
        }

        const dx =
          ((b[2] - a[2]) * (c[1] - a[1]) - (c[2] - a[2]) * (b[1] - a[1])) / area
        const dy =
          ((b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2])) / area
        const tri = area > 0 ? [a, b, c] : [a, c, b]
        const id = faces.length
        const face: ProjectedFace = {
          id,
          polygon: tri.map((p) => [p[0], p[1]]),
          depth: [dx, dy, a[2] - dx * a[0] - dy * a[1]],
          color: mesh.color
        }

        faces.push(face)
        const minX = Math.max(
          0,
          Math.floor(Math.min(a[0], b[0], c[0]) / tileSize)
        )
        const maxX = Math.min(
          tileWidth - 1,
          Math.floor(Math.max(a[0], b[0], c[0]) / tileSize)
        )
        const minY = Math.max(
          0,
          Math.floor(Math.min(a[1], b[1], c[1]) / tileSize)
        )
        const maxY = Math.min(
          tileHeight - 1,
          Math.floor(Math.max(a[1], b[1], c[1]) / tileSize)
        )

        for (let y = minY; y <= maxY; y++) {
          for (let x = minX; x <= maxX; x++) {
            const outside = face.polygon.some((p, edge) => {
              const q = face.polygon[(edge + 1) % 3]
              const nx = p[1] - q[1],
                ny = q[0] - p[0]
              const px = (x + (nx >= 0 ? 1 : 0)) * tileSize,
                py = (y + (ny >= 0 ? 1 : 0)) * tileSize

              return nx * (px - p[0]) + ny * (py - p[1]) < 0
            })

            if (!outside) {
              tiles[y * tileWidth + x].push(id)
              references++
            }
          }
        }

        if (references > 8_000_000) {
          throw new Error(
            'Full-scene index exceeds eight-million-reference guard; candidate not admitted'
          )
        }
      }
    }
  }

  let removedOccluded = 0

  for (let tile = 0; tile < tiles.length; tile++) {
    const x0 = (tile % tileWidth) * tileSize,
      y0 = Math.floor(tile / tileWidth) * tileSize
    const x1 = Math.min(width, x0 + tileSize),
      y1 = Math.min(height, y0 + tileSize)
    const corners = [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1]
    ]
    let cover: ProjectedFace | undefined,
      closest = Infinity

    for (const id of tiles[tile]) {
      const face = faces[id]
      const complete = face.polygon.every((p, edge) => {
        const q = face.polygon[(edge + 1) % 3]

        return corners.every(
          (c) =>
            (q[0] - p[0]) * (c[1] - p[1]) - (q[1] - p[1]) * (c[0] - p[0]) >= 0
        )
      })
      const depth =
        (face.depth[0] * (x0 + x1)) / 2 +
        (face.depth[1] * (y0 + y1)) / 2 +
        face.depth[2]

      if (complete && depth < closest) {
        closest = depth
        cover = face
      }
    }

    if (!cover) {
      continue
    }

    const front = cover

    tiles[tile] = tiles[tile].filter((id) => {
      if (id === front.id) {
        return true
      }

      const face = faces[id]
      const difference = face.depth.map((v, i) => v - front.depth[i])
      const hidden =
        corners.every(
          (p) => difference[0] * p[0] + difference[1] * p[1] + difference[2] > 0
        ) ||
        (difference.every((v) => v === 0) && front.id < id)

      if (hidden) {
        removedOccluded++
      }

      return !hidden
    })
  }

  return {
    faces,
    tiles,
    tileSize,
    tileWidth,
    tileHeight,
    width,
    height,
    references,
    removedOccluded,
    clippedTriangles,
    projectionMs: performance.now() - started,
    maximumTileCandidates: tiles.reduce(
      (max, tile) => Math.max(max, tile.length),
      0
    )
  }
}
