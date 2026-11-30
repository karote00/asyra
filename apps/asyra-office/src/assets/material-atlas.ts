import {
  readSpatialSurface,
  type SpatialSurface
} from '@asyra/preset/spatial-contract'
import type { Mesh, Vec } from './geometry'

export type AlbedoSampler = (position: Vec, normal: Vec) => readonly number[]

export const rgb = (color: number) =>
  [16, 8, 0].map((shift) => ((color >> shift) & 255) / 255)

const linear = (c: number) =>
  c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4

const srgb = (c: number) =>
  c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055

export function woodGrain(x: number, y: number) {
  const phase =
    2 * Math.PI * (y / 0.022 + 0.04 * Math.sin((2 * Math.PI * x) / 0.37))

  return ((1 + Math.sin(phase)) / 2) ** 10
}

/** Recipe colours mix in authored sRGB; the engine decodes the finished map. */
export function woodAlbedo(p: Vec, n: Vec, base = 0xd5b587, grain = 0xbd986b) {
  const a = Math.max(n[2], 0),
    b = Math.hypot(n[0], n[1])
  const weight =
    (a * woodGrain(p[0], p[1]) + b * woodGrain(p[0], p[2])) /
    (Math.abs(n[2]) + b)
  const secondary = rgb(grain)

  return rgb(base).map(
    (c, i) => c * (1 - 0.18 * weight) + secondary[i] * 0.18 * weight
  )
}

export function weaveAlbedo(p: Vec, n: Vec, color = 0xd4ac57) {
  const [x, y, z] = n.map(Math.abs)
  let axes = [0, 1]

  if (y >= x && y >= z) {
    axes = [0, 2]
  } else if (x >= z) {
    axes = [1, 2]
  }

  const line = axes.some(
    (i) => p[i] - 0.002 * Math.floor(p[i] / 0.002) < 0.00012
  )

  return rgb(color).map((c) => srgb(linear(c) * (line ? 0.9 : 1)))
}

/** Bake intrinsic colour only. Runs at preparation, never at camera presentation. */
export function materialAtlas(
  mesh: Mesh,
  sample: AlbedoSampler,
  base: number,
  scale: Vec = [1, 1, 1]
): SpatialSurface {
  const size = 512,
    pixels = size * size
  const albedo = Array.from({ length: pixels }, () => [
    ...rgb(base).map((v) => Math.round(v * 255)),
    255
  ]).flat()
  const normals = Array.from({ length: pixels }, () => [
    128, 128, 255, 255
  ]).flat()
  const filled = new Uint8Array(pixels)

  for (let face = 0; face < mesh.indices.length; face += 3) {
    const ids = mesh.indices.slice(face, face + 3)
    const uv = ids.map((i) =>
      mesh.uvs.slice(i * 2, i * 2 + 2).map((v) => v * size)
    )
    const [a, b, c] = uv
    const det = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])

    if (Math.abs(det) < 1e-10) {
      continue
    }

    const minX = Math.max(0, Math.floor(Math.min(...uv.map((v) => v[0]))))
    const maxX = Math.min(size - 1, Math.ceil(Math.max(...uv.map((v) => v[0]))))
    const minY = Math.max(0, Math.floor(Math.min(...uv.map((v) => v[1]))))
    const maxY = Math.min(size - 1, Math.ceil(Math.max(...uv.map((v) => v[1]))))

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const u =
          ((b[1] - c[1]) * (x + 0.5 - c[0]) +
            (c[0] - b[0]) * (y + 0.5 - c[1])) /
          det
        const v =
          ((c[1] - a[1]) * (x + 0.5 - c[0]) +
            (a[0] - c[0]) * (y + 0.5 - c[1])) /
          det

        if (Math.min(u, v, 1 - u - v) < -1e-6) {
          continue
        }

        const sum = [0, 0, 0]

        // Subpixel filtering keeps the 0.12 mm weave from turning into moire.
        for (const dx of [-0.375, -0.125, 0.125, 0.375]) {
          for (const dy of [-0.375, -0.125, 0.125, 0.375]) {
            const su = u + ((b[1] - c[1]) * dx + (c[0] - b[0]) * dy) / det
            const sv = v + ((c[1] - a[1]) * dx + (a[0] - c[0]) * dy) / det
            const weights = [su, sv, 1 - su - sv]
            const p = [0, 1, 2].map((axis) =>
              ids.reduce(
                (acc, id, k) =>
                  acc + mesh.positions[id * 3 + axis] * weights[k],
                0
              )
            ) as Vec
            const n = [0, 1, 2].map((axis) =>
              ids.reduce(
                (acc, id, k) =>
                  acc + (mesh.normals?.[id * 3 + axis] ?? 0) * weights[k],
                0
              )
            ) as Vec
            const values = sample(
              p.map((value, axis) => value * scale[axis]) as Vec,
              n
            )

            for (let channel = 0; channel < 3; channel++) {
              sum[channel] += linear(values[channel]) / 16
            }
          }
        }

        const index = y * size + x

        for (let channel = 0; channel < 3; channel++) {
          albedo[index * 4 + channel] = Math.round(srgb(sum[channel]) * 255)
        }

        filled[index] = 1
      }
    }
  }

  // Eight texels of nearest occupied colour; normals remain flat and unlit.
  let frontier = Array.from({ length: pixels }, (_, i) => i).filter(
    (i) => filled[i]
  )

  for (let pass = 0; pass < 8; pass++) {
    const next: number[] = []

    for (const index of frontier) {
      const x = index % size,
        y = Math.floor(index / size)

      for (const [dx, dy] of [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1]
      ]) {
        if (x + dx < 0 || x + dx >= size || y + dy < 0 || y + dy >= size) {
          continue
        }

        const target = (y + dy) * size + x + dx

        if (filled[target]) {
          continue
        }

        filled[target] = 1
        for (let channel = 0; channel < 3; channel++) {
          albedo[target * 4 + channel] = albedo[index * 4 + channel]
        }

        next.push(target)
      }
    }

    frontier = next
  }

  return readSpatialSurface({ width: size, height: size, albedo, normals })
}
