import type { ProcessStage } from './use-wafer-playback'
import { useMemo } from 'react'
import {
  fieldHeight,
  fieldWidth,
  maskDistance,
  oxideRemaining,
  type WaferRecipe,
  type EtchedDie
} from '../../analysis/wafer/process'

export const filmColor = '#75bdcb',
  siliconColor = '#37465e',
  resistColor = '#e5ad61'

export const bathColor = '#70b4ef'

/** Equipment-scale side view before the measured bath exposure starts. */
export function BathLoading({ progress }: { progress: number }) {
  const fillEnd = 0.6
  const fill = Math.min(1, progress / fillEnd)
  const drop = Math.max(0, (progress - fillEnd) / (1 - fillEnd))
  const tankBottom = 208
  const level = tankBottom - 58 * Math.max(0, (fill - 0.08) / 0.92)
  const waferY = 94 + 61 * drop
  const streamEnd = 68 + (level - 68) * Math.min(1, fill / 0.08)

  return (
    <svg
      viewBox="0 0 466 260"
      role="img"
      aria-label="Etchant supply and wafer immersion"
      className="w-full"
    >
      <text x="28" y="30" fill="#243850" fontSize="16" fontWeight="600">
        {progress < fillEnd ? 'Filling bath' : 'Lowering wafer'}
      </text>
      <path
        d="M26 55 H102 Q116 55 116 69"
        fill="none"
        stroke="#576d7a"
        strokeWidth="13"
      />
      {fill < 1 && (
        <rect
          aria-label="Incoming etchant"
          x="113.5"
          y="68"
          width="5"
          height={streamEnd - 68}
          rx="2"
          fill="#3287c4"
        />
      )}
      <rect
        data-testid="etchant-level"
        x="65"
        y={level}
        width="334"
        height={tankBottom - level}
        fill={bathColor}
        fillOpacity=".72"
      />
      {fill > 0.08 && (
        <path d={`M65 ${level} H399`} stroke="#287da9" strokeWidth="2" />
      )}
      <path
        d="M62 124 V211 H402 V124"
        fill="none"
        stroke="#617c89"
        strokeWidth="6"
        strokeLinejoin="round"
      />
      <g aria-label="Wafer holder" transform={`translate(0 ${waferY})`}>
        <path
          d="M323 -57 V2 H311"
          fill="none"
          stroke="#617c89"
          strokeWidth="4"
        />
        <rect
          x="173"
          y="-4"
          width="145"
          height="4"
          rx="1.5"
          fill={siliconColor}
        />
        <path d="M175 -5 H316" stroke={resistColor} strokeWidth="2" />
        <text x="183" y="-15" fill="#263e4c" fontSize="13">
          Patterned wafer
        </text>
      </g>
      <path
        d={`M146 236 H95 L83 ${(level + tankBottom) / 2}`}
        stroke="#287da9"
        fill="none"
      />
      <text x="153" y="240" fill="#205d80" fontSize="14" fontWeight="600">
        Buffered oxide etchant
      </text>
    </svg>
  )
}

export function useFilmSection(
  recipe: WaferRecipe,
  cut: number,
  travel: number
) {
  const samples = useMemo(() => {
    const xs = new Set(
      Array.from({ length: 401 }, (_, i) => (i / 400 - 0.5) * fieldWidth)
    )

    for (const opening of recipe.mask) {
      xs.add(opening.x)
      xs.add(opening.x + opening.w / 2)
      xs.add(opening.x + opening.w)
    }

    return [...xs]
      .sort((a, b) => a - b)
      .map((x) => ({ x, d: maskDistance(recipe.mask, x, cut) }))
  }, [recipe.mask, cut])

  return useMemo(
    () =>
      samples.map(({ x, d }) => ({
        x,
        inOpening: d === 0,
        height: oxideRemaining(recipe.oxideNm, travel, d)
      })),
    [samples, recipe.oxideNm, travel]
  )
}

type FilmSection = ReturnType<typeof useFilmSection>

