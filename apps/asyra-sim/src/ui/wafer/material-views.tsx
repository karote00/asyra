import { waferMaskMaterial } from '../shared/process-materials'
import type { ProcessStage } from './use-wafer-playback'
import { useMemo, type CSSProperties } from 'react'
import {
  fieldWidth,
  maskDistance,
  oxideRemaining,
  type WaferRecipe,
  type EtchedDie
} from '../../analysis/wafer/process'

export const filmColor = '#75bdcb',
  siliconColor = '#37465e'

export const bathColor = '#70b4ef'

const thickOxide = '#5286a4',
  thinOxide = '#f4c66c'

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

export type FilmSection = ReturnType<typeof useFilmSection>

export function WaferMap({
  recipe,
  sites,
  index,
  onSite,
  exposure,
  clearAbove
}: {
  recipe: WaferRecipe
  sites: readonly EtchedDie[]
  index: number
  onSite: (i: number) => void
  exposure: number
  clearAbove: number
}) {
  const diameter = recipe.diameterMm,
    r = diameter / 2,
    pitch = recipe.pitchMm

  const tiles = useMemo(
    () =>
      sites.map((s, i) => {
        const removedPercent = (100 * s.travelNm) / recipe.oxideNm
        const color =
          s.travelNm >= clearAbove
            ? '#468970'
            : `color-mix(in srgb, ${thickOxide}, ${thinOxide} calc(var(--wafer-exposure) * ${removedPercent}%))`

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
    [sites, index, onSite, pitch, recipe.oxideNm, clearAbove]
  )

  return (
    <>
      <svg
        viewBox={[-r - 4, -r - 4, diameter + 8, diameter + 8].join(' ')}
        role="img"
        aria-label="Wafer map of printable dies"
        style={{ '--wafer-exposure': exposure } as CSSProperties}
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
      <div
        className="mx-auto mt-2 flex max-w-[235px] items-center gap-2 text-[11px] tabular-nums text-sim-secondary"
        aria-label="Remaining opening oxide scale"
        role="group"
      >
        <span>{recipe.oxideNm.toFixed(2)} nm</span>
        <span
          aria-hidden="true"
          className="h-2 flex-1 rounded-sm"
          style={{
            background: `linear-gradient(to right, ${thickOxide}, ${thinOxide})`
          }}
        />
        <span>0.00 nm</span>
      </div>
    </>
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
      {stage === 'strip' && (
        <>
          <rect x={-16} y={-11} width={32} height={22} fill={filmColor} />
          {regions(topRadius, '#5594a4')}
          {travel >= oxideNm && regions(baseRadius, siliconColor)}
        </>
      )}
      <g opacity="var(--wafer-resist-opacity, 1)">
        <rect
          x={-16}
          y={-11}
          width={32}
          height={22}
          fill={waferMaskMaterial(recipe).surface}
        />
        {regions(0, travel >= oxideNm ? siliconColor : filmColor)}
      </g>
      <path
        d={`M -16 ${-cut} H 16`}
        stroke="white"
        strokeDasharray=".35 .22"
        strokeWidth=".11"
      />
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
      {(stage === 'etch' || stage === 'rinse') && (
        <polygon
          aria-label="Etchant in section"
          points={`0,16 ${points} 400,16`}
          fill={bathColor}
          opacity="var(--wafer-etchant-opacity, 1)"
        />
      )}
      <g opacity="var(--wafer-resist-opacity, 1)">
        {covered.map(([a, b]) => (
          <rect
            key={a}
            x={a}
            y="10"
            width={b - a}
            height="6"
            fill={waferMaskMaterial(recipe).surface}
          />
        ))}
      </g>
    </svg>
  )
}
