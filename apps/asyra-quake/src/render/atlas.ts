import {
  xRoads,
  yRoads,
  fault,
  height,
  river,
  sites,
  rng,
  damage,
  levelLoss,
  clamp,
  point,
  type Point
} from '../domain/district'
import { nodes, shelters } from '../domain/routes'
export const span = 1080,
  depth = 792
const scale = 1.5

export interface Block extends Point {
  width: number
  depth: number
  h: number
  shade: number
  site: number
}

export function fabric() {
  const random = rng(107)
  const blocks: Block[] = sites.map((p, i) => ({
    ...p,
    site: i,
    width: 52,
    depth: 36,
    h: p.levels * 5,
    shade: 0
  }))

  for (let row = -1; row < 5; row++) {
    for (let col = -1; col < 7; col++) {
      const cx = -210 + col * 100,
        cy = -160 + row * 100

      if (Math.abs(cx - river(cy)) < 33 || cy < -200) {
        continue
      }

      const landmark = sites.some((s) => s.x === cx && s.y === cy)

      for (let j = -1; j <= 1; j++) {
        for (let k = -1; k <= 1; k++) {
          const x = cx + j * 27 + random() * 4 - 2,
            y = cy + k * 26 + random() * 4 - 2

          if (
            landmark ||
            shelters.some(
              (id) => Math.hypot(x - nodes[id].x, y - nodes[id].y) < 47
            ) ||
            Math.abs(x - river(y)) < 38 ||
            random() < 0.17
          ) {
            continue
          }

          const h = 5 + Math.floor(random() ** 2 * 6) * 4

          blocks.push({
            x,
            y,
            width: 12 + 8 * random(),
            depth: 10 + 10 * random(),
            h,
            shade: Math.floor(random() * 5),
            site: -1
          })
        }
      }
    }
  }

  return blocks
}

function raster() {
  const canvas = document.createElement('canvas')

  canvas.width = span * scale
  canvas.height = depth * scale
  const ctx = canvas.getContext('2d')

  if (!ctx) {
    throw new Error('Raster context unavailable')
  }

  ctx.setTransform(scale, 0, 0, scale, canvas.width / 2, canvas.height / 2)

  return { canvas, ctx }
}

type Ctx = CanvasRenderingContext2D

function stroke(c: Ctx, points: Point[], color: string, w: number) {
  c.beginPath()
  for (const p of points) {
    c.lineTo(p.x, p.y)
  }

  c.strokeStyle = color
  c.lineWidth = w
  c.stroke()
}

