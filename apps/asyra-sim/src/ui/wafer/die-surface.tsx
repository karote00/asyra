import { useMemo, useRef, useState } from 'react'
import { orbitSpatialCamera, type SpatialCamera } from '@asyra/preset/spatial'
import {
  fieldHeight,
  fieldWidth,
  maskDistance,
  oxideRemaining,
  type WaferRecipe
} from '../../analysis/wafer/process'
import {
  BathLoading,
  bathColor,
  resistColor,
  siliconColor,
  type FilmSection
} from './material-views'
import type { ProcessStage } from './use-wafer-playback'

const NX = 160,
  NY = 110

const initialCamera: SpatialCamera = {
  kind: 'camera',
  position: [0.53, 0.43, 1],
  target: [0, 0, 0],
  fov: 45,
  near: 0.01,
  far: 10
}
const orbitLimits = { minPolar: Math.PI / 12, maxPolar: Math.PI * 0.46 }

function dieProjection(
  camera: SpatialCamera,
  visibleDepth: number,
  relief: number
) {
  const [x, h, z] = camera.position
  const horizontal = Math.hypot(x, z),
    radius = Math.hypot(horizontal, h)
  const sinYaw = x / horizontal,
    cosYaw = z / horizontal
  const sinTilt = h / radius,
    cosTilt = horizontal / radius
  const width = 336,
    depth = (width * fieldHeight) / fieldWidth
  const heightSpan = relief + 39
  const spanX =
    width * Math.abs(cosYaw) + visibleDepth * depth * Math.abs(sinYaw)
  const spanY =
    sinTilt *
      (width * Math.abs(sinYaw) + visibleDepth * depth * Math.abs(cosYaw)) +
    cosTilt * heightSpan
  const scale = Math.min(1, 430 / spanX, 211 / spanY)

  return {
    nearX: x >= 0 ? NX : 0,
    nearY: z >= 0 ? NY : 0,

    point(u: number, v: number, height: number) {
      const dx = (u - 0.5) * width,
        dz = (v - visibleDepth / 2) * depth

      return [
        233 + scale * (dx * cosYaw - dz * sinYaw),
        143 +
          scale *
            ((dx * sinYaw + dz * cosYaw) * sinTilt -
              (height - (relief - 1) / 2) * cosTilt)
      ]
    }
  }
}

const pt = (p: number[]) => p.map((v) => v.toFixed(2)).join(',')

function resistCells(mask: WaferRecipe['mask'], front: number) {
  const xs = [
    ...new Set([
      -fieldWidth / 2,
      fieldWidth / 2,
      ...mask.flatMap((r) => [r.x, r.x + r.w])
    ])
  ].sort((a, b) => a - b)
  const ys = [
    ...new Set([
      front,
      fieldHeight / 2,
      ...mask.flatMap((r) => [r.y, r.y + r.h]).filter((y) => y > front)
    ])
  ].sort((a, b) => a - b)
  const cells = ys
    .slice(1)
    .map((far, j) =>
      xs
        .slice(1)
        .map(
          (right, i) =>
            maskDistance(mask, (right + xs[i]) / 2, (far + ys[j]) / 2) > 0
        )
    )

  return { xs, ys, cells }
}

