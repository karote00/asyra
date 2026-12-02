import { formatMeasurement } from '../../presentation/format-measurement'
import { formatSeconds } from '../../presentation/format-seconds'
import { transferMask } from '../shared/process-materials'
import {
  useLayoutEffect,
  useRef,
  useState,
  useMemo,
  type ReactNode
} from 'react'
import type { PlacementActions } from '../../features/optical-placement'
import { PlaybackClock } from '@asyra/simulation'
import type { OpticalRun } from '../../analysis/lithography/process'
import {
  optics,
  type OpticalRecipe,
  type OpticalHead
} from '../../analysis/lithography/model'
import {
  clearedIntervals,
  developedDepths
} from '../../analysis/lithography/development'
import { OpticalScene, stageNames } from './optical-scene'

const durations = [1.6, 1.6, 3, 3]
const ends = durations.map((_, i) =>
  durations.slice(0, i + 1).reduce((a, b) => a + b, 0)
)
const end = ends[3]

const action =
  'bg-sim-accent font-semibold text-white hover:bg-sim-accent-hover'

const captions = [
  'The projection heads direct light toward the resist.',
  'The resist absorbs light and starts to turn rust-colored.',
  'The film is intact. The rust-colored resist dissolves more easily.',
  'Light is off. Blue developer dissolves the resist from the surface.'
]

const fieldCaptions = [
  'Brighter violet shows stronger light inside the resist.',
  'Brighter teal shows where the resist absorbs more light.',
  'Amber shows unreacted resist. Dark regions received more exposure.'
]