function landscape(blocks: Block[]) {
  const { canvas, ctx: c } = raster()
  const random = rng(470)
  const pixels = c.createImageData(canvas.width, canvas.height)

  for (let j = 0, k = 0; j < canvas.height; j++) {
    const y = j / scale - depth / 2

    for (let i = 0; i < canvas.width; i++, k += 4) {
      const x = i / scale - span / 2
      const lift = height(x, y)
      const noise = (random() - 0.5) * 19 + Math.sin(y / 11 + x / 29) * 4
      const shade =
        clamp(0.6 + (lift - height(x + 3, y + 3)) * 0.12, 0.1, 1.2) * 58 + noise
      const green = clamp((lift - 9) / 28, 0, 1)

      pixels.data[k] = 120 + shade - 70 * green
      pixels.data[k + 1] = 137 + shade - 48 * green
      pixels.data[k + 2] = 112 + shade - 47 * green
      pixels.data[k + 3] = 255
    }
  }

  c.putImageData(pixels, 0, 0)
  for (let i = 0; i < 25000; i++) {
    const x = (random() - 0.5) * span,
      y = (random() - 0.5) * depth

    if (y > -200 && y < 240 && x > -295 && x < 355 && random() > 0.08) {
      continue
    }

    c.beginPath()
    c.arc(x, y, 1 + random() * 4, 0, Math.PI * 2)
    c.fillStyle = random() < 0.5 ? '#24473666' : '#71926588'
    c.fill()
  }

  const channel = Array.from({ length: 161 }, (_, i) =>
    point(river(i * 5 - 400), i * 5 - 400)
  )

  stroke(c, channel, '#dbd0aa', 48)
  stroke(c, channel, '#6aafba', 39)
  stroke(c, channel, '#45899e', 31)
  for (let i = 0; i < 450; i++) {
    const y = random() * depth - depth / 2
    const x = river(y) + (random() - 0.5) * 30

    stroke(
      c,
      [point(x, y), point(x + 0.25, y + random() * 9)],
      '#d2faff55',
      0.55
    )
  }

  function road(a: Point, b: Point, w: number) {
    stroke(c, [a, b], '#c2c1b1', w + 3)
    stroke(c, [a, b], '#6d777b', w)
    c.setLineDash([4, 4])
    stroke(c, [a, b], '#f7ecbcbd', 0.9)
    c.setLineDash([])
  }

  for (const x of xRoads) {
    road(point(x, -320), point(x, 330), 9)
  }

  for (const y of yRoads) {
    road(point(-410, y), point(445, y), y === -10 ? 14 : 9)
  }

  for (const b of blocks) {
    const x = b.x - b.width / 2,
      y = b.y - b.depth / 2

    c.fillStyle = '#c6c4ae'
    c.fillRect(x - 3, y - 3, b.width + 6, b.depth + 6)
    c.fillStyle = '#23354366'
    c.fillRect(x + b.h * 0.35, y + b.h * 0.41, b.width, b.depth)
  }

  for (const id of shelters) {
    const p = nodes[id]

    c.fillStyle = '#628e63'
    c.beginPath()
    c.arc(p.x, p.y, 21, 0, Math.PI * 2)
    c.fill()
    c.strokeStyle = '#f7f2c3'
    c.lineWidth = 1
    c.stroke()
    c.fillStyle = '#e1edce'
    c.fillRect(p.x - 8, p.y - 2, 16, 4)
    c.fillRect(p.x - 2, p.y - 8, 4, 16)
  }

  return canvas
}

export const palette = [0xded7c4, 0xa7bbc3, 0xf2e9d9, 0xe3b999, 0xc2c6bd]

export function buildAtlas() {
  const blocks = fabric()
  const ground = landscape(blocks)
  const cache = new Map<number, HTMLCanvasElement>()

  function shot(stage: number, retrofit: boolean) {
    const key = stage === 0 ? 0 : stage + (retrofit ? 2 : 0)
    const prior = cache.get(key)

    if (prior) {
      return prior
    }

    const { canvas, ctx: c } = raster()

    c.drawImage(ground, -span / 2, -depth / 2, span, depth)
    const random = rng(150),
      states = damage(stage, retrofit)

    for (const b of blocks) {
      const { x, y, width: w, depth: d } = b
      const loss = b.site < 0 ? 0 : levelLoss[states[b.site]]

      c.fillStyle = loss > 0 ? '#aa7654' : '#c0c7c3'
      c.fillRect(x - w / 2, y - d / 2, w, d)
      c.strokeStyle = '#34443e'
      c.lineWidth = 0.8
      c.strokeRect(x - w / 2, y - d / 2, w, d)
      c.fillStyle = '#e3ded0'
      c.fillRect(x - w * 0.39, y - d * 0.4, w * 0.5, d * 0.38)
      if (loss) {
        for (let i = 0; i < loss * 160; i++) {
          c.fillStyle = i % 3 ? '#76695b' : '#ddb68c'
          c.fillRect(
            x + (random() - 0.5) * (w + 9),
            y + (random() - 0.5) * (d + 9),
            2 + random() * 4,
            2 + random() * 4
          )
        }
      }
    }

    if (stage) {
      const line = Array.from({ length: 210 }, (_, i) =>
        point(fault(i * 4 - 410), i * 4 - 410)
      )

      stroke(c, line, '#a78868', stage * 2 + 6)
      stroke(c, line, '#4d3530', stage + 2)
    }

    c.fillStyle = '#102e4990'
    c.fillRect(-span / 2, -depth / 2, span, depth)
    cache.set(key, canvas)

    return canvas
  }

  for (const stage of [0, 1, 2]) {
    shot(stage, false)
  }

  return { blocks, ground, shot }
}

export type Atlas = ReturnType<typeof buildAtlas>
