import {
  readSpatialSurface,
  type SpatialSurface
} from '@asyra/preset/spatial-contract'
import type { Mesh, Vec } from './geometry'

export type LinearSampler = (position: Vec, normal: Vec) => readonly number[]

export const rgb = (color: number) =>
  [16, 8, 0].map((shift) => ((color >> shift) & 255) / 255)

const linear = (c: number) =>
  c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4

export const srgb = (c: number) =>
  c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055

export function woodGrain(x: number, y: number) {
  const phase =
    2 * Math.PI * (y / 0.022 + 0.04 * Math.sin((2 * Math.PI * x) / 0.37))

  return ((1 + Math.sin(phase)) / 2) ** 10
}

/** Recipe colours mix in authored sRGB; the engine decodes the finished map. */
export function createWoodSampler(
  base = 0xd5b587,
  grain = 0xbd986b
): LinearSampler {
  const primary = rgb(base)
  const secondary = rgb(grain)
  const flat = primary.map(linear)

  return (p, n) => {
    const a = Math.max(n[2], 0)
    const b = Math.hypot(n[0], n[1])
    const top = a === 0 ? 0 : a * woodGrain(p[0], p[1])
    const side = b === 0 ? 0 : b * woodGrain(p[0], p[2])
    const weight = (top + side) / (Math.abs(n[2]) + b)

    if (weight === 0) {
      return flat
    }

    return [
      linear(primary[0] * (1 - 0.18 * weight) + secondary[0] * 0.18 * weight),
      linear(primary[1] * (1 - 0.18 * weight) + secondary[1] * 0.18 * weight),
      linear(primary[2] * (1 - 0.18 * weight) + secondary[2] * 0.18 * weight)
    ]
  }
}

const crossesThread = (v: number) => v - 0.002 * Math.floor(v / 0.002) < 0.00012

export function createWeaveSampler(
  color = 0xd4ac57,
  scale: Vec = [1, 1, 1]
): LinearSampler {
  const plain = rgb(color).map(linear)
  const thread = plain.map((c) => c * 0.9)

  return (p, n) => {
    const x = Math.abs(n[0] / scale[0])
    const y = Math.abs(n[1] / scale[1])
    const z = Math.abs(n[2] / scale[2])

    if (y >= x && y >= z) {
      return crossesThread(p[0]) || crossesThread(p[2]) ? thread : plain
    }

    if (x >= z) {
      return crossesThread(p[1]) || crossesThread(p[2]) ? thread : plain
    }

    return crossesThread(p[0]) || crossesThread(p[1]) ? thread : plain
  }
}

const offsets = [-0.375, -0.125, 0.125, 0.375]
const neighbors = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1]
]

/** Bake intrinsic colour only. Runs at preparation, never at camera presentation. */
export function materialAtlas(
  mesh: Mesh,
  sample: LinearSampler,
  base: number,
  scale: Vec = [1, 1, 1]
): SpatialSurface {
  const size = 512,
    pixels = size * size
  const albedo = new Array<number>(pixels * 4)
  const normals = new Array<number>(pixels * 4)
  const [red, green, blue] = rgb(base).map((v) => Math.round(v * 255))

  for (let i = 0; i < albedo.length; i += 4) {
    albedo[i] = red
    albedo[i + 1] = green
    albedo[i + 2] = blue
    albedo[i + 3] = 255
    normals[i] = 128
    normals[i + 1] = 128
    normals[i + 2] = 255
    normals[i + 3] = 255
  }

  // Scratch coordinates belong to this bake and are consumed synchronously.
  const p: Vec = [0, 0, 0]
  const n: Vec = [0, 0, 0]
  const filled = new Uint8Array(pixels)
  const du = new Float64Array(offsets.length ** 2)
  const dv = new Float64Array(du.length)

  for (let face = 0; face < mesh.indices.length; face += 3) {
    const ids = mesh.indices.slice(face, face + 3)
    const uv = ids.map((i) =>
      mesh.uvs.slice(i * 2, i * 2 + 2).map((v) => v * size)
    )
    const [a, b, c] = uv
    const [i0, i1, i2] = ids.map((id) => id * 3)
    const { positions, normals: sourceNormals } = mesh
    const det = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])

    if (Math.abs(det) < 1e-10) {
      continue
    }

    // The 4 by 4 filter has the same barycentric offsets across this triangle.
    let tap = 0

    for (const dx of offsets) {
      for (const dy of offsets) {
        du[tap] = ((b[1] - c[1]) * dx + (c[0] - b[0]) * dy) / det
        dv[tap] = ((c[1] - a[1]) * dx + (a[0] - c[0]) * dy) / det
        tap++
      }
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
        for (let k = 0; k < du.length; k++) {
          const su = u + du[k]
          const sv = v + dv[k]
          const sw = 1 - su - sv

          for (let axis = 0; axis < 3; axis++) {
            p[axis] =
              (positions[i0 + axis] * su +
                positions[i1 + axis] * sv +
                positions[i2 + axis] * sw) *
              scale[axis]
            n[axis] = sourceNormals
              ? sourceNormals[i0 + axis] * su +
                sourceNormals[i1 + axis] * sv +
                sourceNormals[i2 + axis] * sw
              : 0
          }

          const values = sample(p, n)

          for (let channel = 0; channel < 3; channel++) {
            sum[channel] += values[channel] / du.length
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
  let frontier: number[] = []

  for (let i = 0; i < pixels; i++) {
    if (filled[i]) {
      frontier.push(i)
    }
  }

  for (let pass = 0; pass < 8; pass++) {
    const next: number[] = []

    for (const index of frontier) {
      const x = index % size,
        y = Math.floor(index / size)

      for (const [dx, dy] of neighbors) {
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
