import { useMemo } from 'react'
import { camera, project } from './projection'
import {
  coordinate,
  floorValue,
  frameAt,
  profile,
  limit,
  seconds,
  type Sample
} from './samples'
import { say as s } from './language'
import { type Probe, probe } from './probe'
import { quiet } from './pieces'

export function valueLabel(
  sample: Sample,
  reading: number,
  level: number,
  twist: boolean
) {
  const value = reading * profile[level]

  if (sample.mode === 'shape') {
    if (twist) {
      return (((value / 6000) * 180) / Math.PI).toFixed(2) + '°'
    }

    return (value / 40).toFixed(2)
  }

  return value.toFixed(2) + ' mm'
}

export function coordinateLabel(sample: Sample, i: number) {
  if (sample.mode === 'static') {
    return s('Step ', '步驟 ') + Math.floor(i)
  }

  if (sample.mode === 'shape') {
    return s('Phase ', '相位 ') + Math.round(i) + '°'
  }

  return coordinate(sample.mode, i).toFixed(2) + ' s'
}

function Plot({
  sample,
  level,
  index,
  displacement,
  other
}: {
  sample: Sample
  level: number
  index: number
  displacement: number
  other: boolean
}) {
  const end = limit[sample.mode]
  const line = useMemo(() => {
    const path = Array.from(sample.values, (_, i) => {
      const x = ((i / end) * 280 + 10).toFixed(2),
        y = (46 - floorValue(sample, i, level) * 0.55).toFixed(2)

      return x + ' ' + y
    })

    return 'M' + path.join('L')
  }, [sample, level, end])
  const x = (index / end) * 280 + 10

  return (
    <svg
      viewBox="0 0 300 90"
      preserveAspectRatio="none"
      role="img"
      aria-label={s('Selected floor response', '選取樓層反應')}
      className="w-full max-h-[84px] cursor-crosshair rounded-lg bg-paper"
      onClick={(event) => {
        const rect = event.currentTarget.getBoundingClientRect()
        const v = Math.round(
          Math.min(
            1,
            Math.max(
              0,
              (((event.clientX - rect.left) / rect.width) * 300 - 10) / 280
            )
          ) * end
        )

        probe.select({ [other ? 'other' : 'index']: v, playing: false })
      }}
    >
      <path d="M10 46h280" stroke="#9ab1bb" />
      <path
        d={line}
        fill="none"
        stroke={sample.option ? '#295dab' : '#007365'}
        strokeWidth="1.8"
      />
      <path d={'M' + x + ' 6v78'} stroke="#ba6413" strokeWidth="2" />
      <circle
        cx={x}
        cy={46 - displacement * profile[level] * 0.55}
        r="4"
        fill="#ba6413"
      />
    </svg>
  )
}

export function Structure({
  p,
  sample,
  index
}: {
  p: Probe
  sample: Sample
  index: number
}) {
  const option = sample.option
  const cut = p.cut ? p.floor : sample.levels
  const view = useMemo(() => camera(p.angle), [p.angle])
  const outline = useMemo(
    () =>
      project(view, sample, 0, false, cut)
        .map((l) => l.plate + l.posts)
        .join(''),
    [view, sample, cut]
  )
  const { reading, displacement } = useMemo(
    () => frameAt(sample, index),
    [sample, index]
  )
  const levels = p.staticView
    ? []
    : project(view, sample, displacement * p.gain, p.twist, cut)
  const color = option ? '#2759a0' : '#006b61'

  return (
    <article className="min-w-0 space-y-1 rounded-xl bg-white p-2 ring-1 ring-edge sm:space-y-2 sm:rounded-2xl sm:p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 px-0.5 text-sm sm:text-base">
        <h2 className="flex items-center gap-1.5 font-bold sm:text-lg">
          <span
            className="size-2.5 rounded-full"
            style={{ backgroundColor: color }}
          />
          {option
            ? s('Design option', '補強示意')
            : s('Original', '原本的房屋')}
        </h2>
        <span className="font-bold tabular-nums" style={{ color }}>
          {p.floor}F - {valueLabel(sample, reading, p.floor, p.twist)}
        </span>
      </div>
      {!p.staticView && (
        <svg
          viewBox="0 0 310 350"
          className="h-[clamp(9rem,43vw,19rem)] w-full rounded-lg bg-[#f0f6f6] sm:h-[clamp(15rem,38vh,22rem)]"
          role="img"
          aria-label={s(
            'Frame with a dashed reference',
            '虛線顯示房屋原本的位置'
          )}
        >
          <path
            d={outline}
            fill="none"
            stroke="#7f9da4"
            strokeDasharray="4 4"
          />
          {levels.map((level, i) => (
            <g
              key={i}
              onClick={() => {
                if (i) {
                  probe.select({ floor: i })
                }
              }}
              className="cursor-pointer"
            >
              <path
                d={level.posts}
                stroke={color}
                strokeWidth="3.7"
                fill="none"
              />
              <path
                d={level.brace}
                stroke={color}
                strokeWidth="2.3"
                opacity=".8"
                fill="none"
              />
              <path
                d={level.plate}
                stroke={color}
                strokeWidth="2"
                fill={p.floor === i ? '#ffca63' : color}
                fillOpacity={p.floor === i ? 0.94 : 0.17}
              />
            </g>
          ))}
          <text x="13" y="24" fontSize="13" fill={color}>
            {sample.axis} ×{p.gain}
          </text>
        </svg>
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-1 text-[0.75rem] leading-snug tabular-nums sm:text-sm">
        <span>{coordinateLabel(sample, index)}</span>
        {sample.mode === 'shape' && !p.twist && (
          <span>
            {s('Period', '週期')} {seconds(option).toFixed(3)} s
          </span>
        )}
        <span>
          {sample.mode === 'shape'
            ? s('Illustrative amplitude', '示意振幅')
            : s('Relative displacement', '相對位移')}
        </span>
      </div>
      {!p.staticView && (
        <Plot
          sample={sample}
          level={p.floor}
          index={index}
          displacement={displacement}
          other={option && p.independent}
        />
      )}
      <details className={quiet} open={p.staticView || undefined}>
        <summary className="!py-1">
          {s('All floor values', '各樓層數值')}
        </summary>
        <table className="mt-2 w-full">
          <tbody>
            {Array.from({ length: sample.levels }, (_, i) => (
              <tr key={i} className="border-t border-edge">
                <th>{i + 1}F</th>
                <td>{valueLabel(sample, reading, i + 1, p.twist)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </article>
  )
}
