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

export type ProcessStage = 'mask' | 'etch' | 'strip'

export function WaferMap({
  recipe,
  sites,
  index,
  onSite,
  fraction
}: {
  recipe: WaferRecipe
  sites: readonly EtchedDie[]
  index: number
  onSite: (i: number) => void
  fraction: number
}) {
  const diameter = recipe.diameterMm,
    r = diameter / 2,
    pitch = recipe.pitchMm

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
      {sites.map((s, i) => {
        const travel = s.travelNm * fraction
        let color = '#9ebbc8'

        if (travel > 0) {
          color = travel >= recipe.oxideNm ? '#468970' : '#69acbb'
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
      })}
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
      {travel >= oxideNm && stage === 'etch' && regions(0, siliconColor)}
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

/** A quantitative axonometric surface plot. Vertex heights and colors sample the same field used for metrology. */
export function SurfacePlot({
  recipe,
  travel,
  stage
}: {
  recipe: WaferRecipe
  travel: number
  stage: ProcessStage
}) {
  const distances = useMemo(() => {
    const values = new Float64Array((NX + 1) * (NY + 1))

    for (let row = 0; row <= NY; row++) {
      for (let col = 0; col <= NX; col++) {
        values[row * (NX + 1) + col] = maskDistance(
          recipe.mask,
          (col / NX - 0.5) * fieldWidth,
          (0.5 - row / NY) * fieldHeight
        )
      }
    }

    return values
  }, [recipe.mask])
  const polygons = useMemo(() => {
    const floor = 64,
      relief = 0.02 * recipe.oxideNm

    function point(col: number, row: number, h: number) {
      const x = col / NX,
        y = row / NY

      return [148 + x * 294 - y * 124, 22 + x * 48 + y * 93 + floor - h]
    }

    const pt = (a: number[]) => a.map((v) => v.toFixed(2)).join(',')

    const vertices = Array.from(distances, (d, index) => {
      const col = index % (NX + 1),
        row = Math.floor(index / (NX + 1))
      const remaining = oxideRemaining(recipe.oxideNm, travel, d)
      const coated = stage !== 'strip' && d > 0

      return {
        p: point(
          col,
          row,
          coated ? relief + 8 : (relief * remaining) / recipe.oxideNm
        ),
        remaining,
        coated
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

        const equal = (v: typeof a) =>
          v.remaining === a.remaining && v.coated === a.coated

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

        if (a.coated) {
          color = resistColor
        } else if (avg > 0) {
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
      if (a.coated && b.coated) {
        add('#c58d46', [
          point(x, y, relief + 8),
          point(u, v, relief + 8),
          point(u, v, relief),
          point(x, y, relief)
        ])
      }
    }

    for (let col = 0; col < NX; col++) {
      side(col, NY, col + 1, NY, '#528e9e')
    }

    for (let row = 0; row < NY; row++) {
      side(NX, row, NX, row + 1, '#659fac')
    }

    return groups.map(({ color, paths }, i) => (
      <path
        key={i}
        d={paths.join('')}
        fill={color}
        stroke={color}
        strokeWidth=".2"
        strokeLinejoin="round"
      />
    ))
  }, [distances, recipe.oxideNm, stage, travel])

  return (
    <svg
      viewBox="0 0 466 260"
      role="img"
      aria-label="Three-dimensional material topography"
      className="w-full"
    >
      <path
        d="M 24 179 L 318 227 L 442 134 L 442 154 L 318 247 L 24 199 Z"
        fill="#34445b"
      />
      {polygons}
    </svg>
  )
}

export function SectionPlot({
  recipe,
  travel,
  stage,
  cut
}: {
  recipe: WaferRecipe
  travel: number
  stage: ProcessStage
  cut: number
}) {
  const points = useMemo(
    () =>
      Array.from({ length: 401 }, (_, i) => {
        const x = (i / 400 - 0.5) * fieldWidth
        const h = oxideRemaining(
          recipe.oxideNm,
          travel,
          maskDistance(recipe.mask, x, cut)
        )

        return `${i},${60 - (44 * h) / recipe.oxideNm}`
      }).join(' '),
    [recipe, travel, cut]
  )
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
