import { transferMask } from '../shared/process-materials'
import {
  useEffect,
  useLayoutEffect,
  useId,
  useRef,
  useState,
  useMemo,
  type PointerEvent
} from 'react'
import type { PlacementActions } from '../../features/optical-placement'
import {
  optics,
  type OpticalHead,
  type OpticalRecipe
} from '../../analysis/lithography/model'
import type { ExposureFrame } from '../../analysis/lithography/exposure'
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

const fieldColors = {
  material: [
    [163, 84, 66],
    [223, 173, 109]
  ],
  intensity: [
    [27, 27, 27],
    [163, 173, 255]
  ],
  absorbed: [
    [27, 27, 27],
    [108, 210, 201]
  ],
  concentration: [
    [27, 27, 27],
    [248, 185, 102]
  ]
} as const

function MaterialField({
  values,
  max,
  mode,
  opacity
}: {
  values: number[]
  max: number
  mode: keyof typeof fieldColors
  opacity: number
}) {
  const ref = useRef<HTMLCanvasElement>(null)

  useLayoutEffect(() => {
    const ctx = ref.current?.getContext('2d')

    if (!ctx) {
      return
    }

    const image = ctx.createImageData(optics.columns, optics.layers + 1)
    const [low, high] = fieldColors[mode]

    for (let i = 0; i < values.length; i++) {
      const t = Math.max(0, Math.min(1, values[i] / max))

      for (let c = 0; c < 3; c++) {
        image.data[4 * i + c] = low[c] + (high[c] - low[c]) * t
      }

      image.data[4 * i + 3] = 255
    }

    ctx.putImageData(image, 0, 0)
  }, [values, max, mode])

  return (
    <canvas
      ref={ref}
      width={optics.columns}
      height={optics.layers + 1}
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        opacity
      }}
    />
  )
}

export function OpticalScene({
  recipe,
  run,
  frame,
  next,
  shift,
  lightOn,
  fields,
  plan,
  lightBlend,
  reactionBlend,
  profile,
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
  next?: ExposureFrame
  shift: number
  lightOn: boolean
  fields: boolean
  plan: boolean
  lightBlend: number
  reactionBlend: number
  profile: { depths: number[]; openings: [number, number][] } | null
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
  const clipId = useId()
  const depths = profile?.depths
  const openings = profile?.openings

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

  const bottom = surface + resist

  const heightAt = (depth: number) =>
    surface + (resist * depth) / optics.thickness

  const remaining = depths
    ? `M${left},${heightAt(depths[0])} ` +
      depths
        .map(
          (depth, i) =>
            `L${left + (width * (i + 0.5)) / depths.length},${heightAt(depth)}`
        )
        .join(' ') +
      ` H${left + width} V${bottom} H${left} Z`
    : `M${left},${surface} h${width} v${resist} h-${width} Z`
  const scale = useMemo(
    () =>
      run && fields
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
    [run, fields]
  )
  const mode =
    fields && stage < 3
      ? (['intensity', 'absorbed', 'concentration'] as const)[stage]
      : 'material'
  const measurement = mode === 'absorbed' || mode === 'intensity'
  const channel = mode === 'material' ? 'concentration' : mode
  const blend = measurement ? lightBlend : reactionBlend
  const fieldMax = measurement ? (scale?.[mode] ?? 1) : 1
  const liquid =
    stage === 3 && recipe.development > 0 ? Math.min(1, portion * 6) : 0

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
        <clipPath id={clipId}>
          <path d={remaining} />
        </clipPath>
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
        {plan ? 'Wafer detail' : 'Wafer cross-section'}
      </text>
      <text
        x={left + width}
        y="28"
        fill="#a3bbc7"
        textAnchor="end"
        fontSize="12"
      >
        {stage === 3 && !plan ? 'Light off' : '365 nm light'}
      </text>
      {plan && depths && (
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
          {openings?.map(([a, b]) => (
            <rect
              key={a}
              x={px(a)}
              y="77"
              width={px(b) - px(a)}
              height="108"
              fill={transferMask.surface}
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
      {!plan &&
        heads.map((h, i) => {
          const x = px(h.x + shift),
            y = py(h.height),
            target = px(h.x + shift + Math.sin(h.angle) * h.height)
          // The section scales depth and lateral distance differently. Orient
          // the housing about its outlet using the projected beam axis.
          const tiltDegrees =
            (Math.atan2(x - target, surface - y) * 180) / Math.PI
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
              {lightOn && h.irradiance > 0 && (
                <g>
                  <path
                    d={`M ${x - radius},${y} H ${x + radius} L ${beamEnd + endRadius},${beamY} H ${beamEnd - endRadius} Z`}
                    fill={'url(#beam-' + i + ')'}
                  />
                  <line
                    x1={x}
                    y1={y}
                    x2={beamEnd}
                    y2={beamY}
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
                  d={i === 0 ? 'M0,-12 L-23,-30 H-41' : 'M0,-12 L23,-30 H41'}
                  stroke={colors[i]}
                  fill="none"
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
                <g transform={`rotate(${tiltDegrees})`}>
                  <rect
                    x="-7"
                    y="-32"
                    width="14"
                    height="32"
                    rx="3"
                    fill={colors[i]}
                  />
                  <path d="M-5,-25 H5" stroke="#253e50" strokeWidth="2" />
                  <path d="M-5,-1.5 H5" stroke="#f3fbff" strokeWidth="3" />
                </g>
              </g>
            </g>
          )
        })}
      {liquid > 0 && (
        <g opacity={liquid}>
          <rect
            x={left}
            y={surface - 12 * liquid}
            width={width}
            height={resist + 12 * liquid}
            fill="#244953"
          />
          <line
            x1={left}
            x2={left + width}
            y1={surface - 12 * liquid}
            y2={surface - 12 * liquid}
            stroke="#75b6c0"
          />
        </g>
      )}
      <path
        d={remaining}
        fill={measurement ? '#1b1b1b' : '#dfad6d'}
        data-testid="developed-resist"
      />
      {frame && next && (!measurement || lightOn) && (
        <g clipPath={`url(#${clipId})`}>
          <foreignObject x={left} y={surface} width={width} height={resist}>
            <div
              style={{ position: 'relative', width: '100%', height: '100%' }}
            >
              <MaterialField
                key={frame.time}
                mode={mode}
                values={frame[channel]}
                max={fieldMax}
                opacity={1}
              />
              {blend > 0 && frame !== next && (
                <MaterialField
                  key={next.time}
                  mode={mode}
                  values={next[channel]}
                  max={fieldMax}
                  opacity={blend}
                />
              )}
            </div>
          </foreignObject>
        </g>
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
      {openings?.map(([a, b]) => (
        <rect
          key={a}
          data-testid="through-opening"
          x={px(a)}
          y={bottom}
          width={px(b) - px(a)}
          height={3}
          fill="#fff1be"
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
