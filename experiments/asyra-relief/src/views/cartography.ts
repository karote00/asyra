import { prepareLandscape } from '../domain/landscape'
import { clamp, point, type Point } from '../domain/exercises'
import { breadth, randomSource, river, type Terrain } from '../domain/terrain'
import { extent } from '../domain/viewport'

export function polygon(path: Point[]) {
  const outline = new Path2D()

  for (const p of path) {
    outline.lineTo(p.x, p.y)
  }

  outline.closePath()

  return outline
}

function relief(ctx: CanvasRenderingContext2D, terrain: Terrain) {
  const { width, height } = extent
  const image = ctx.createImageData(width, height)
  const grain = randomSource(62)
  const { sample, elevations } = terrain

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x
      const elevation = elevations[index]
      const shade = clamp(
        (sample(x + 1, y + 1) - sample(x - 1, y - 1)) * 3.7,
        -30,
        42
      )
      const line =
        Math.floor(elevation / 6) !== Math.floor(sample(x + 1, y + 1) / 6)
      const tone = shade + grain() * 11 + (line ? 8 : 0)
      const water = elevation === 0
      const k = 4 * index

      image.data[k] = (water ? 22 : 39) + tone * 0.86 + elevation * 0.14
      image.data[k + 1] = (water ? 103 : 64) + tone
      image.data[k + 2] = (water ? 132 : 61) + tone * 0.91
      image.data[k + 3] = 255
    }
  }

  ctx.putImageData(image, 0, 0)
}

function roads(ctx: CanvasRenderingContext2D) {
  const roads = new Path2D()
  const main = new Path2D()
  const left = new Path2D(),
    right = new Path2D()

  for (let y = -10; y < 770; y += 2) {
    const x = river(y)
    const width = breadth(y)

    left.lineTo(x - width, y)
    right.lineTo(x + width, y)
    main.lineTo(x - 93 - 18 * Math.sin(y / 32), y)
    roads.lineTo(x + 81 + 21 * Math.cos(y / 18), y)
  }

  ctx.lineWidth = 1
  ctx.strokeStyle = '#77cadd92'
  ctx.stroke(left)
  ctx.stroke(right)
  main.moveTo(0, 325)
  main.bezierCurveTo(182, 371, 306, 257, 453, 285)
  main.bezierCurveTo(638, 327, 724, 203, 1000, 247)
  roads.moveTo(0, 586)
  roads.bezierCurveTo(182, 601, 308, 393, 505, 433)
  roads.bezierCurveTo(673, 468, 699, 476, 1000, 395)
  roads.moveTo(125, 0)
  roads.bezierCurveTo(323, 120, 166, 287, 283, 454)
  roads.bezierCurveTo(384, 630, 329, 657, 301, 750)
  roads.moveTo(940, 0)
  roads.bezierCurveTo(862, 225, 736, 200, 774, 433)
  roads.bezierCurveTo(806, 541, 722, 521, 716, 750)
  for (const path of [roads, main]) {
    ctx.lineWidth = path === main ? 4 : 2.8
    ctx.strokeStyle = '#1e2d2fb5'
    ctx.stroke(path)
    ctx.lineWidth = path === main ? 2.1 : 1.15
    ctx.strokeStyle = path === main ? '#ccb68eab' : '#b1b9ad8f'
    ctx.stroke(path)
  }
}

function settlements(ctx: CanvasRenderingContext2D, terrain: Terrain) {
  const random = randomSource(902)
  const blocks: Point[] = []

  for (const [x, y] of [
    [262, 440],
    [584, 182],
    [685, 419],
    [364, 268],
    [782, 296],
    [472, 558],
    [300, 350],
    [748, 566],
    [684, 342],
    [376, 88]
  ]) {
    ctx.save()
    ctx.translate(x, y)
    const angle = (random() - 0.5) * 1.1

    ctx.rotate(angle)
    for (let i = -5; i <= 5; i++) {
      for (let j = -4; j <= 4; j++) {
        if (i * i + j * j > random() * 40 + 3) {
          continue
        }

        const dx = i * 12,
          dy = j * 10
        const world = point(
          x + dx * Math.cos(angle) - dy * Math.sin(angle),
          y + dy * Math.cos(angle) + dx * Math.sin(angle)
        )

        if (terrain.sample(world.x, world.y) < 0.9) {
          continue
        }

        blocks.push(world)
        ctx.fillStyle = '#87918a33'
        ctx.fillRect(dx - 5.3, dy - 4.4, 10.6, 8.8)
        ctx.fillStyle = random() < 0.5 ? '#a9afa580' : '#959d926b'
        ctx.fillRect(dx - 4, dy - 3, 3.6, 6)
        ctx.fillRect(dx + 1.1, dy - 3, 2.7, 3)
      }
    }

    ctx.restore()
  }

  return blocks
}

export function buildAtlas(terrain: Terrain) {
  const paint = document.createElement('canvas')

  Object.assign(paint, extent)
  const ctx = paint.getContext('2d')

  if (!ctx) {
    throw new Error('Map rasterization is unavailable')
  }

  relief(ctx, terrain)
  const blocks = settlements(ctx, terrain)

  roads(ctx)
  // Preserve the plain ground before adding the hazard to the shared
  // aerial texture. The map can switch layers without rasterizing again.
  const plain = buildMap(paint, terrain, false)
  const zone = polygon(terrain.perimeter)

  ctx.fillStyle = terrain.id === 'fire' ? '#ed702ca6' : '#1d93df55'
  ctx.fill(zone)

  const marked = buildMap(paint, terrain, true)

  return {
    terrain,
    paint,
    plain,
    marked,
    landscape: prepareLandscape(terrain, blocks)
  }
}

export type Atlas = ReturnType<typeof buildAtlas>

function buildMap(
  paint: HTMLCanvasElement,
  terrain: Terrain,
  showArea: boolean
) {
  const layer = document.createElement('canvas')
  const { width, height } = extent

  layer.width = width * 2
  layer.height = height * 2
  const ctx = layer.getContext('2d')

  if (!ctx) {
    throw new Error('Map labels are unavailable')
  }

  ctx.scale(2, 2)
  ctx.drawImage(paint, 0, 0)
  ctx.fillStyle = '#08151e38'
  ctx.fillRect(0, 0, width, height)
  ctx.strokeStyle = '#c2efe91c'
  ctx.lineWidth = 0.65
  for (let i = 0; i < width; i += 75) {
    ctx.beginPath()
    ctx.moveTo(i, 0)
    ctx.lineTo(i, height)
    ctx.moveTo(0, i)
    ctx.lineTo(width, i)
    ctx.stroke()
  }

  if (showArea) {
    const zone = polygon(terrain.perimeter)
    const fire = terrain.id === 'fire'

    ctx.save()
    ctx.clip(zone)
    ctx.strokeStyle = fire ? '#ffb86799' : '#80cdff70'
    ctx.lineWidth = 1
    ctx.beginPath()
    for (let i = -height; i < width; i += 10) {
      ctx.moveTo(i, height)
      ctx.lineTo(i + height, 0)
    }

    ctx.stroke()
    ctx.restore()
    ctx.setLineDash([5, 3])
    ctx.strokeStyle = fire ? '#ffaf66' : '#86d7ff'
    ctx.lineWidth = 1.4
    ctx.stroke(zone)
    ctx.setLineDash([])
  }

  return layer
}
