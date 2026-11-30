import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from 'react'
import { BathLoading } from './bath-loading'
import { cameraAxes } from './wafer-camera'
import { orbitSpatialCamera, type SpatialCamera } from '@asyra/preset/spatial'
import {
  fieldHeight,
  fieldWidth,
  maskDistance,
  oxideRemaining,
  type EtchedDie,
  type WaferRecipe
} from '../../analysis/wafer/process'
import {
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
  const { sinYaw, cosYaw, sinTilt, cosTilt } = cameraAxes(camera)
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
    nearX: sinYaw >= 0 ? NX : 0,
    nearY: cosYaw >= 0 ? NY : 0,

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
    <g
      aria-label="Patterned photoresist"
      opacity="var(--wafer-resist-opacity, 1)"
    >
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
  stripped: boolean
  cut?: number
  section: FilmSection
}

function SurfacePlot({
  recipe,
  travel,
  stage,
  stripped,
  cut,
  section,
  camera
}: SurfaceProps & { camera: SpatialCamera }) {
  const wet = stage === 'etch' || stage === 'rinse'
  const visibleDepth =
    (fieldHeight / 2 - (cut ?? -fieldHeight / 2)) / fieldHeight
  const grid = useMemo(() => {
    const ids = new Uint16Array((NX + 1) * (NY + 1))
    const lookup = new Map<number, number>()
    const distances: number[] = []

    for (let row = 0; row <= NY; row++) {
      for (let col = 0; col <= NX; col++) {
        const d = maskDistance(
          recipe.mask,
          (col / NX - 0.5) * fieldWidth,
          (0.5 - (row / NY) * visibleDepth) * fieldHeight
        )
        let id = lookup.get(d)

        if (id === undefined) {
          id = distances.length
          distances.push(d)
          lookup.set(d, id)
        }

        ids[row * (NX + 1) + col] = id
      }
    }

    return { ids, distances }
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
  const heights = useMemo(() => {
    return grid.distances.map((d) => oxideRemaining(recipe.oxideNm, travel, d))
  }, [grid, recipe.oxideNm, travel])
  const rows = useMemo(() => {
    const heightAt = (x: number, y: number) =>
      heights[grid.ids[y * (NX + 1) + x]]

    function sameRow(a: number, b: number) {
      for (let x = 0; x <= NX; x++) {
        if (heightAt(x, a) !== heightAt(x, b)) {
          return false
        }
      }

      return true
    }

    const bands = []

    for (let y = 0; y < NY;) {
      let bottom = y + 1

      if (sameRow(y, bottom)) {
        while (bottom < NY && sameRow(y, bottom + 1)) {
          bottom++
        }
      }

      const faces: { left: number; right: number; color: string }[] = []

      for (let x = 0; x < NX;) {
        const a = heightAt(x, y),
          b = heightAt(x + 1, y),
          c = heightAt(x + 1, bottom),
          d = heightAt(x, bottom)
        let end = x + 1

        if (b === a && c === d) {
          while (
            end < NX &&
            heightAt(end + 1, y) === a &&
            heightAt(end + 1, bottom) === d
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

      bands.push({ top: y, bottom, faces })
      y = bottom
    }

    return bands
  }, [heights, grid, recipe.oxideNm])
  const polygons = useMemo(() => {
    const point = (col: number, row: number, height: number) =>
      view.point(col / NX, (row / NY) * visibleDepth, height)

    const surfacePoint = (col: number, row: number) =>
      point(
        col,
        row,
        (relief * heights[grid.ids[row * (NX + 1) + col]]) / recipe.oxideNm
      )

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

    for (let scan = 0; scan < rows.length; scan++) {
      const {
        top: y,
        bottom,
        faces: row
      } = rows[view.nearY === NY ? scan : rows.length - scan - 1]

      for (let i = 0; i < row.length; i++) {
        const { left, right, color } =
          row[view.nearX === NX ? i : row.length - i - 1]

        add(color, [
          surfacePoint(left, y),
          surfacePoint(right, y),
          surfacePoint(right, bottom),
          surfacePoint(left, bottom)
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

    function edgeWalls(alongX: boolean, limit: number) {
      const x = (i: number) => (alongX ? i : view.nearX)

      const y = (i: number) => (alongX ? view.nearY : i)

      const height = (i: number) => heights[grid.ids[y(i) * (NX + 1) + x(i)]]

      for (let i = 0; i < limit;) {
        let end = i + 1
        const h = height(i)

        if (height(end) === h) {
          while (end < limit && height(end + 1) === h) {
            end++
          }
        }

        side(x(i), y(i), x(end), y(end), alongX ? '#528e9e' : '#659fac')
        i = end
      }
    }

    edgeWalls(true, NX)
    edgeWalls(false, NY)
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
        grid.distances[grid.ids[row * (NX + 1) + col]] > 0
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
            {wet && (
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
                fillOpacity=".8"
                opacity="var(--wafer-etchant-opacity, 1)"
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
        {!stripped && resist}
        {wet && (
          <g
            aria-label="Etchant bath"
            opacity="var(--wafer-etchant-opacity, 1)"
          >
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
    grid,
    recipe.oxideNm,
    wet,
    stripped,
    heights,
    rows,
    view,
    cut,
    section,
    visibleDepth,
    relief,
    resist
  ])

  return polygons
}

export function DieSurface({
  loading,
  site,
  ...props
}: SurfaceProps & { loading?: number; site: Pick<EtchedDie, 'x' | 'y'> }) {
  const [camera, setCamera] = useState(initialCamera)
  const equipment = props.stage === 'mask' || props.stage === 'load'

  return (
    <OrbitViewport camera={camera} setCamera={setCamera} equipment={equipment}>
      <svg
        viewBox="0 0 466 260"
        role="img"
        aria-label={
          equipment
            ? 'Wafer immersion'
            : 'Three-dimensional material topography'
        }
        tabIndex={0}
        aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Home"
        className="block h-full w-full cursor-grab touch-none select-none active:cursor-grabbing focus-visible:outline focus-visible:outline-2"
      >
        <BathLoading
          progress={equipment ? (loading ?? 0) : 1}
          camera={camera}
          recipe={props.recipe}
          site={site}
        >
          <SurfacePlot
            {...props}
            stage={equipment ? 'etch' : props.stage}
            camera={camera}
          />
        </BathLoading>
      </svg>
    </OrbitViewport>
  )
}

function OrbitViewport({
  camera,
  setCamera,
  equipment,
  children
}: {
  camera: SpatialCamera
  setCamera: (camera: SpatialCamera) => void
  equipment: boolean
  children: ReactNode
}) {
  const drag = useRef<{
    target: HTMLDivElement
    id: number
    x: number
    y: number
    width: number
    height: number
    camera: SpatialCamera
  } | null>(null)

  const release = useCallback((id?: number) => {
    const active = drag.current

    if (!active || (id !== undefined && id !== active.id)) {
      return
    }

    drag.current = null
    if (active.target.hasPointerCapture(active.id)) {
      active.target.releasePointerCapture(active.id)
    }
  }, [])

  useLayoutEffect(() => () => release(), [equipment, release])

  useEffect(() => {
    const cancel = () => release()

    window.addEventListener('blur', cancel)

    return () => {
      window.removeEventListener('blur', cancel)
      cancel()
    }
  }, [release])

  return (
    <>
      <div
        className="h-[clamp(185px,62vw,320px)] sm:h-[clamp(215px,43dvh,440px)] lg:h-[clamp(360px,55dvh,580px)]"
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0) {
            return
          }

          const box = event.currentTarget.getBoundingClientRect()

          drag.current = {
            target: event.currentTarget,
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

          if (
            !(event.buttons & 1) ||
            !event.currentTarget.hasPointerCapture(event.pointerId)
          ) {
            release(event.pointerId)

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
        onPointerUp={(event) => release(event.pointerId)}
        onPointerCancel={(event) => release(event.pointerId)}
        onLostPointerCapture={(event) => release(event.pointerId)}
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
          setCamera(orbitSpatialCamera(camera, delta[0], delta[1], orbitLimits))
        }}
      >
        {children}
      </div>
      <div className="flex min-h-9 flex-wrap items-center gap-x-3 gap-y-1 border-t border-sim-viewport-divider bg-sim-viewport-bar px-[18px] py-1 text-[10px] text-sim-viewport-caption">
        <span>Drag or use arrow keys to rotate</span>
        <button
          className="touch-manipulation border-sim-viewport-divider bg-transparent px-2 py-1 text-sim-viewport-text hover:bg-sim-viewport-divider"
          disabled={camera === initialCamera}
          onPointerUp={(event) => {
            const button = event.currentTarget

            if (
              event.pointerType === 'touch' &&
              event.isPrimary &&
              button.hasPointerCapture(event.pointerId) &&
              button.contains(
                button.ownerDocument.elementFromPoint(
                  event.clientX,
                  event.clientY
                )
              )
            ) {
              setCamera(initialCamera)
            }
          }}
          onClick={() => setCamera(initialCamera)}
        >
          Reset view
        </button>
      </div>
    </>
  )
}
