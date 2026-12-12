import { useState, useEffect, useMemo } from 'react'
import { PlaybackClock } from '@asyra/simulation'
import { atTime, timed } from '../../analysis/program/sequence'
import type { Phase } from '../../extensions/process'
import { sampleStage } from '../../analysis/pattern/sample'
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

const captions: Record<Phase, string> = {
  Coat: 'A uniform layer of positive resist covers the oxide before exposure.',
  Expose: 'Light passes through the mask. Exposed resist becomes soluble.',
  Develop:
    'Developer removes soluble resist. Only clear openings let etchant reach oxide.',
  'Wet etch':
    'Etchant removes oxide downward and sideways through the developed openings.',
  Rinse: 'Rinsing removes the etchant. Oxide removal stops until another bath.',
  Strip:
    'Solvent widens the opening in the resist. The etched oxide underneath stays fixed.',
  Measure:
    'Read resist, oxide and dose at the probe without changing the sample.'
}

export function Playback({
  studio: t,
  host
}: {
  studio: Studio
  host: HTMLDivElement | null
}) {
  const { detail, view, site } = t
  const { boundaries, end, steps } = detail.timeline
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
  const {
    index,
    step: pass,
    elapsedFraction,
    fraction,
    progress
  } = useMemo(() => atTime(detail.timeline, time), [detail, time])
  const stage = pass.phase
  const state = useMemo(
    () => sampleStage(detail, stage, fraction, site, progress),
    [detail, stage, fraction, site, progress]
  )
  const probe = probeIndex(detail.layout, detail.source.probe)
  const durations: Partial<Record<Phase, number>> = {
    Expose: detail.time.exposure,
    Develop: detail.time.development,
    'Wet etch': detail.time.etch
  }
  const duration = durations[stage] ?? 0
  const elapsed = elapsedFraction * duration

  useEffect(() => () => clock.pause(), [clock])
  useEffect(() => {
    clock.pause()
    play(false)
    setTime(t.active ? end : 0)
  }, [clock, detail, t.active, end])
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
  const stripping = phase === 'Strip'
  const stageTitle = stripping ? 'Wet strip' : pass.label
  const showPosition = steps.length !== 5 || steps.some((s) => s.occurrence > 1)

  return (
    <>
      <div
        className="ps-layer relative col-start-1 row-start-2 min-w-0 overflow-hidden pointer-events-none text-sim-viewport-text z-[1]
        [&_button]:pointer-events-auto [&_button]:bg-sim-viewport-bar [&_button]:border-[#496172] [&_button]:text-[#deebf2]
        [&_button:is(:hover,[aria-pressed=true])]:bg-[#274b50] [&_button:is(:hover,[aria-pressed=true])]:text-[#a4efdf]
        [&_button:is(:hover,[aria-pressed=true])]:border-[#70c8b6]"
      >
        <Scene
          studio={t}
          host={host}
          frame={{
            stage,
            fraction,
            progress,
            site,
            cut: view === 'Section',
            liquid
          }}
          playing={playing}
        />
        {view === 'Mask' && <Mask studio={t} />}
        {view === 'Wafer' && <Wafer studio={t} seconds={state.etch} />}
        {(view === 'Process' || view === 'Section') && (
          <>
            <div
              className="ps-caption absolute flex gap-3 items-center top-[18px] left-5 text-[12px] [&_strong]:text-[16px] [&_strong]:text-white
              max-[831px]:top-2.5 max-[831px]:left-3"
            >
              {showPosition && time < end && (
                <span className="shrink-0">Step {index + 1}</span>
              )}
              <strong>{time === end ? 'Final pattern' : stageTitle}</strong>
              <span>
                {view === 'Section'
                  ? 'Section Y ' + fmt(detail.source.probe.y, 3) + ' µm'
                  : 'Die (' + state.site.x + ', ' + state.site.y + ') mm'}
              </span>
            </div>
            <div
              className="ps-legend absolute flex gap-3 items-center right-5 top-[22px] text-[12px]
              [&_span]:before:inline-block [&_span]:before:size-[9px] [&_span]:before:rounded-[3px] [&_span]:before:mr-1.5
              max-[1051px]:left-5 max-[1051px]:top-[46px] max-[1051px]:text-[11px] max-[1051px]:right-auto
              max-[831px]:top-9 max-[831px]:left-3 max-[366px]:gap-1.5"
            >
              <span className="before:bg-[#e8ac58]">Resist</span>
              <span className="before:bg-[#f07540]">Exposed</span>
              <span className="before:bg-[#70cad2]">Oxide</span>
              <span className="before:bg-[#556f91]">Silicon</span>
              {stripping && liquid && (
                <span className="before:bg-[#a78bfa]">Solvent</span>
              )}
            </div>
          </>
        )}
      </div>
      <div className="ps-transport row-start-3 col-start-1 min-w-0 bg-sim-surface px-5 pb-3.5 max-[831px]:px-3 max-[831px]:pb-3">
        {view !== 'Mask' ? (
          <>
            <div
              className="ps-readings grid grid-cols-4 gap-1.5 mb-3 py-[13px] border-b border-sim-divider text-[12px] text-sim-secondary
              [&_b]:text-sim-text [&_b]:font-semibold [&_b]:ml-1 max-[1051px]:[&_b]:block max-[1051px]:[&_b]:mt-[5px]
              max-[1051px]:[&_b]:ml-0 max-[831px]:text-[11px]"
              aria-label="At measurement point"
            >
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
            <div
              style={
                steps.length === 5
                  ? undefined
                  : {
                      gridTemplateColumns:
                        'repeat(' +
                        Math.ceil(
                          (steps.length + 1) / Math.ceil((steps.length + 1) / 5)
                        ) +
                        ',minmax(0,1fr))'
                    }
              }
              className="ps-steps grid grid-cols-6 gap-1.5 max-[1051px]:[&_button]:px-0.5 max-[1051px]:[&_button]:py-1.5
              max-[831px]:gap-[3px] max-[831px]:grid-cols-[1fr_1.1fr_1.2fr_0.9fr_0.82fr_0.9fr]
              max-[831px]:[&_button]:text-[11px] max-[366px]:[&_button]:text-[10px]"
            >
              {steps.map(({ label: name }, i) => (
                <button
                  key={i}
                  className="min-w-0 truncate"
                  title={name}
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
            <p
              className="ps-reason text-[13px] text-sim-secondary leading-[1.4] min-h-[2.8em] my-[11px]
              max-[831px]:text-[12px] max-[831px]:min-h-[4.2em] max-[831px]:my-2"
              aria-live="polite"
            >
              {time === end ? finalMessage : captions[stage]}
            </p>
            <div
              className="ps-play flex items-center gap-2 [&_input]:accent-sim-accent [&_input]:min-w-12 [&_input]:max-w-[570px] [&_input]:flex-1 [&_input]:p-0
              [&_button]:w-[94px] [&_select]:w-[68px] [&_output]:text-right [&_output]:w-[142px] [&_output]:text-[12px]
              max-[831px]:gap-[5px] max-[831px]:[&_button]:w-[75px] max-[831px]:[&_button]:py-1.5 max-[831px]:[&_button]:px-px
              max-[831px]:[&_select]:w-[58px] max-[831px]:[&_select]:py-1.5 max-[831px]:[&_select]:px-0.5
              max-[831px]:[&_output]:w-[106px] max-[831px]:[&_output]:text-[11px]"
            >
              <button
                className="ps-primary border-transparent bg-sim-accent text-white hover:bg-sim-accent-hover"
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
                {timed(stage)
                  ? formatSeconds(elapsed) +
                    ' / ' +
                    formatSeconds(duration) +
                    ' s'
                  : phase}
              </output>
            </div>
            <div
              className="ps-options mt-3 flex gap-[18px] items-center flex-wrap [&_label]:flex-row [&_label]:items-center [&_label]:cursor-pointer
              max-[831px]:gap-2.5 max-[831px]:[&_label]:text-[11px] max-[366px]:gap-1.5 max-[366px]:[&_label]:text-[10px]"
            >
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
                Show liquids
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={view === 'Section'}
                  disabled={view === 'Wafer'}
                  onChange={(e) =>
                    t.setView(e.target.checked ? 'Section' : 'Process')
                  }
                />
                Cutaway
              </label>
            </div>
          </>
        ) : (
          <div
            className="ps-reason text-[13px] text-sim-secondary leading-[1.4] min-h-[2.8em] my-[11px]
            max-[831px]:text-[12px] max-[831px]:min-h-[4.2em] max-[831px]:my-2"
          >
            The mask defines where light can reach the resist. Adjust an opening
            or set the probe, then view the process.
          </div>
        )}
      </div>
    </>
  )
}
