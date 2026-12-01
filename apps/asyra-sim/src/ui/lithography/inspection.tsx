import { transferMask } from '../shared/process-materials'
import { useEffect, useRef, useState, useMemo, type ReactNode } from 'react'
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

const fmt = (v: number) => Number(v.toFixed(2))

const action =
  'bg-sim-accent font-semibold text-white hover:bg-sim-accent-hover'

function maskWidths(run: OpticalRun, t: number) {
  return [0, optics.layers / 2, optics.layers].map((z) => {
    const spans = clearedIntervals(run.arrival, t, z)

    return spans.length === 1
      ? fmt(spans[0][1] - spans[0][0]) + ' µm'
      : spans.length + ' openings'
  })
}

export function Inspection({
  children,
  recipe,
  run,
  autoPlay,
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
  onMove?: (i: number, h: OpticalHead) => void
}) {
  const [time, setTime] = useState(run && !autoPlay ? end : 0),
    [speed, setSpeed] = useState(1),
    [playing, setPlaying] = useState(false)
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

  useEffect(() => {
    if (autoPlay && run) {
      start(0, 1)
    }

    return () => clock.pause()
  }, [clock, autoPlay, run])
  const stage = Math.min(3, ends.filter((boundary) => time >= boundary).length)
  const stageTimes = [ends[0] - 0.001, ends[0], ends[2] - 0.001, end]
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
  const frameIndex = [
    0,
    0,
    Math.round(optics.intervals * portion),
    optics.intervals
  ][stage]
  const frame = run?.frames[frameIndex]
  // A resolved development time is shared by the profile, opening counts and dimensions.
  const dt =
    stage === 3 ? (Math.round(portion * 100) * recipe.development) / 100 : 0
  const widths = useMemo(
    () => (run && stage === 3 ? maskWidths(run, dt) : null),
    [run, stage, dt]
  )
  const residual = useMemo(
    () =>
      run && stage === 3
        ? optics.thickness - Math.max(...developedDepths(run.arrival, dt))
        : null,
    [run, stage, dt]
  )
  const reading = useMemo(() => {
    if (!frame) {
      return 'Drag a head to aim the light, or run the default recipe.'
    }

    if (stage === 0) {
      return 'Peak irradiance ' + fmt(Math.max(...frame.intensity)) + ' W/m²'
    }

    if (stage === 1) {
      return (
        'Peak absorbed power density ' +
        fmt(Math.max(...frame.absorbed) / 1e6) +
        ' MW/m³'
      )
    }

    if (stage === 2) {
      return (
        fmt(frame.time) +
        ' s exposure - peak dose ' +
        fmt(Math.max(...frame.dose)) +
        ' J/m²'
      )
    }

    return (
      fmt(dt) +
      ' s development - thinnest remaining resist ' +
      fmt((residual ?? 0) * 1000) +
      ' nm'
    )
  }, [frame, stage, dt, residual])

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
        placement={placement}
        onPlacementError={onPlacementError}
        recipe={recipe}
        run={run}
        frame={frame}
        stage={stage}
        portion={
          stage === 3 && recipe.development ? dt / recipe.development : portion
        }
        onMove={onMove}
      />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-sim-divider px-4 py-2 text-xs text-sim-secondary">
        {[
          ['#dfad6d', 'Positive resist'],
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
      <div className="space-y-3 p-4">
        {run && (
          <div className="grid grid-cols-2 gap-1 @min-[28rem]:flex @min-[28rem]:flex-wrap">
            {stageNames.map((name, i) => (
              <button
                key={name}
                aria-pressed={stage === i}
                className={
                  stage === i
                    ? 'bg-sim-selected text-sim-selected-text border-sim-focus font-bold'
                    : ''
                }
                onClick={() => seek(stageTimes[i])}
              >
                {name}
              </button>
            ))}
          </div>
        )}
        <output className="block font-semibold" aria-label="Optical reading">
          {reading}
        </output>
        {run && (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <button
                className={action}
                onClick={() =>
                  playing ? seek(time) : start(time >= end ? 0 : time, speed)
                }
              >
                {playLabel}
              </button>
              <select
                aria-label="Optical playback speed"
                className="w-auto"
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
                className="min-w-32 max-w-96 flex-1"
                aria-label="Process playback"
                type="range"
                min="0"
                max={end}
                step=".01"
                value={time}
                onChange={(e) => seek(Number(e.target.value))}
              />
            </div>
            {stage < 2 && (
              <p className="text-xs text-sim-secondary">
                {stage === 0
                  ? 'Brighter violet shows stronger light inside the resist.'
                  : 'Brighter teal shows where the resist absorbs more light.'}
              </p>
            )}
            {stage === 2 && (
              <p className="text-xs text-sim-secondary">
                Amber shows unreacted resist. Dark regions received more
                exposure.
              </p>
            )}
            {stage === 3 && widths && (
              <div
                className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-sim-secondary"
                aria-label="Developed widths"
              >
                {['Surface access', 'Mid-film width', 'Bottom opening'].map(
                  (label, i) => (
                    <span key={label}>
                      {label} <b>{widths[i]}</b>
                    </span>
                  )
                )}
              </div>
            )}
          </>
        )}
      </div>
      {children}
    </section>
  )
}