function resistLayer(
  { xs, ys, cells }: ReturnType<typeof resistCells>,
  relief: number,
  view: ReturnType<typeof dieProjection>
) {
  const tops: string[] = [],
    walls: string[] = []

  const vertex = (x: number, y: number, h: number) =>
    pt(view.point(x / fieldWidth + 0.5, 0.5 - y / fieldHeight, h))

  const top = relief + 8

  function quad(a: string, b: string, c: string, d: string) {
    return 'M' + [a, b, c, d].join('L') + 'Z'
  }

  for (const [j, row] of cells.entries()) {
    for (const [i, covered] of row.entries()) {
      if (!covered) {
        continue
      }

      const [left, right] = [xs[i], xs[i + 1]],
        [near, far] = [ys[j], ys[j + 1]]
      const a = vertex(left, near, top),
        b = vertex(right, near, top),
        c = vertex(right, far, top)

      tops.push(quad(a, b, c, vertex(left, far, top)))
      const nearSide = view.nearY === NY
      const rightSide = view.nearX === NX

      if (!cells[j + (nearSide ? -1 : 1)]?.[i]) {
        const y = nearSide ? near : far

        walls.push(
          quad(
            vertex(left, y, top),
            vertex(right, y, top),
            vertex(right, y, relief),
            vertex(left, y, relief)
          )
        )
      }

      if (!row[i + (rightSide ? 1 : -1)]) {
        const x = rightSide ? right : left

        walls.push(
          quad(
            vertex(x, near, top),
            vertex(x, far, top),
            vertex(x, far, relief),
            vertex(x, near, relief)
          )
        )
      }
    }
  }

  return (
    <g aria-label="Patterned photoresist">
      <path
        d={walls.join('')}
        fill="#c58d46"
        stroke="#c58d46"
        strokeWidth=".1"
      />
      <path
        d={tops.join('')}
        fill={resistColor}
        stroke={resistColor}
        strokeWidth=".15"
      />
    </g>
  )
}

/** A quantitative axonometric surface plot. Vertex heights and colors sample the same field used for metrology. */
interface SurfaceProps {
  recipe: WaferRecipe
  travel: number
  stage: ProcessStage
  cut?: number
  section: FilmSection
}