export function WaferMap({
  recipe,
  sites,
  index,
  onSite,
  started,
  clearAbove
}: {
  recipe: WaferRecipe
  sites: readonly EtchedDie[]
  index: number
  onSite: (i: number) => void
  started: boolean
  clearAbove: number
}) {
  const diameter = recipe.diameterMm,
    r = diameter / 2,
    pitch = recipe.pitchMm

  const tiles = useMemo(
    () =>
      sites.map((s, i) => {
        let color = '#9ebbc8'

        if (started) {
          color = s.travelNm >= clearAbove ? '#468970' : '#69acbb'
        }

        return (
          <rect
            key={i}
            x={s.x - pitch / 2 + 0.18}
            y={-s.y - pitch / 2 + 0.18}
            width={pitch - 0.36}
            height={pitch - 0.36}
            fill={color}
            stroke={i === index ? '#ffcb72' : '#243850'}
            strokeWidth={i === index ? 0.9 : 0.15}
            className="cursor-pointer"
            onClick={() => onSite(i)}
          >
            <title>
              Die {s.x}, {s.y} mm
            </title>
          </rect>
        )
      }),
    [sites, index, onSite, pitch, started, clearAbove]
  )

  return (
    <svg
      viewBox={[-r - 4, -r - 4, diameter + 8, diameter + 8].join(' ')}
      role="img"
      aria-label="Wafer map of printable dies"
      className="mx-auto block w-full max-w-[235px]"
    >
      <circle r={r} fill="#243850" stroke="#859ead" strokeWidth={0.55} />
      <circle
        r={r - 2}
        fill="none"
        stroke="#94aabb"
        strokeWidth={0.2}
        strokeDasharray="1 1"
      />
      {tiles}
      <path d={`M -1 ${r} l 1 -1.6 1 1.6`} fill="white" />
    </svg>
  )
}

export function MaskMap({
  recipe,
  travel,
  stage,
  cut,
  onCut
}: {
  recipe: WaferRecipe
  travel: number
  stage: ProcessStage
  cut: number
  onCut: (n: number) => void
}) {
  const { mask, oxideNm } = recipe
  const topRadius = travel / 1000,
    baseRadius =
      Math.sqrt(Math.max(0, travel * travel - oxideNm * oxideNm)) / 1000

  function regions(radius: number, fill: string) {
    return mask.map((s, i) => (
      <rect
        key={i}
        x={s.x - radius}
        y={-s.y - s.h - radius}
        width={s.w + 2 * radius}
        height={s.h + 2 * radius}
        rx={radius}
        fill={fill}
      />
    ))
  }

  return (
    <svg
      viewBox="-16 -11 32 22"
      preserveAspectRatio="none"
      aria-label="Local material map"
      role="img"
      className="w-full h-full cursor-crosshair"
      onClick={(e) => {
        const box = e.currentTarget.getBoundingClientRect()

        onCut(11 - ((e.clientY - box.top) * 22) / box.height)
      }}
    >
      <rect
        x={-16}
        y={-11}
        width={32}
        height={22}
        fill={stage === 'strip' ? filmColor : resistColor}
      />
      {stage === 'strip' && regions(topRadius, '#5594a4')}
      {stage !== 'strip' && regions(0, filmColor)}
      {travel >= oxideNm &&
        stage === 'strip' &&
        regions(baseRadius, siliconColor)}
      {travel >= oxideNm && stage !== 'strip' && regions(0, siliconColor)}
      <path
        d={`M -16 ${-cut} H 16`}
        stroke="white"
        strokeDasharray=".35 .22"
        strokeWidth=".11"
      />
    </svg>
  )
}

const NX = 160,
  NY = 110

function project(x: number, y: number, height: number) {
  return [148 + x * 294 - y * 124, 86 + x * 48 + y * 93 - height]
}

const pt = (p: number[]) => p.map((v) => v.toFixed(2)).join(',')

