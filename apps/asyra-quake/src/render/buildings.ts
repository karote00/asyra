import {
  BoxGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  SRGBColorSpace
} from 'three'
import { sites, rng, surface, river } from '../domain/district'
import { palette, type Atlas } from './atlas'

export function buildings(atlas: Atlas) {
  const facade = document.createElement('canvas')

  facade.width = 128
  facade.height = 128
  const ctx = facade.getContext('2d')

  if (!ctx) {
    throw new Error('Facade surface unavailable')
  }

  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, 128, 128)
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      ctx.fillStyle = (x + y) % 4 ? '#78868c' : '#96a5aa'
      ctx.fillRect(x * 16 + 2, y * 16 + 4, 13, 8)
    }
  }

  const map = new CanvasTexture(facade)

  map.colorSpace = SRGBColorSpace

  const group = new Group()
  const matrix = new Matrix4(),
    tint = new Color()
  const box = new BoxGeometry()
  const wall = new MeshLambertMaterial({ map }),
    roof = new MeshLambertMaterial()
  const cone = new ConeGeometry(1, 1, 6)

  function pose(
    i: number,
    z: number,
    h: number,
    color: number,
    put: (part: number, matrix: Matrix4, tint: Color) => void,
    delta: number
  ) {
    const { x, y, width: w, depth: d } = atlas.blocks[i]
    const fill = tint.setHex(color)

    matrix.set(
      w,
      delta,
      0,
      x + delta / 2,
      0,
      h,
      0,
      z + h / 2 - 0.8,
      0,
      0,
      d,
      y,
      0,
      0,
      0,
      1
    )

    put(0, matrix, fill)
    put(
      1,
      matrix
        .makeScale(w + 0.5, 1.1, d + 0.5)
        .setPosition(x + delta, z + h - 0.5, y),
      fill
    )
    put(
      2,
      matrix
        .makeScale(w * 0.42, h * 0.06 + 0.55, d * 0.38)
        .setPosition(x + delta - w * 0.14, z + h + 0.65, y - 1),
      fill.multiplyScalar(0.76)
    )
  }

  // Immutable batches stay resident. A phase change swaps visibility without
  // resubmitting matrices for the entire district to a busy WebGL driver.
  const districts = [0, 1, 2].map((stage) => {
    const batch = new Group()
    const count = atlas.blocks.length - sites.length
    const walls = new InstancedMesh(box, wall, count)
    const caps = new InstancedMesh(box, roof, count * 2)
    const random = rng(877)
    const trees = new InstancedMesh(cone, roof, 1600)
    let t = 0

    for (let i = 0; i < 1600; i++) {
      const x = (random() - 0.5) * 1000,
        y = (random() - 0.5) * 720

      if (
        Math.abs(x - river(y)) < 23 ||
        (Math.abs(x) < 276 && Math.abs(y) < 215)
      ) {
        continue
      }

      const h = 3 + random() * 8

      trees.setMatrixAt(
        t,
        matrix
          .makeScale(h * 0.38, h, h * 0.38)
          .setPosition(x, surface({ x, y }, stage) + h * 0.45, y)
      )
      trees.setColorAt(t++, new Color(i % 2 ? 0x39735f : 0x557748))
    }

    trees.count = t

    for (let i = sites.length; i < atlas.blocks.length; i++) {
      const b = atlas.blocks[i],
        index = i - sites.length

      pose(
        i,
        surface(b, stage),
        b.h,
        palette[b.shade],
        (part, m, color) => {
          const mesh = part ? caps : walls
          const target = part ? index * 2 + part - 1 : index

          mesh.setMatrixAt(target, m)
          mesh.setColorAt(target, color)
        },
        0
      )
    }

    batch.add(walls, caps, trees)
    group.add(batch)

    return batch
  })

  // Each landmark has a sheared wall and two translated roof parts. Three
  // uploads their transforms as draw uniforms, never as an instance array.
  const landmarks = sites.map(() => {
    const parts = [wall.clone(), roof.clone(), roof.clone()].map((material) => {
      const part = new Mesh(box, material)

      part.matrixAutoUpdate = false
      group.add(part)

      return part
    })

    return (index: number, m: Matrix4, color: Color) => {
      const part = parts[index]

      part.matrix.copy(m)
      // The Asyra scene commits only registered transforms automatically.
      // Update the extension's changed meshes and leave static batches alone.
      part.updateMatrixWorld(true)
      part.material.color.copy(color)
    }
  })

  return {
    group,

    place(i: number, z: number, h: number, color: number, delta: number) {
      pose(i, z, h, color, landmarks[i], delta)
    },

    district(stage: number) {
      districts.forEach((batch, index) => {
        batch.visible = index === stage
      })
    },

    dispose: () => map.dispose()
  }
}