function SurfacePlot({
  recipe,
  travel,
  stage,
  cut,
  section,
  camera
}: SurfaceProps & { camera: SpatialCamera }) {
  const visibleDepth =
    (fieldHeight / 2 - (cut ?? -fieldHeight / 2)) / fieldHeight
  const distances = useMemo(() => {
    const values = new Float64Array((NX + 1) * (NY + 1))

    for (let row = 0; row <= NY; row++) {
      for (let col = 0; col <= NX; col++) {
        values[row * (NX + 1) + col] = maskDistance(
          recipe.mask,
          (col / NX - 0.5) * fieldWidth,
          (0.5 - (row / NY) * visibleDepth) * fieldHeight
        )
      }
    }

    return values
  }, [recipe.mask, visibleDepth])
  const relief =
    cut === undefined
      ? 0.02 * recipe.oxideNm
      : Math.min(54, 0.06 * recipe.oxideNm)
  const view = useMemo(
    () => dieProjection(camera, visibleDepth, relief),
    [camera, visibleDepth, relief]
  )
  const maskCells = useMemo(
    () => resistCells(recipe.mask, cut ?? -fieldHeight / 2),
    [recipe.mask, cut]
  )
  const resist = useMemo(
    () => resistLayer(maskCells, relief, view),
    [maskCells, relief, view]
  )
  const heights = useMemo(
    () => distances.map((d) => oxideRemaining(recipe.oxideNm, travel, d)),
    [distances, recipe.oxideNm, travel]
  )
  const rows = useMemo(() => {
    const heightAt = (x: number, y: number) => heights[y * (NX + 1) + x]

    // Camera motion changes painter order, but not which cells share height and color.
    return Array.from({ length: NY }, (_, y) => {
      const faces: { left: number; right: number; color: string }[] = []

      for (let x = 0; x < NX;) {
        const a = heightAt(x, y),
          b = heightAt(x + 1, y),
          c = heightAt(x + 1, y + 1),
          d = heightAt(x, y + 1)
        let end = x + 1

        if (b === a && c === a && d === a) {
          while (
            end < NX &&
            heightAt(end + 1, y) === a &&
            heightAt(end + 1, y + 1) === a
          ) {
            end++
          }
        }

        const average = (a + b + c + d) / 4
        let color = siliconColor

        if (average > 0) {
          const k = Math.round((12 * average) / recipe.oxideNm) / 12

          color = `rgb(${Math.round(65 + 52 * k)},${Math.round(131 + 58 * k)},${Math.round(148 + 55 * k)})`
        }

        faces.push({ left: x, right: end, color })
        x = end
      }

      return faces
    })
  }, [heights, recipe.oxideNm])
  const polygons = useMemo(() => {
    const point = (col: number, row: number, height: number) =>
      view.point(col / NX, (row / NY) * visibleDepth, height)

    const surfacePoint = (col: number, row: number) =>
      point(col, row, (relief * heights[row * (NX + 1) + col]) / recipe.oxideNm)

    // Merge runs of like material and constant height along each scanline. Sloped faces keep their individual vertices.
    const groups: { color: string; paths: string[] }[] = []

    function add(color: string, points: number[][]) {
      let group = groups.at(-1)

      if (!group || group.color !== color) {
        group = { color, paths: [] }
        groups.push(group)
      }

      group.paths.push('M' + points.map(pt).join('L') + 'Z')
    }

    for (let scan = 0; scan < NY; scan++) {
      const y = view.nearY === NY ? scan : NY - scan - 1
      const row = rows[y]

      for (let i = 0; i < row.length; i++) {
        const { left, right, color } =
          row[view.nearX === NX ? i : row.length - i - 1]

        add(color, [
          surfacePoint(left, y),
          surfacePoint(right, y),
          surfacePoint(right, y + 1),
          surfacePoint(left, y + 1)
        ])
      }
    }

    function side(x: number, y: number, u: number, v: number, color: string) {
      add(color, [
        surfacePoint(x, y),
        surfacePoint(u, v),
        point(u, v, 0),
        point(x, y, 0)
      ])
    }

    for (let col = 0; col < NX; col++) {
      side(col, view.nearY, col + 1, view.nearY, '#528e9e')
    }

    for (let row = 0; row < NY; row++) {
      side(view.nearX, row, view.nearX, row + 1, '#659fac')
    }

    const { nearX, nearY } = view
    const base = [
      point(NX - nearX, nearY, 0),
      point(nearX, nearY, 0),
      point(nearX, NY - nearY, 0),
      point(nearX, NY - nearY, -20),
      point(nearX, nearY, -20),
      point(NX - nearX, nearY, -20)
    ]
    const face = section.map(({ x, height }) =>
      pt(
        point(
          (x / fieldWidth + 0.5) * NX,
          NY,
          (relief * height) / recipe.oxideNm
        )
      )
    )
    const interfacePath = 'M' + face.join('L')
    const renderCut = cut !== undefined && nearY === NY
    const liquidTop = relief + 19
    const liquidSurface = [
      point(0, 0, liquidTop),
      point(NX, 0, liquidTop),
      point(NX, NY, liquidTop),
      point(0, NY, liquidTop)
    ]

    const liquidBoundary = (col: number, row: number) =>
      pt(
        distances[row * (NX + 1) + col] > 0
          ? point(col, row, relief + 8)
          : surfacePoint(col, row)
      )

    const sideEdge = Array.from({ length: NY + 1 }, (_, row) =>
      liquidBoundary(nearX, row)
    )
    const liquidEdge = !renderCut
      ? Array.from({ length: NX + 1 }, (_, col) => liquidBoundary(col, nearY))
      : section.map(({ x, inOpening, height }) =>
          pt(
            point(
              (x / fieldWidth + 0.5) * NX,
              NY,
              inOpening ? (relief * height) / recipe.oxideNm : relief + 8
            )
          )
        )

    return (
      <>
        <path d={'M' + base.map(pt).join('L') + 'Z'} fill={siliconColor} />
        {groups.map(({ color, paths }, i) => (
          <path
            key={i}
            d={paths.join('')}
            fill={color}
            stroke={color}
            strokeWidth=".2"
            strokeLinejoin="round"
          />
        ))}
        {renderCut && (
          <g>
            <path
              d={
                interfacePath +
                'L' +
                pt(point(NX, NY, 0)) +
                'L' +
                pt(point(0, NY, 0)) +
                'Z'
              }
              fill="#538e9f"
            />
            {stage === 'etch' && (
              <path
                d={
                  interfacePath +
                  'L' +
                  pt(point(NX, NY, relief)) +
                  'L' +
                  pt(point(0, NY, relief)) +
                  'Z'
                }
                fill={bathColor}
                opacity=".8"
              />
            )}
            <path
              data-testid="oxide-interface"
              d={interfacePath}
              fill="none"
              stroke="#164b5b"
              strokeWidth="1.25"
              strokeLinejoin="round"
            />
          </g>
        )}
        {stage !== 'strip' && resist}
        {stage === 'etch' && (
          <g aria-label="Etchant bath">
            <polygon
              points={liquidSurface.map(pt).join(' ')}
              fill={bathColor}
              fillOpacity=".18"
              stroke="#479dcc"
              strokeWidth=".65"
            />
            <path
              d={
                'M' +
                sideEdge.join('L') +
                'L' +
                pt(point(nearX, NY, liquidTop)) +
                'L' +
                pt(point(nearX, 0, liquidTop)) +
                'Z'
              }
              fill={bathColor}
              fillOpacity=".35"
            />
            <path
              d={
                'M' +
                liquidEdge.join('L') +
                'L' +
                pt(point(NX, nearY, liquidTop)) +
                'L' +
                pt(point(0, nearY, liquidTop)) +
                'Z'
              }
              fill={bathColor}
              fillOpacity=".45"
            />
          </g>
        )}
      </>
    )
  }, [
    distances,
    recipe.oxideNm,
    stage,
    heights,
    rows,
    view,
    cut,
    section,
    visibleDepth,
    relief,
    resist
  ])

  return (
    <svg
      viewBox="0 0 466 260"
      role="img"
      aria-label="Three-dimensional material topography"
      tabIndex={0}
      aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Home"
      className="block w-full cursor-grab touch-none select-none active:cursor-grabbing focus-visible:outline focus-visible:outline-2"
    >
      {polygons}
      {stage === 'etch' && (
        <g fill="#205d80">
          <text x="436" y="20" textAnchor="end" fontSize="14" fontWeight="600">
            Buffered oxide etchant
          </text>
          <path
            d={`M327 25 L302 31 L${pt(view.point(0.5, view.nearY === NY ? 0 : visibleDepth, relief + 19))}`}
            stroke="#287da9"
            fill="none"
          />
        </g>
      )}
    </svg>
  )
}

