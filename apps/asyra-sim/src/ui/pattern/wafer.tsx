import { useId, useMemo } from 'react'
import { probeIndex, siliconWidth } from '../../analysis/pattern/material'
import { oxideRemaining } from '../../analysis/wafer/process'
import { formatMeasurement as fmt } from '../../presentation/format-measurement'
import { field } from '../../analysis/pattern/mask'
import { Shape } from './mask'
import type { Studio } from './use-study'

export function Wafer({
  studio: t,
  seconds
}: {
  studio: Studio
  seconds: number
}) {
  const { detail, site, select } = t
  const { sites, source, layout, distance } = detail
  const { diameterMm, pitchMm, oxideNm } = source.substrate
  const mask = useId()
  const r = diameterMm / 2
  const values = useMemo(() => {
    const index = probeIndex(layout, source.probe)

    return sites.map((s) => {
      const travel = (s.travelNm * seconds) / 60

      return {
        loss: oxideNm - oxideRemaining(oxideNm, travel, distance[index]),
        width: siliconWidth(layout, distance, index, oxideNm, travel)
      }
    })
  }, [distance, layout, oxideNm, seconds, sites, source])
  const losses = values.map((v) => v.loss)
  const min = Math.min(...losses),
    max = Math.max(...losses)
  const size = pitchMm * 0.91
  const widths = values.flatMap((v) => (v.width === null ? [] : [v.width]))

  return (
    <div
      className="ps-wafer absolute inset-0 pointer-events-auto bg-sim-viewport flex items-center justify-center gap-[30px] p-[15px]
      [&_svg]:h-[95%] [&_svg]:w-3/5 [&_svg]:min-w-0 [&_svg]:cursor-pointer [&>div]:grid [&>div]:gap-2.5 [&>div]:max-w-[220px]
      [&>div]:min-w-0 [&_label]:text-sim-viewport-text [&_select]:text-sim-text max-[831px]:gap-2 max-[831px]:p-2
      max-[831px]:text-[11px] max-[831px]:[&_svg]:w-[58%] max-[831px]:[&>div]:max-w-[40%] max-[831px]:[&>div]:gap-1.5
      max-[831px]:[&_button]:text-[11px] max-[831px]:[&_select]:text-[11px]"
    >
      <svg
        viewBox={[-r - 2, -r - 2, diameterMm + 4, diameterMm + 4].join(' ')}
        aria-label="Die map"
      >
        <defs>
          <g
            id={mask}
            fill="#132b40"
            transform={'scale(' + (size * 0.9) / field.width + ')'}
          >
            {source.apertures.map((shape, i) => (
              <Shape key={i} shape={shape} />
            ))}
          </g>
        </defs>
        <circle r={r} fill="#21394d" stroke="#7091a8" strokeWidth=".5" />
        {sites.map((s, i) => (
          <g key={i}>
            <rect
              x={s.x - size / 2}
              y={-s.y - size / 2}
              width={size}
              height={size}
              fill={values[i].loss === oxideNm ? '#90dbb7' : '#54b7d0'}
              fillOpacity={0.26 + (0.74 * values[i].loss) / oxideNm}
              stroke={i === site ? '#ffc467' : 'none'}
              strokeWidth={pitchMm / 10}
              onClick={() => select(i)}
            >
              <title>
                Die ({s.x}, {s.y}) - {fmt(values[i].loss)} nm removed
              </title>
            </rect>
            <use href={'#' + mask} x={s.x} y={-s.y} pointerEvents="none" />
          </g>
        ))}
      </svg>
      <div>
        <strong>
          {sites.length} dies on Ø {diameterMm} mm
        </strong>
        <p>
          Wafer +Y points up. Mask enlarged per die. At the probe, blue retains
          oxide and green exposes silicon.
        </p>
        <label>
          Inspect die
          <select value={site} onChange={(e) => select(Number(e.target.value))}>
            {sites.map((s, i) => (
              <option key={i} value={i}>
                ({s.x}, {s.y}) mm
              </option>
            ))}
          </select>
        </label>
        <p>Rate {fmt(sites[site].travelNm)} nm/min</p>
        <p>
          Depth range {fmt(min)}–{fmt(max)} nm
        </p>
        <p>Spread {fmt(max - min)} nm</p>
        <p>
          Local width{' '}
          {values[site].width === null
            ? 'outside field'
            : fmt(values[site].width, 3) + ' µm'}
        </p>
        <p>
          Width spread{' '}
          {widths.length === sites.length
            ? fmt(Math.max(...widths) - Math.min(...widths), 3) + ' µm'
            : 'outside field'}
        </p>
        <button onClick={() => t.setView('Section')}>Inspect section</button>
      </div>
    </div>
  )
}
