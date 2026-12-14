import { useState, useSyncExternalStore, type PointerEvent } from 'react'
import { rectFromPoints } from '@asyra/utils'
import {
  grid,
  type Aperture,
  type Point,
  validMask
} from '../../analysis/pattern/mask'
import { Field } from './controls'
import type { Studio } from './use-study'

const tools = ['Select', 'Rectangle', 'Circle', 'Polygon', 'Probe'] as const

type Tool = (typeof tools)[number]
interface Drag {
  id: number
  start: Point
  shape?: Aperture
  index: number
}

function draw(d: Drag, p: Point, tool: Tool): Aperture {
  const dx = p.x - d.start.x,
    dy = p.y - d.start.y

  if (d.shape) {
    const shape = d.shape

    const offset = (v: Point) => ({ x: v.x + dx, y: v.y + dy })

    if (shape.kind === 'polygon') {
      return { kind: 'polygon', vertices: shape.vertices.map(offset) }
    }

    return { ...shape, ...offset(shape) }
  }

  if (tool === 'Circle') {
    return { kind: 'circle', ...d.start, radius: Math.hypot(dx, dy) }
  }

  const r = rectFromPoints(d.start, p)

  return {
    kind: 'rectangle',
    x: r.x + r.width / 2,
    y: r.y + r.height / 2,
    width: r.width,
    height: r.height
  }
}

export function Shape({ shape: s }: { shape: Aperture }) {
  if (s.kind === 'circle') {
    return <circle cx={s.x} cy={s.y} r={s.radius} />
  }

  if (s.kind === 'rectangle') {
    return (
      <rect
        x={s.x - s.width / 2}
        y={s.y - s.height / 2}
        width={s.width}
        height={s.height}
      />
    )
  }

  return <polygon points={s.vertices.map((v) => [v.x, v.y].join()).join(' ')} />
}

export function Mask({ studio: t }: { studio: Studio }) {
  const { study, edit, runtime, warn } = t
  const { selected, select, subscribeSelection } = runtime.patternView
  const index = Math.min(
    study.apertures.length - 1,
    useSyncExternalStore(subscribeSelection, selected)
  )
  const { apertures, probe } = study
  const [tool, setTool] = useState<Tool>('Select')
  const [vertices, points] = useState<Point[]>([])
  const [drag, start] = useState<Drag | null>(null)
  const [draft, preview] = useState<Aperture | null>(null)
  const { pitch } = grid(study.columns)

  const local = (e: PointerEvent<SVGSVGElement>) => {
    const transform = e.currentTarget.getScreenCTM()

    if (!transform) {
      throw Error('Mask viewport unavailable')
    }

    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(
      transform.inverse()
    )

    return {
      x: Math.round(p.x / pitch) * pitch,
      y: Math.round(p.y / pitch) * pitch
    }
  }

  function cancel() {
    start(null)
    preview(null)
  }

  function switchTo(mode: Tool) {
    cancel()
    points([])
    setTool(mode)
  }

  function commit(shape: Aperture, i = apertures.length) {
    const next = [...apertures]

    next[i] = shape
    if (!validMask(next, pitch)) {
      return warn(
        'Keep openings inside the field and avoid crossing edges. Widen thin shapes or increase grid resolution.'
      )
    }

    edit({ apertures: next })
    select(i)
    switchTo('Select')
  }

  function down(e: PointerEvent<SVGSVGElement>) {
    if (!e.isPrimary || e.button !== 0 || t.busy) {
      return
    }

    const p = local(e)

    if (tool === 'Probe') {
      edit({ probe: p })

      return
    }

    if (tool === 'Polygon') {
      points([...vertices, p])

      return
    }

    let i = apertures.length

    if (tool === 'Select') {
      const group = (e.target as SVGElement).closest('[data-aperture]')

      if (!group) {
        return
      }

      i = Number(group.getAttribute('data-aperture'))
      select(i)
    }

    e.currentTarget.setPointerCapture(e.pointerId)
    start({ id: e.pointerId, start: p, index: i, shape: apertures[i] })
  }

  return (
    <div
      className="ps-mask absolute inset-0 pointer-events-auto bg-sim-viewport flex flex-col items-center justify-center gap-3 p-[15px]
        [&_svg]:flex-1 [&_svg]:min-h-0 [&_svg]:w-full [&_svg]:touch-none [&_svg]:cursor-crosshair [&_[data-aperture]]:cursor-move
        [&_p]:text-[12px] [&_p]:leading-normal max-[831px]:p-2.5 max-[831px]:[&>div]:gap-1
        max-[831px]:[&_button]:p-[5px] max-[831px]:[&_button]:text-[11px]"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          switchTo('Select')
        }
      }}
    >
      <div className="ps-row flex flex-wrap items-center gap-2">
        {tools.map((v) => (
          <button key={v} onClick={() => switchTo(v)} aria-pressed={tool === v}>
            {v}
          </button>
        ))}
        {tool === 'Polygon' && (
          <button
            disabled={vertices.length < 3}
            onClick={() => commit({ kind: 'polygon', vertices })}
          >
            Close polygon
          </button>
        )}
      </div>
      <svg
        viewBox="-4.4 -2.35 8.8 4.7"
        aria-label="Contact mask drawing"
        tabIndex={0}
        onPointerDown={down}
        onPointerMove={(e) => {
          if (drag?.id === e.pointerId) {
            preview(draw(drag, local(e), tool))
          }
        }}
        onPointerUp={(e) => {
          if (drag?.id === e.pointerId) {
            const next = draw(drag, local(e), tool)

            cancel()
            commit(next, drag.index)
          }
        }}
        onPointerCancel={cancel}
        onLostPointerCapture={cancel}
      >
        <defs>
          <pattern
            id="mask-guides"
            width="0.25"
            height="0.25"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M0 .25V0H.25"
              fill="none"
              stroke="#537184"
              strokeWidth=".007"
            />
          </pattern>
        </defs>
        <rect
          x="-4"
          y="-2"
          width="8"
          height="4"
          fill="url(#mask-guides)"
          stroke="#8199aa"
          strokeWidth=".009"
        />
        {apertures.map((s, i) => (
          <g
            key={i}
            data-aperture={i}
            fill={i === index ? '#59c7ba' : '#a5b9cc'}
            fillOpacity=".8"
            stroke={i === index ? '#b6fff4' : '#d3e3f1'}
            strokeWidth=".018"
          >
            <Shape shape={s} />
          </g>
        ))}
        {draft && (
          <g fill="#a4ecdf66" stroke="white" strokeWidth=".02">
            <Shape shape={draft} />
          </g>
        )}
        <polyline
          fill="none"
          stroke="#e9aa48"
          strokeWidth=".02"
          points={vertices.map((v) => [v.x, v.y].join()).join(' ')}
        />
        {vertices.map((v, i) => (
          <circle key={i} cx={v.x} cy={v.y} r=".045" fill="#ffd780" />
        ))}
        <g stroke="#ffd28b" strokeWidth=".014" pointerEvents="none">
          <path d={'M-4 ' + probe.y + 'h8'} strokeDasharray=".06 .06" />
          <circle cx={probe.x} cy={probe.y} r=".08" fill="none" />
        </g>
      </svg>
      <p>
        {
          {
            Select: 'Drag an opening to move it.',
            Polygon: 'Click each corner, then close the polygon.',
            Probe: 'Click to set the measurement point.',
            Circle: 'Drag from the center to set the radius.',
            Rectangle: 'Drag to draw an opening.'
          }[tool]
        }{' '}
        Field 8 × 4 µm.
      </p>
    </div>
  )
}