export function DieSurface({
  loading,
  ...props
}: SurfaceProps & { loading?: number }) {
  const [camera, setCamera] = useState(initialCamera)
  const drag = useRef<{
    id: number
    x: number
    y: number
    width: number
    height: number
    camera: SpatialCamera
  } | null>(null)

  if (loading !== undefined) {
    return <BathLoading progress={loading} />
  }

  return (
    <>
      <div
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0) {
            return
          }

          const box = event.currentTarget.getBoundingClientRect()

          drag.current = {
            id: event.pointerId,
            x: event.clientX,
            y: event.clientY,
            width: box.width,
            height: box.height,
            camera
          }
          event.currentTarget.setPointerCapture(event.pointerId)
        }}
        onPointerMove={(event) => {
          const start = drag.current

          if (!start || start.id !== event.pointerId) {
            return
          }

          setCamera(
            orbitSpatialCamera(
              start.camera,
              ((start.x - event.clientX) * 2 * Math.PI) / start.width,
              ((start.y - event.clientY) * Math.PI) / start.height,
              orbitLimits
            )
          )
        }}
        onLostPointerCapture={(event) => {
          if (drag.current?.id === event.pointerId) {
            drag.current = null
          }
        }}
        onKeyDown={(event) => {
          if (event.key === 'Home') {
            event.preventDefault()
            setCamera(initialCamera)

            return
          }

          const step = Math.PI / 12
          const delta = {
            ArrowLeft: [-step, 0],
            ArrowRight: [step, 0],
            ArrowUp: [0, -step],
            ArrowDown: [0, step]
          }[event.key]

          if (!delta) {
            return
          }

          event.preventDefault()
          setCamera((current) =>
            orbitSpatialCamera(current, delta[0], delta[1], orbitLimits)
          )
        }}
      >
        <SurfacePlot {...props} camera={camera} />
      </div>
      <div className="flex items-center justify-between gap-2 px-3 pb-2 text-xs text-sim-muted">
        <span>Drag or use arrow keys to rotate</span>
        <button
          disabled={camera === initialCamera}
          onClick={() => setCamera(initialCamera)}
        >
          Reset view
        </button>
      </div>
    </>
  )
}
