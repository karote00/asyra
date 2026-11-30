import type { ProcessStage } from './use-wafer-playback'
import { useMemo } from 'react'
import {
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

export type FilmSection = ReturnType<typeof useFilmSection>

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