export function MaskFields({ studio: t }: { studio: Studio }) {
  const { study, edit, runtime } = t
  const { selected, select, subscribeSelection } = runtime.patternView
  const index = Math.min(
    study.apertures.length - 1,
    useSyncExternalStore(subscribeSelection, selected)
  )
  const shapes = study.apertures,
    s = shapes[index] ?? shapes[0]

  const update = (shape: Aperture) =>
    edit({ apertures: shapes.map((a, i) => (i === index ? shape : a)) })

  return (
    <div className="ps-fields m-0 p-0 border-0 flex flex-col gap-3.5 min-w-0">
      {study.stack && (
        <div className="grid grid-cols-2 gap-2">
          {['Mask A', 'Mask B'].map((name, i) => (
            <button
              key={name}
              aria-pressed={t.firstMask === (i === 0)}
              onClick={() => {
                select(0)
                t.setFirstMask(i === 0)
              }}
            >
              {name}
            </button>
          ))}
        </div>
      )}
      <h2>Mask openings</h2>
      {study.stack && !t.firstMask && (
        <p>
          Mask B is drawn before the overlay offset. Check its placement in
          Process.
        </p>
      )}
      <p>
        Light passes through colored shapes. The dashed line marks the section.
      </p>
      <label>
        Opening
        <select value={index} onChange={(e) => select(Number(e.target.value))}>
          {shapes.map((a, i) => (
            <option key={i} value={i}>
              {i + 1} - {a.kind}
            </option>
          ))}
        </select>
      </label>
      {s.kind === 'polygon' ? (
        s.vertices.map((v, i) => (
          <div className="ps-pair grid grid-cols-2 gap-3" key={i}>
            {(['x', 'y'] as const).map((k) => (
              <Field
                key={k}
                label={'Point ' + (i + 1) + ' ' + k + ' (µm)'}
                value={v[k]}
                digits={4}
                onValue={(n) =>
                  update({
                    ...s,
                    vertices: s.vertices.map((p, j) =>
                      i === j ? { ...p, [k]: n } : p
                    )
                  })
                }
              />
            ))}
          </div>
        ))
      ) : (
        <div className="ps-pair grid grid-cols-2 gap-3">
          <Field
            label="Center X (µm)"
            value={s.x}
            digits={4}
            onValue={(x) => update({ ...s, x })}
          />
          <Field
            label="Center Y (µm)"
            value={s.y}
            digits={4}
            onValue={(y) => update({ ...s, y })}
          />
          {s.kind === 'circle' ? (
            <Field
              label="Radius (µm)"
              value={s.radius}
              digits={4}
              onValue={(radius) => update({ ...s, radius })}
            />
          ) : (
            <>
              <Field
                label="Width (µm)"
                value={s.width}
                digits={4}
                onValue={(width) => update({ ...s, width })}
              />
              <Field
                label="Height (µm)"
                value={s.height}
                digits={4}
                onValue={(height) => update({ ...s, height })}
              />
            </>
          )}
        </div>
      )}
      <div className="ps-row flex flex-wrap items-center gap-2">
        <button
          onClick={() =>
            edit({
              apertures: [
                ...shapes,
                { kind: 'rectangle', x: 0, y: 0, width: 0.5, height: 1 }
              ]
            })
          }
        >
          Add rectangle
        </button>
        <button
          disabled={shapes.length === 1}
          onClick={() =>
            edit({ apertures: shapes.filter((_, i) => i !== index) })
          }
        >
          Delete opening
        </button>
      </div>
      <p>
        {shapes.length} of 32 openings. Dragging snaps to{' '}
        {grid(study.columns).pitch * 1000} nm cells.
      </p>
      <button
        className="ps-primary border-transparent bg-sim-accent text-white hover:bg-sim-accent-hover"
        onClick={() => t.setView('Process')}
      >
        View process
      </button>
    </div>
  )
}
