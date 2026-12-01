import { transferMask } from '../shared/process-materials'
import { useEffect, useRef, useState, useMemo, type PointerEvent } from 'react'
import type { PlacementActions } from '../../features/optical-placement'
import {
  optics,
  type OpticalHead,
  type OpticalRecipe
} from '../../analysis/lithography/model'
import type { ExposureFrame } from '../../analysis/lithography/exposure'
import {
  clearedIntervals,
  developedDepths
} from '../../analysis/lithography/development'
import type { OpticalRun } from '../../analysis/lithography/process'

export const stageNames = [
  'Projection',
  'Absorption',
  'Exposure',
  'Development'
] as const
const surface = 246,
  left = 54,
  width = 660,
  resist = 68

const px = (um: number) => left + width * (0.5 + um / optics.width)

const py = (height: number) => surface - height * 16

const colors = ['#96aaff', '#f7bd74']

const fmt = (x: number) => Number(x.toFixed(2))

function MaterialField({
  values,
  max,
  palette
}: {
  values: number[]
  max: number
  palette: number[]
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [red, green, blue] = palette

  useEffect(() => {
    const ctx = ref.current?.getContext('2d')

    if (!ctx) {
      return
    }

    const data = ctx.createImageData(optics.columns, optics.layers + 1)

    values.forEach((v, i) => {
      const t = Math.max(0, Math.min(1, v / max))

      for (const [c, color] of [red, green, blue].entries()) {
        data.data[4 * i + c] = 27 + (color - 27) * t
      }

      data.data[4 * i + 3] = 255
    })
    ctx.putImageData(data, 0, 0)
  }, [values, max, red, green, blue])

  return (
    <foreignObject x={left} y={surface} width={width} height={resist}>
      <canvas
        ref={ref}
        width={optics.columns}
        height={optics.layers + 1}
        style={{ width: '100%', height: '100%' }}
      />
    </foreignObject>
  )
}

export function OpticalScene({
  recipe,
  run,
  frame,
  stage,
  portion,
  onMove,
  placement,
  onPlacementError
}: {
  placement: PlacementActions
  onPlacementError: (e: unknown) => void
  recipe: OpticalRecipe
  run?: OpticalRun
  frame?: ExposureFrame
  stage: number
  portion: number
  onMove?: (index: number, h: OpticalHead) => void
}) {
  const svg = useRef<SVGSVGElement>(null)
  const drag = useRef<{
    index: number
    pointer: number
    dx: number
    dy: number
    token: string
    started: Promise<boolean>
  } | null>(null)
  const [preview, setPreview] = useState<{
    index: number
    head: OpticalHead
  } | null>(null)

  function finish(head: OpticalHead | null) {
    const active = drag.current

    if (!active) {
      return
    }

    drag.current = null
    setPreview(null)
    void active.started
      .then((ok) => (ok ? placement.finish(active.token, head) : undefined))
      .catch(onPlacementError)
  }

  useEffect(() => {
    const cancel = () => finish(null)

    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        cancel()
      }
    }

    window.addEventListener('blur', cancel)
    window.addEventListener('keydown', key)

    return () => {
      window.removeEventListener('blur', cancel)
      window.removeEventListener('keydown', key)
      cancel()
    }
  }, [placement])
  const heads = recipe.heads.map((h, i) =>
    preview?.index === i ? preview.head : h
  )
  const shift = frame?.shift ?? 0
  const developTime = recipe.development * portion
  const depths = useMemo(
    () =>
      stage === 3 && run ? developedDepths(run.arrival, developTime) : null,
    [stage, run, developTime]
  )
  const openings = useMemo(
    () => (depths && run ? clearedIntervals(run.arrival, developTime) : []),
    [depths, run, developTime]
  )

  function point(e: PointerEvent) {
    const m = svg.current?.getScreenCTM()

    if (!m) {
      return null
    }

    return new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse())
  }

  function moved(e: PointerEvent) {
    const d = drag.current,
      p = point(e)

    if (!p || !d || e.pointerId !== d.pointer) {
      return null
    }

    return {
      index: d.index,
      head: {
        ...recipe.heads[d.index],
        x: fmt(
          Math.max(
            -4,
            Math.min(
              4,
              ((p.x - left - width / 2 - d.dx) * optics.width) / width
            )
          )
        ),
        height: fmt(Math.max(3, Math.min(12, (surface - p.y + d.dy) / 16)))
      }
    }
  }

  const remaining = depths
    ? 'M' +
      depths
        .map((depth, j) =>
          [
            left + (width * (j + 0.5)) / depths.length,
            surface + (resist * depth) / optics.thickness
          ].join(',')
        )
        .join(' L') +
      ' L' +
      (left + width - width / (2 * depths.length)) +
      ',' +
      (surface + resist) +
      ' L' +
      (left + width / (2 * depths.length)) +
      ',' +
      (surface + resist) +
      ' Z'
    : ''
  const scale = useMemo(
    () =>
      run
        ? {
            intensity: Math.max(
              1,
              ...run.frames.map((f) => Math.max(...f.intensity))
            ),
            absorbed: Math.max(
              1,
              ...run.frames.map((f) => Math.max(...f.absorbed))
            )
          }
        : null,
    [run]
  )
  const field = [frame?.intensity, frame?.absorbed, frame?.concentration][stage]
  const fieldMax = [scale?.intensity ?? 1, scale?.absorbed ?? 1, 1][stage]
  const palettes: [number, number, number][] = [
    [163, 173, 255],
    [108, 210, 201],
    [248, 185, 102]
  ]

  return (
    <svg
      ref={svg}
      viewBox="0 0 768 429"
      className="block max-h-[52svh] w-full bg-[#10212c] @max-[36rem]:[&_text]:text-[20px] @max-[24rem]:[&_text]:text-[28px]"
      role="group"
      aria-label="Light projection and resist cross-section"
      onPointerMove={(e) => {
        const next = moved(e)

        if (next) {
          setPreview(next)
        }
      }}
      onPointerCancel={(e) => {
        if (drag.current?.pointer === e.pointerId) {
          finish(null)
        }
      }}
      onLostPointerCapture={(e) => {
        if (drag.current?.pointer === e.pointerId) {
          finish(null)
        }
      }}
      onPointerUp={(e) => {
        const next = moved(e)

        if (next) {
          finish(next.head)
        }
      }}
    >
      <defs>
        {colors.map((c, i) => (
          <linearGradient key={c} id={'beam-' + i} x1="0" x2="1" y1="0" y2="0">
            <stop stopColor={c} stopOpacity="0" />
            <stop offset=".5" stopColor={c} stopOpacity=".53" />
            <stop offset="1" stopColor={c} stopOpacity="0" />
          </linearGradient>
        ))}
      </defs>
      {[0, 1, 2, 3, 4, 5, 6].map((j) => (
        <line
          key={j}
          x1={left + (j * width) / 6}
          x2={left + (j * width) / 6}
          y1={40}
          y2={335}
          stroke="#29414e"
          strokeDasharray="2 6"
        />
      ))}
      <text x={left} y="28" fill="#a3bbc7" fontSize="12">
        {stage === 3 ? 'Wafer detail' : 'Wafer cross-section'}
      </text>
      <text
        x={left + width}
        y="28"
        fill="#a3bbc7"
        textAnchor="end"
        fontSize="12"
      >
        365 nm light
      </text>
      {stage === 3 && depths && (
        <g aria-label="Developed line plan view">
          <text x={left} y="61" fill="#d6e3e8" fontSize="14" fontWeight="600">
            Developed pattern
          </text>
          <text
            x={left + width}
            y="61"
            fill="#a3bbc7"
            textAnchor="end"
            fontSize="12"
          >
            Plan view - 18 µm line
          </text>
          <rect
            x={left}
            y="77"
            width={width}
            height="108"
            fill="#cda06b"
            rx="2"
          />
          {depths.map((d, i) => (
            <rect
              key={i}
              x={left + (i * width) / depths.length}
              y="77"
              width={width / depths.length + 0.04}
              height="108"
              fill="#3e5361"
              opacity={(0.45 * d) / optics.thickness}
            />
          ))}
          {openings.map(([a, b]) => (
            <rect
              key={a}
              x={px(a)}
              y="77"
              width={px(b) - px(a)}
              height="108"
              fill={transferMask.surface}
              data-testid="through-opening"
            />
          ))}
          <path
            d={`M${left},131 h${width}`}
            stroke="#273c46"
            strokeDasharray="6 5"
          />
          <text x={left} y="226" fill="#d6e3e8" fontSize="14" fontWeight="600">
            Section along the dashed line
          </text>
        </g>
      )}
      {stage !== 3 &&
        heads.map((h, i) => {
          const x = px(h.x + shift),
            y = py(h.height),
            target = px(h.x + shift + Math.sin(h.angle) * h.height)
          const radius = (optics.waist * width) / optics.width
          const trace = stage === 0 && run ? portion : 1
          const beamEnd = (1 - trace) * x + trace * target,
            beamY = (1 - trace) * y + trace * surface
          const endRadius =
            radius *
            Math.hypot(
              1,
              (h.height * trace * optics.wavelength) /
                (Math.PI * optics.waist ** 2)
            )

          return (
            <g key={i}>
              {stage < 3 &&
                h.irradiance > 0 &&
                recipe.shutter > 0 &&
                (!frame || frame.time <= recipe.exposure * recipe.shutter) && (
                  <g>
                    <path
                      d={`M ${x - radius},${y} H ${x + radius} L ${beamEnd + endRadius},${beamY} H ${beamEnd - endRadius} Z`}
                      fill={'url(#beam-' + i + ')'}
                    />
                    <line
                      x1={x}
                      y1={y}
                      x2={target}
                      y2={surface}
                      stroke={colors[i]}
                      opacity=".85"
                      strokeDasharray="6 4"
                    />
                    <circle cx={beamEnd} cy={beamY} r="2.5" fill={colors[i]} />
                  </g>
                )}
              <g
                transform={`translate(${x} ${y})`}
                aria-label={'Move head ' + (i + 1)}
                role="button"
                tabIndex={onMove ? 0 : -1}
                aria-disabled={!onMove}
                style={{
                  touchAction: 'none',
                  cursor: onMove ? 'grab' : 'default'
                }}
                onKeyDown={(e) => {
                  const steps: Record<string, [number, number]> = {
                    ArrowLeft: [-0.1, 0],
                    ArrowRight: [0.1, 0],
                    ArrowUp: [0, 0.1],
                    ArrowDown: [0, -0.1]
                  }
                  const step = steps[e.key]

                  if (!onMove || !step) {
                    return
                  }

                  e.preventDefault()
                  onMove(i, {
                    ...h,
                    x: fmt(h.x + step[0]),
                    height: fmt(h.height + step[1])
                  })
                }}
                onPointerDown={(e) => {
                  const p = point(e)

                  if (!onMove || !p || e.button !== 0 || drag.current) {
                    return
                  }

                  const token = crypto.randomUUID()

                  e.currentTarget.setPointerCapture(e.pointerId)
                  drag.current = {
                    index: i,
                    pointer: e.pointerId,
                    dx: p.x - x,
                    dy: p.y - y,
                    token,
                    started: placement.start(i, token)
                  }
                }}
              >
                {onMove && (
                  <rect
                    x={i === 0 ? -108 : 22}
                    y="-58"
                    width="86"
                    height="64"
                    fill="transparent"
                  />
                )}
                <path
                  d={i === 0 ? 'M0,-12 L-23,-30 H-52' : 'M0,-12 L23,-30 H52'}
                  stroke={colors[i]}
                  fill="none"
                />
                <rect
                  x={i === 0 ? -100 : 30}
                  y="-47"
                  width="70"
                  height="33"
                  rx="6"
                  fill="#213745"
                  stroke={colors[i]}
                />
                <text
                  x={i === 0 ? -65 : 65}
                  y="-26"
                  fontSize="12"
                  fontWeight="600"
                  fill="#edf5f8"
                  textAnchor="middle"
                >
                  <tspan className="@max-[36rem]:hidden">Head </tspan>
                  {i === 0 ? 'A' : 'B'}
                </text>
                <rect
                  x="-7"
                  y="-20"
                  width="14"
                  height="20"
                  rx="3"
                  fill={colors[i]}
                />
              </g>
            </g>
          )
        })}
      <rect
        x={left}
        y={surface}
        width={width}
        height={resist}
        fill={depths ? '#16313b' : '#ac8451'}
      />
      {field && !depths && (
        <MaterialField
          values={field}
          max={fieldMax}
          palette={palettes[stage]}
        />
      )}
      {depths && (
        <path
          d={remaining}
          fill="#dfad6d"
          stroke="#f5cb91"
          strokeWidth="1"
          data-testid="developed-resist"
        />
      )}
      <rect
        x={left}
        y={surface + resist}
        width={width}
        height="5"
        fill={transferMask.surface}
      />
      <rect
        x={left}
        y={surface + resist + 5}
        width={width}
        height="12"
        fill="#6bbac6"
      />
      <rect
        x={left}
        y={surface + resist + 17}
        width={width}
        height="19"
        fill="#3a5266"
      />
      {openings.map(([a, b]) => (
        <line
          key={a}
          x1={px(a)}
          x2={px(b)}
          y1={surface + resist + 1}
          y2={surface + resist + 1}
          stroke="#fff1be"
          strokeWidth="3"
        />
      ))}
      {[-12, -8, -4, 0, 4, 8, 12].map((x) => (
        <g key={x}>
          <line x1={px(x)} x2={px(x)} y1={353} y2={359} stroke="#809eae" />
          <text
            x={px(x)}
            y="375"
            textAnchor="middle"
            fill="#b5cad4"
            fontSize="12"
          >
            {x}
          </text>
        </g>
      ))}
      <text x="384" y="412" fill="#a3bbc7" textAnchor="middle" fontSize="11">
        Die position (µm)
      </text>
    </svg>
  )
}