export function Inspection({
  children,
  recipe,
  run,
  autoPlay,
  onRun,
  busy,
  onMove,
  placement,
  onPlacementError
}: {
  placement: PlacementActions
  onPlacementError: (e: unknown) => void
  children?: ReactNode
  recipe: OpticalRecipe
  run?: OpticalRun
  autoPlay: boolean
  onRun: () => Promise<void>
  busy: boolean
  onMove?: (i: number, h: OpticalHead) => void
}) {
  const [time, setTime] = useState(run && !autoPlay ? end : 0),
    [speed, setSpeed] = useState(1),
    [playing, setPlaying] = useState(false)
  const [inspecting, setInspecting] = useState(false)
  const [fields, setFields] = useState(false)
  const [plan, setPlan] = useState(false)
  const [clock] = useState(
    () =>
      new PlaybackClock({
        now: () => performance.now(),

        request: (callback) => requestAnimationFrame(callback),

        cancel: (handle) => cancelAnimationFrame(handle)
      })
  )
  const cursor = useRef(time)

  function seek(value: number) {
    clock.pause()
    setPlaying(false)
    cursor.current = value
    setTime(value)
  }

  function start(from: number, rate: number) {
    cursor.current = from
    setTime(from)
    setPlan(false)
    setPlaying(true)
    clock.play(
      from / rate,
      end / rate,
      (t) => {
        const next = Math.min(end, t * rate)

        cursor.current = next
        setTime(next)
      },
      () => setPlaying(false)
    )
  }

  useLayoutEffect(() => {
    setSpeed(1)
    setFields(false)
    setPlan(false)
    if (autoPlay && run) {
      start(0, 1)
    } else {
      seek(run ? end : 0)
    }

    return () => clock.pause()
  }, [clock, autoPlay, run])
  const stage = Math.min(3, ends.filter((boundary) => time >= boundary).length)
  const stageTimes = [
    ends[0] * (1 - Number.EPSILON),
    ends[0],
    ends[2] * (1 - Number.EPSILON),
    end
  ]
  let playLabel = 'Play process'

  if (playing) {
    playLabel = 'Pause'
  } else if (time >= end) {
    playLabel = 'Replay process'
  }

  const portion = Math.max(
    0,
    Math.min(1, (time - (stage ? ends[stage - 1] : 0)) / durations[stage])
  )
  // Absorption and reaction share one exposure clock. The first segment only
  // illustrates the beam path. Seeking and playback read the same stored run.
  const exposureFraction = Math.min(
    1,
    Math.max(0, (time - ends[0]) / (ends[2] - ends[0]))
  )
  const position = exposureFraction * optics.intervals
  const shutterClosed =
    exposureFraction > recipe.shutter || recipe.shutter === 0
  // The first recorded sample after shutter closure contains the final dose
  // and concentration. Keep that raster while the prescribed scan continues.
  const index = shutterClosed
    ? Math.ceil(recipe.shutter * optics.intervals)
    : Math.floor(position)
  const frame = run?.frames[index]
  const next = shutterClosed
    ? frame
    : run?.frames[Math.min(index + 1, optics.intervals)]
  const exposureTime = exposureFraction * recipe.exposure
  const shutterTime = recipe.exposure * recipe.shutter
  const lightOn =
    stage < 3 &&
    recipe.shutter > 0 &&
    (!run || (recipe.exposure > 0 && exposureTime <= shutterTime))
  // If the shutter closes inside this saved interval, the chemical change
  // finishes at the shutter edge and holds for the rest of the interval.
  const interval =
    frame && next ? Math.min(next.time, shutterTime) - frame.time : 0
  const reactionBlend =
    interval > 0 && frame
      ? Math.min(1, (exposureTime - frame.time) / interval)
      : 0
  const lightBlend = next && next.time <= shutterTime ? position - index : 0
  const developing = stage === 3
  const stageCaption =
    fields && !developing ? fieldCaptions[stage] : captions[stage]
  const dt = developing ? portion * recipe.development : 0
  const profile = useMemo(() => {
    if (!run || !developing) {
      return null
    }

    const depths = developedDepths(run.arrival, dt)
    const rows = [0, optics.layers / 2, optics.layers].map((layer) =>
      clearedIntervals(run.arrival, dt, layer)
    )

    return {
      depths,
      openings: rows[2],
      residual: optics.thickness - Math.max(...depths),
      widths: rows.map((spans) =>
        spans.length === 1
          ? formatMeasurement(spans[0][1] - spans[0][0]) + ' µm'
          : spans.length + ' openings'
      )
    }
  }, [run, developing, dt])
  const reading = useMemo(() => {
    if (!inspecting || !frame || !next) {
      return ''
    }

    if (profile) {
      return (
        formatSeconds(dt) +
        ' s development - thinnest remaining resist ' +
        formatMeasurement(profile.residual * 1000) +
        ' nm'
      )
    }

    const field = (['intensity', 'absorbed', 'dose'] as const)[stage]
    const blend = field === 'dose' ? reactionBlend : lightBlend
    const source = frame[field],
      target = next[field]
    let peak = 0

    if (field === 'dose' || lightOn) {
      for (let i = 0; i < source.length; i++) {
        peak = Math.max(peak, source[i] + (target[i] - source[i]) * blend)
      }
    }

    if (stage === 0) {
      return 'Peak irradiance ' + formatMeasurement(peak) + ' W/m²'
    }

    if (stage === 1) {
      return (
        'Peak absorbed power density ' +
        formatMeasurement(peak / 1e6) +
        ' MW/m³'
      )
    }

    return (
      formatSeconds(exposureTime) +
      ' s exposure - peak dose ' +
      formatMeasurement(peak) +
      ' J/m²'
    )
  }, [
    inspecting,
    frame,
    next,
    stage,
    exposureTime,
    reactionBlend,
    lightBlend,
    lightOn,
    profile,
    dt
  ])

  return (
    <section
      className="@container min-w-0 overflow-hidden rounded-lg border border-sim-divider bg-sim-surface"
      aria-label="Process viewer"
    >
      <div className="flex items-center justify-between gap-2 border-b border-sim-divider px-4 py-3">
        <h2>{run ? stageNames[stage] : 'Projection setup'}</h2>
        <span className="text-xs text-sim-muted">Positive resist - 800 nm</span>
      </div>
      <OpticalScene
        key={run?.id ?? 'setup'}
        placement={placement}
        onPlacementError={onPlacementError}
        recipe={recipe}
        run={run}
        frame={frame}
        stage={stage}
        next={next}
        portion={portion}
        shift={recipe.velocity * exposureTime}
        lightOn={lightOn}
        lightBlend={lightBlend}
        reactionBlend={reactionBlend}
        fields={fields}
        plan={plan && developing}
        profile={profile}
        onMove={onMove}
      />
      <div
        role="group"
        aria-label="Playback controls"
        className="grid grid-cols-[7.5rem_max-content_minmax(0,24rem)] items-center gap-2 border-b border-sim-divider px-3 py-2 sm:px-4"
      >
        <button
          className={action + ' whitespace-nowrap px-2'}
          aria-disabled={!run && busy}
          onClick={() => {
            if (!run) {
              if (!busy) {
                void onRun()
              }
            } else if (playing) {
              seek(cursor.current)
            } else {
              start(time >= end ? 0 : time, speed)
            }
          }}
        >
          {playLabel}
        </button>
        <select
          disabled={!run}
          aria-label="Optical playback speed"
          className="w-auto disabled:opacity-50"
          value={speed}
          onChange={(e) => {
            const v = Number(e.target.value)

            setSpeed(v)
            if (playing) {
              start(cursor.current, v)
            }
          }}
        >
          {[0.5, 1, 2, 4].map((v) => (
            <option key={v} value={v}>
              {v}×
            </option>
          ))}
        </select>
        <input
          className="w-full min-w-0"
          aria-valuetext={
            stageNames[stage] +
            ', ' +
            Math.round(portion * 100) +
            '% through this stage'
          }
          disabled={!run}
          aria-label="Process playback"
          type="range"
          min="0"
          max={end}
          step=".01"
          value={time}
          onChange={(e) => seek(Number(e.target.value))}
        />
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-sim-divider px-4 py-2 text-xs text-sim-secondary">
        {[
          ['#dfad6d', 'Positive resist'],
          ['#a35442', 'Exposed resist'],
          ['#244953', 'Developer'],
          [transferMask.surface, transferMask.label],
          ['#6bbac6', 'Oxide'],
          ['#3a5266', 'Silicon']
        ].map(([c, label]) => (
          <span key={label}>
            <i
              className="mr-1 inline-block size-2.5 rounded-sm"
              style={{ background: c }}
            />
            {label}
          </span>
        ))}
      </div>
      <div className="space-y-2 px-4 py-3">
        <div
          role="group"
          aria-label="Process stages"
          className="grid max-w-xl grid-cols-[repeat(4,auto)] gap-1 @min-[22rem]:grid-cols-4"
        >
          {stageNames.map((name, i) => (
            <button
              key={name}
              disabled={!run}
              aria-pressed={!!run && stage === i}
              className={
                'min-h-9 min-w-0 px-0 text-[11px] font-medium @min-[28rem]:text-xs ' +
                (run && stage === i
                  ? 'bg-sim-selected text-sim-selected-text border-sim-focus'
                  : '')
              }
              onClick={() => seek(stageTimes[i])}
            >
              {name}
            </button>
          ))}
        </div>
        <p
          className="min-h-[2lh] text-sm font-semibold @min-[48rem]:min-h-[1lh]"
          aria-live="polite"
        >
          {run
            ? stageCaption
            : 'Drag a head to position it, or play the current recipe.'}
        </p>
      </div>
      <details
        className="px-4 py-2"
        onToggle={(e) => setInspecting(e.currentTarget.open)}
      >
        <summary className="mb-0 w-fit py-1 text-xs">
          Measurements and views
        </summary>
        {inspecting &&
          (run ? (
            <div className="space-y-2 py-2">
              <output
                className="block tabular-nums text-sim-secondary"
                aria-label="Optical reading"
                aria-live="off"
              >
                {reading}
              </output>
              {!developing && (
                <label className="inline-flex flex-row items-center gap-2">
                  <input
                    type="checkbox"
                    checked={fields}
                    onChange={(event) => setFields(event.target.checked)}
                  />
                  Show optical fields
                </label>
              )}
              {profile && (
                <div
                  className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-sim-secondary"
                  aria-label="Developed widths"
                >
                  {['Surface access', 'Mid-film width', 'Bottom opening'].map(
                    (label, i) => (
                      <span key={label}>
                        {label} <b>{profile.widths[i]}</b>
                      </span>
                    )
                  )}
                </div>
              )}
              {profile && (
                <button aria-pressed={plan} onClick={() => setPlan(!plan)}>
                  {plan ? 'Show projection heads' : 'Show plan view'}
                </button>
              )}
            </div>
          ) : (
            <p className="py-2 text-xs text-sim-secondary">
              Run the recipe to inspect optical fields and developed widths.
            </p>
          ))}
      </details>
      {children}
    </section>
  )
}
