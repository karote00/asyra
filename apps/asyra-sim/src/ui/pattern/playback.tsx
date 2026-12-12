import { useState, useEffect, useMemo } from 'react'
import { PlaybackClock } from '@asyra/simulation'
import { sampleStage, stages } from '../../analysis/pattern/sample'
import { probeIndex } from '../../analysis/pattern/material'
import {
  formatMeasurement as fmt,
  formatOxideThickness
} from '../../presentation/format-measurement'
import { formatSeconds } from '../../presentation/format-seconds'
import { Scene } from './scene'
import { Wafer } from './wafer'
import { Mask } from './mask'
import type { Studio } from './use-study'

const boundaries = [0, 4, 8, 15, 16.5, 19]
const end = 19
const captions = [
  'Light passes through the mask. Exposed resist becomes soluble.',
  'Developer removes soluble resist. Only clear openings let etchant reach oxide.',
  'Etchant removes oxide downward and sideways. The bath time sets when rinsing begins.',
  'Rinsing removes the etchant. The oxide profile is now fixed.',
  'Stripping removes the remaining resist and reveals the final pattern.'
]

export function Playback({
  studio: t,
  host
}: {
  studio: Studio
  host: HTMLDivElement | null
}) {
  const { detail, view, site } = t
  const [clock] = useState(
    () =>
      new PlaybackClock({
        request: (cb) => requestAnimationFrame(cb),

        cancel: (id) => cancelAnimationFrame(id),

        now: () => performance.now()
      })
  )
  const [time, setTime] = useState(t.active ? end : 0)
  const [playing, play] = useState(false)
  const [speed, rate] = useState(1)
  const [liquid, toggle] = useState(true)
  const [step, setStep] = useState(false)
  const [cutaway, cut] = useState(false)
  const stageIndex = boundaries.slice(1).findIndex((v) => time < v)
  const index = stageIndex < 0 ? 4 : stageIndex
  const stage = stages[index]
  const fraction =
    (time - boundaries[index]) / (boundaries[index + 1] - boundaries[index])
  const state = useMemo(
    () => sampleStage(detail, stage, fraction, site),
    [detail, stage, fraction, site]
  )
  const probe = probeIndex(detail.layout, detail.source.probe)
  const elapsed = [state.exposure, state.development, state.etch][index]
  const duration = [
    detail.recipe.exposure,
    detail.recipe.development,
    detail.recipe.etch
  ][index]

  useEffect(() => () => clock.pause(), [clock])
  useEffect(() => {
    clock.pause()
    play(false)
    setTime(t.active ? end : 0)
  }, [clock, detail, t.active])
  useEffect(() => {
    if (view === 'Mask') {
      clock.pause()
      play(false)
    }
  }, [view, clock])

  function pause() {
    clock.pause()
    play(false)
  }

  function seek(value: number) {
    pause()
    setTime(value)
  }

  function start(value: number, s: number, stop: boolean) {
    const from = value >= end ? 0 : value
    const until = stop ? (boundaries.find((v) => v > from) ?? end) : end

    setTime(from)
    play(true)
    let last = -1

    clock.play(
      from / s,
      until / s,
      (tick) => {
        const frame = Math.floor(tick * s * 24)

        if (frame !== last) {
          last = frame
          setTime(Math.max(from, Math.min(until, frame / 24)))
        }
      },
      () => {
        setTime(until)
        play(false)
      }
    )
  }

  const finalMessage =
    state.oxideNm(probe) > 0
      ? 'Oxide still covers the probe. Try a longer exposure, development or etch.'
      : 'Silicon is exposed at the probe. Check the wafer for differences between dies.'
  const action = time >= end ? '▶  Replay' : '▶  Play'
  const phase = time === end ? 'Complete' : stage

  return (
    <>
      <div className="ps-layer">
        <Scene
          studio={t}
          host={host}
          frame={{
            stage,
            fraction,
            site,
            cut: view === 'Section' || cutaway,
            liquid
          }}
          playing={playing}
        />
        {view === 'Mask' && <Mask studio={t} />}
        {view === 'Wafer' && <Wafer studio={t} seconds={state.etch} />}
        {(view === 'Process' || view === 'Section') && (
          <>
            <div className="ps-caption">
              <strong>{time === end ? 'Final pattern' : stage}</strong>
              <span>
                {view === 'Section'
                  ? 'Section Y ' + fmt(detail.source.probe.y, 3) + ' µm'
                  : 'Die (' + state.site.x + ', ' + state.site.y + ') mm'}
              </span>
            </div>
            <div className="ps-legend">
              <span>Resist</span>
              <span>Exposed</span>
              <span>Oxide</span>
              <span>Silicon</span>
            </div>
          </>
        )}
      </div>
      <div className="ps-transport">
        {view !== 'Mask' ? (
          <>
            <div className="ps-readings" aria-label="At measurement point">
              <span>
                Resist <b>{fmt(state.resistUm(probe) * 1000)} nm</b>
              </span>
              <span>
                Oxide <b>{formatOxideThickness(state.oxideNm(probe))} nm</b>
              </span>
              <span>
                Depth{' '}
                <b>
                  {fmt(detail.source.substrate.oxideNm - state.oxideNm(probe))}{' '}
                  nm
                </b>
              </span>
              <span>
                Dose <b>{fmt(state.doseAt(probe))} J/m²</b>
              </span>
            </div>
            <div className="ps-steps">
              {stages.map((name, i) => (
                <button
                  key={name}
                  aria-current={time < end && i === index ? 'step' : undefined}
                  onClick={() => seek(boundaries[i])}
                >
                  {name}
                </button>
              ))}
              <button aria-pressed={time === end} onClick={() => seek(end)}>
                Result
              </button>
            </div>
            <p className="ps-reason" aria-live="polite">
              {time === end ? finalMessage : captions[index]}
            </p>
            <div className="ps-play">
              <button
                className="ps-primary"
                onClick={() => (playing ? pause() : start(time, speed, step))}
              >
                {playing ? 'Ⅱ  Pause' : action}
              </button>
              <select
                value={speed}
                aria-label="Playback speed"
                onChange={(e) => {
                  const n = Number(e.target.value)

                  rate(n)
                  if (playing) {
                    start(time, n, step)
                  }
                }}
              >
                {[0.5, 1, 2, 4].map((n) => (
                  <option key={n} value={n}>
                    {n}×
                  </option>
                ))}
              </select>
              <input
                type="range"
                min={0}
                max={end}
                step={0.01}
                value={time}
                aria-label="Process position"
                onChange={(e) => seek(Number(e.target.value))}
              />
              <output>
                {index < 3
                  ? formatSeconds(elapsed) +
                    ' / ' +
                    formatSeconds(duration) +
                    ' s'
                  : phase}
              </output>
            </div>
            <div className="ps-options">
              <label>
                <input
                  type="checkbox"
                  checked={step}
                  onChange={(e) => {
                    setStep(e.target.checked)
                    if (playing) {
                      start(time, speed, e.target.checked)
                    }
                  }}
                />
                Pause at each step
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={liquid}
                  onChange={(e) => toggle(e.target.checked)}
                />
                Show etchant
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={cutaway || view === 'Section'}
                  disabled={view !== 'Process'}
                  onChange={(e) => cut(e.target.checked)}
                />
                Cutaway
              </label>
            </div>
          </>
        ) : (
          <div className="ps-reason">
            The mask defines where light can reach the resist. Adjust an opening
            or set the probe, then view the process.
          </div>
        )}
      </div>
    </>
  )
}