function resistLayer(mask: WaferRecipe['mask'], front: number, relief: number) {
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
  const tops: string[] = [],
    walls: string[] = []

  const vertex = (x: number, y: number, h: number) =>
    pt(project(x / fieldWidth + 0.5, 0.5 - y / fieldHeight, h))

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
      if (!cells[j - 1]?.[i]) {
        walls.push(
          quad(a, b, vertex(right, near, relief), vertex(left, near, relief))
        )
      }

      if (!row[i + 1]) {
        walls.push(
          quad(b, c, vertex(right, far, relief), vertex(right, near, relief))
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
export function SurfacePlot({
  recipe,
  travel,
  stage,
  cut,
  section
}: {
  recipe: WaferRecipe
  travel: number
  stage: ProcessStage
  cut?: number
  section: FilmSection
}) {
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
  const resist = useMemo(
    () => resistLayer(recipe.mask, cut ?? -fieldHeight / 2, relief),
    [recipe.mask, cut, relief]
  )
  const polygons = useMemo(() => {
    const point = (col: number, row: number, height: number) =>
      project(col / NX, (row / NY) * visibleDepth, height)

    const vertices = Array.from(distances, (d, index) => {
      const col = index % (NX + 1),
        row = Math.floor(index / (NX + 1))
      const remaining = oxideRemaining(recipe.oxideNm, travel, d)

      return {
        p: point(col, row, (relief * remaining) / recipe.oxideNm),
        remaining
      }
    })

    const xyz = (col: number, row: number) => vertices[row * (NX + 1) + col]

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

    for (let y = 0; y < NY; y++) {
      for (let x = 0; x < NX;) {
        const a = xyz(x, y),
          b = xyz(x + 1, y),
          c = xyz(x + 1, y + 1),
          d = xyz(x, y + 1)

        const equal = (v: typeof a) => v.remaining === a.remaining

        let end = x + 1

        if (equal(b) && equal(c) && equal(d)) {
          while (
            end < NX &&
            equal(xyz(end + 1, y)) &&
            equal(xyz(end + 1, y + 1))
          ) {
            end++
          }
        }

        const avg = (a.remaining + b.remaining + c.remaining + d.remaining) / 4
        let color = siliconColor

        if (avg > 0) {
          const k = Math.round((12 * avg) / recipe.oxideNm) / 12

          color = `rgb(${Math.round(65 + 52 * k)},${Math.round(131 + 58 * k)},${Math.round(148 + 55 * k)})`
        }

        add(color, [a.p, xyz(end, y).p, xyz(end, y + 1).p, d.p])
        x = end
      }
    }

    function side(x: number, y: number, u: number, v: number, color: string) {
      const a = xyz(x, y),
        b = xyz(u, v)
      const ha = (relief * a.remaining) / recipe.oxideNm,
        hb = (relief * b.remaining) / recipe.oxideNm

      add(color, [
        point(x, y, ha),
        point(u, v, hb),
        point(u, v, 0),
        point(x, y, 0)
      ])
    }

    for (let col = 0; col < NX; col++) {
      side(col, NY, col + 1, NY, '#528e9e')
    }

    for (let row = 0; row < NY; row++) {
      side(NX, row, NX, row + 1, '#659fac')
    }

    const base = [
      point(0, NY, 0),
      point(NX, NY, 0),
      point(NX, 0, 0),
      point(NX, 0, -20),
      point(NX, NY, -20),
      point(0, NY, -20)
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
    const renderCut = cut !== undefined
    const liquidTop = relief + 19
    const liquidSurface = [
      point(0, 0, liquidTop),
      point(NX, 0, liquidTop),
      point(NX, NY, liquidTop),
      point(0, NY, liquidTop)
    ]
    const liquidEdge = !renderCut
      ? Array.from({ length: NX + 1 }, (_, col) =>
          pt(
            distances[NY * (NX + 1) + col] > 0
              ? point(col, NY, relief + 8)
              : xyz(col, NY).p
          )
        )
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
                liquidEdge.join('L') +
                'L' +
                pt(point(NX, NY, liquidTop)) +
                'L' +
                pt(point(0, NY, liquidTop)) +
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
    travel,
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
      className="w-full"
    >
      {polygons}
      {stage === 'etch' && (
        <g fill="#205d80">
          <text x="436" y="20" textAnchor="end" fontSize="14" fontWeight="600">
            Buffered oxide etchant
          </text>
          <path
            d={`M327 25 L302 31 L284 ${86 + 0.46 * 48 - relief - 19}`}
            stroke="#287da9"
            fill="none"
          />
        </g>
      )}
    </svg>
  )
}

export function SectionPlot({
  recipe,
  stage,
  cut,
  section
}: {
  recipe: WaferRecipe
  stage: ProcessStage
  cut: number
  section: FilmSection
}) {
  const points = section
    .map(
      ({ x, height }) =>
        `${(x / fieldWidth + 0.5) * 400},${60 - (44 * height) / recipe.oxideNm}`
    )
    .join(' ')
  const spans = recipe.mask
    .filter((r) => cut >= r.y && cut <= r.y + r.h)
    .map((r) => [(r.x + 16) * 12.5, (r.x + r.w + 16) * 12.5])
    .sort((a, b) => a[0] - b[0])
  const covered: number[][] = []
  let edge = 0

  for (const [lo, hi] of spans) {
    if (lo > edge) {
      covered.push([edge, lo])
    }

    edge = Math.max(edge, hi)
  }

  if (edge < 400) {
    covered.push([edge, 400])
  }

  return (
    <svg
      role="img"
      aria-label="Modeled section through the selected die"
      viewBox="0 0 400 78"
      preserveAspectRatio="none"
      className="block w-full h-28"
    >
      <rect x="0" y="60" width="400" height="18" fill={siliconColor} />
      <polygon points={`0,60 ${points} 400,60`} fill={filmColor} />
      {stage === 'etch' && (
        <polygon points={`0,16 ${points} 400,16`} fill={bathColor} />
      )}
      {stage !== 'strip' &&
        covered.map(([a, b]) => (
          <rect
            key={a}
            x={a}
            y="10"
            width={b - a}
            height="6"
            fill={resistColor}
          />
        ))}
    </svg>
  )
}
