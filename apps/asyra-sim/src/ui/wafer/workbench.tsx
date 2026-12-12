import {
  formatMeasurement,
  formatOxideThickness
} from '../../presentation/format-measurement'
import { NumericInput } from '../shared/numeric-input'
import { formatSeconds } from '../../presentation/format-seconds'
import {
  waferMaskMaterial,
  openingSizeLabel
} from '../shared/process-materials'
import { type CSSProperties, useEffect, useRef, useMemo, useState } from 'react'
import type { SimRuntime } from '../../init/bootstrap'
import {
  compareWitness,
  waferMaterialState,
  type BlanketCoupon,
  fieldWidth,
  oxideRemaining,
  waferTravelField,
  type EtchedDie,
  type WaferRecipe,
  type WaferRun
} from '../../analysis/wafer/process'
import { downloadText } from '../projects/download-project'
import { WorkspaceHeader } from '../shell/workspace-header'
import { ProjectControls } from '../projects/project-controls'
import { useProjectId, useProjectRuntime } from '../runtime/use-project-runtime'
import {
  maskText,
  recipeFields,
  useWaferExperiment
} from './use-wafer-experiment'
import {
  MaskMap,
  SectionPlot,
  WaferMap,
  filmColor,
  siliconColor,
  useFilmSection,
  bathColor
} from './material-views'

import { DieSurface } from './die-surface'
import { MeasurementStudy } from './measurement-study'
import { WaferTimeStudy } from './time-study'
import { waferStageGuide } from './stage-guide'
import { useWaferPlayback } from './use-wafer-playback'

const panel = 'border-t border-sim-divider bg-sim-surface px-4 py-3'

const noop = () => undefined

function numericRows(text: string, width: number) {
  if (text.length > 32000) {
    throw new Error('Measurement input exceeds 32,000 characters.')
  }

  const lines = text.trim().split('\n')

  if (lines.length > 256) {
    throw new Error('Maximum 256 measurements.')
  }

  return lines.map((line) => {
    const values = line
      .split(',')
      .map((cell) => (cell.trim() ? Number(cell) : NaN))

    if (values.length !== width || !values.every(Number.isFinite)) {
      throw new Error(`Enter ${width} numbers in each row.`)
    }

    return values
  })
}

function CalibrationPanel({
  apply,
  disabled
}: {
  apply: (reference: string, coupons: BlanketCoupon[]) => Promise<void>
  disabled: boolean
}) {
  const [reference, setReference] = useState(''),
    [rows, setRows] = useState(''),
    [message, setMessage] = useState('')

  async function fit() {
    try {
      const coupons = numericRows(rows, 4).map(
        ([radiusMm, beforeNm, afterNm, seconds]) => ({
          radiusMm,
          beforeNm,
          afterNm,
          seconds
        })
      )

      await apply(reference, coupons)
      setMessage('Measured rates applied to the editable recipe.')
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <details className="my-3">
      <summary className="cursor-pointer font-semibold">
        Fit rates from blanket wafers
      </summary>
      <p className="my-2 text-xs text-sim-secondary">
        Use two radial positions measured under the same bath and film
        conditions, with oxide remaining at both positions.
      </p>
      <label>
        Measurement reference
        <input
          maxLength={72}
          value={reference}
          onChange={(e) => {
            setReference(e.target.value)
            setMessage('')
          }}
        />
      </label>
      <label className="mt-2">
        Coupon radius (mm), initial oxide (nm), final oxide (nm), time (s)
        <textarea
          aria-label="Blanket coupon measurements"
          rows={2}
          value={rows}
          onChange={(e) => {
            setRows(e.target.value)
            setMessage('')
          }}
        />
      </label>
      <button
        className="mt-2"
        disabled={disabled || !reference.trim() || !rows.trim()}
        onClick={() => void fit()}
      >
        Apply measured rates
      </button>
      {message && <output className="block text-xs">{message}</output>}
    </details>
  )
}

function WitnessPanel({ run, site }: { run: WaferRun; site: EtchedDie }) {
  const [text, setText] = useState(''),
    [reference, setReference] = useState('')
  const [error, setError] = useState(''),
    [report, setReport] = useState<ReturnType<typeof measurements> | null>(null)

  function measurements() {
    const points = numericRows(text, 6).map(
      ([dieX, dieY, x, y, seconds, remainingNm]) => {
        const witness = { dieX, dieY, x, y, seconds, remainingNm }

        return { ...witness, ...compareWitness(run, witness) }
      }
    )
    const rmsNm = Math.sqrt(
      points.reduce((s, p) => s + p.residualNm ** 2, 0) / points.length
    )
    const meanNm = points.reduce((s, p) => s + p.residualNm, 0) / points.length

    return {
      runId: run.id,
      rateSource: run.source.rateSource,
      reference: reference.trim(),
      points,
      rmsNm,
      meanNm
    }
  }

  function compare() {
    try {
      setReport(measurements())
      setError('')
    } catch (e) {
      setReport(null)
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <details className={panel}>
      <summary className="cursor-pointer font-semibold">
        Compare measured oxide thickness
      </summary>
      <p className="my-2 text-xs text-sim-secondary">
        Paste independent measurements as die X, die Y (mm), local X, local Y
        (µm), elapsed time (s), remaining oxide (nm). The current die is at{' '}
        {site.x}, {site.y} mm. Residuals are predicted minus measured.
      </p>
      <label>
        Holdout reference
        <input
          maxLength={180}
          value={reference}
          onChange={(e) => {
            setReference(e.target.value)
            setReport(null)
          }}
        />
      </label>
      <textarea
        aria-label="Film thickness measurements"
        value={text}
        rows={3}
        onChange={(e) => {
          setText(e.target.value)
          setReport(null)
          setError('')
        }}
      />
      <button disabled={!text.trim() || !reference.trim()} onClick={compare}>
        Compare measurements
      </button>
      {error && <p role="alert">{error}</p>}
      {report && (
        <div>
          <output>
            {report.points.length} measurements - RMS residual{' '}
            {formatMeasurement(report.rmsNm)} nm - mean signed residual{' '}
            {formatMeasurement(report.meanNm)} nm
          </output>
          <button
            className="ml-2"
            onClick={() =>
              downloadText(
                'wafer-thickness-comparison.json',
                JSON.stringify(report, null, 2),
                'application/json'
              )
            }
          >
            Export comparison
          </button>
        </div>
      )}
    </details>
  )
}

interface WaferInspectionProps {
  recipe: WaferRecipe
  run?: WaferRun
  autoStart: boolean
  saving: boolean
  speed: number
  setSpeed: (rate: number) => void
  pauseAtSteps: boolean
  setPauseAtSteps: (enabled: boolean) => void
  showEtchant: boolean
  setShowEtchant: (show: boolean) => void
  sourceControl: React.ReactNode
  acknowledge: () => void
}

function WaferInspection(props: WaferInspectionProps) {
  const { run, recipe } = props
  const sites = useMemo(
    () => run?.sites ?? waferTravelField(recipe),
    [run, recipe]
  )
  const sortedTravel = useMemo(
    () => sites.map((s) => s.travelNm).sort((a, b) => b - a),
    [sites]
  )

  return (
    <>
      <WaferViewer {...props} sites={sites} sortedTravel={sortedTravel} />
      <WaferTimeStudy
        recipe={recipe}
        slowestTravelNm={sortedTravel[sortedTravel.length - 1]}
        fastestTravelNm={sortedTravel[0]}
      />
    </>
  )
}

function WaferViewer({
  recipe,
  run,
  autoStart,
  saving,
  speed,
  setSpeed,
  sourceControl,
  pauseAtSteps,
  setPauseAtSteps,
  showEtchant,
  setShowEtchant,
  acknowledge,
  sites,
  sortedTravel
}: WaferInspectionProps & {
  sites: readonly EtchedDie[]
  sortedTravel: readonly number[]
}) {
  const center = useMemo(
    () => sites.findIndex((s) => s.x === 0 && s.y === 0),
    [sites]
  )
  const player = useRef<HTMLElement>(null)

  useEffect(() => {
    const top = player.current?.getBoundingClientRect().top

    if (
      autoStart &&
      top !== undefined &&
      (top < 0 || top > window.innerHeight * 0.5)
    ) {
      player.current?.scrollIntoView({ block: 'start' })
    }
  }, [autoStart])
  const [choice, choose] = useState<number | null>(null)
  const playback = useWaferPlayback(
    Boolean(run),
    autoStart,
    speed,
    setSpeed,
    pauseAtSteps,
    setPauseAtSteps,
    acknowledge
  )
  const { stage, fraction: portion } = playback.materialFrame
  const [inspectOpen, setInspectOpen] = useState(false)
  const [cutaway, setCutaway] = useState(true)
  const [cut, setCut] = useState(recipe.mask[0].y + recipe.mask[0].h / 2)
  const index = choice !== null && choice < sites.length ? choice : center
  const site = sites[index]
  const travel = site.travelNm * portion,
    remaining = oxideRemaining(recipe.oxideNm, travel, 0)
  const elapsed = formatSeconds(recipe.seconds * portion)
  const duration = formatSeconds(recipe.seconds)
  let playLabel = playback.atEtchStart ? 'Play etch' : 'Resume process'

  if (saving) {
    playLabel = 'Saving run…'
  } else if (playback.playing) {
    playLabel = 'Pause process'
  } else if (playback.finished) {
    playLabel = 'Replay etch'
  } else if (playback.waitingAtStep) {
    playLabel = 'Continue process'
  }

  const section = useFilmSection(recipe, cut, travel)
  const firstUncleared = sortedTravel.findIndex(
    (travel) => travel * portion < recipe.oxideNm
  )
  const openCount = firstUncleared < 0 ? sites.length : firstUncleared
  const options = useMemo(
    () =>
      sites.map((s, i) => (
        <option key={i} value={i}>
          X {s.x}, Y {s.y} mm
        </option>
      )),
    [sites]
  )

  const transferredSize = useMemo(
    () => (recipe.opticalTransfer ? openingSizeLabel(recipe.mask[0]) : null),
    [recipe]
  )
  const maskMaterial = waferMaskMaterial(recipe)
  const stripAction = recipe.opticalTransfer
    ? 'Removing transfer mask'
    : 'Removing photoresist'
  const stages = useMemo(() => waferStageGuide(recipe), [recipe])
  const stepIndex = stages.findIndex((step) => step.id === stage)
  const step = stages[stepIndex]
  let explanation = step.reason

  if (playback.finished) {
    explanation =
      remaining > 0
        ? `The mask is gone. ${formatOxideThickness(remaining)} nm of oxide remains at the openings on this die.`
        : 'The mask is gone. Silicon is exposed at the openings on this die.'
  }

  const equipment = stage === 'mask' || stage === 'load'
  const sceneTitle = {
    mask: 'Wafer above the bath',
    load:
      (playback.materialFrame.loading ?? 0) < 0.5
        ? 'Immersing the wafer'
        : 'Moving in to the die',
    etch: 'Etching the oxide',
    rinse: 'Rinsing the wafer',
    strip: playback.finished ? 'Etch complete' : stripAction
  }[stage]

  const materialStyle = {
    '--wafer-etchant-opacity': showEtchant ? playback.etchantOpacity : 0,
    '--wafer-resist-opacity': playback.resistOpacity
  } as CSSProperties

  return (
    <>
      <section
        ref={player}
        style={materialStyle}
        className="grid min-w-0 basis-full grid-cols-[minmax(0,1fr)] border-b border-sim-divider bg-sim-surface lg:grid-cols-[minmax(0,1fr)_21rem] xl:grid-cols-[minmax(0,1fr)_23rem]"
        aria-label="Process viewer"
      >
        <div className="min-w-0">
          <div className="flex min-h-[49px] items-center justify-between gap-2 border-b border-sim-divider bg-sim-raised px-[22px] py-2 max-[700px]:px-3">
            <div>
              <div className="flex items-baseline gap-2">
                <span className="text-[11px] font-semibold tabular-nums text-sim-selected-text">
                  Step {stepIndex + 1}/{stages.length}
                </span>
                <h2 className="text-sm font-[650]">{sceneTitle}</h2>
              </div>
              <p className="mt-0.5 text-[11px] text-sim-secondary">
                <span aria-label="Step transition">
                  {playback.finished
                    ? 'Inspect the etched pattern.'
                    : step.next}
                </span>
                {transferredSize && (
                  <span className="block">
                    Transferred opening{' '}
                    <strong aria-label="Transferred opening size">
                      {transferredSize}
                    </strong>
                  </span>
                )}
              </p>
            </div>
            <span className="ml-auto hidden text-xs text-sim-muted md:inline">
              {equipment
                ? `Ø ${recipe.diameterMm} mm wafer`
                : `Die (${site.x}, ${site.y}) mm - 32 × 22 µm mask field`}
            </span>
            <button
              disabled={equipment}
              aria-pressed={!equipment && cutaway}
              className="shrink-0 touch-manipulation text-xs aria-pressed:border-sim-focus aria-pressed:bg-sim-selected aria-pressed:text-sim-selected-text"
              onClick={() => setCutaway((value) => !value)}
            >
              Cutaway
            </button>
          </div>
          <div
            role="group"
            aria-label="Wafer viewport"
            className="overflow-hidden bg-sim-viewport"
          >
            <DieSurface
              site={site}
              stage={stage}
              loading={playback.materialFrame.loading}
              stripped={playback.finished}
              recipe={recipe}
              travel={travel}
              cut={cutaway ? cut : undefined}
              section={section}
            />
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-sim-divider bg-sim-raised px-[22px] py-1.5 text-[11px] text-sim-secondary max-[700px]:px-3">
            {[
              [maskMaterial.surface, maskMaterial.label],
              [filmColor, 'Silicon dioxide'],
              [siliconColor, 'Silicon']
            ].map(([color, label]) => (
              <span key={label} className="flex items-center gap-1.5">
                <i
                  className="inline-block size-2.5 rounded-sm"
                  style={{ background: color }}
                />
                {label}
              </span>
            ))}
            <button
              type="button"
              role="switch"
              aria-label="Show buffered oxide etchant"
              aria-checked={showEtchant}
              onClick={() => setShowEtchant(!showEtchant)}
              className="inline-flex min-h-9 touch-manipulation items-center gap-2 rounded-md bg-transparent px-2 text-[11px] font-medium"
            >
              <span
                aria-hidden="true"
                className="inline-flex h-4 w-7 items-center rounded-full p-0.5"
                style={{
                  backgroundColor: showEtchant ? bathColor : 'var(--sim-muted)'
                }}
              >
                <span
                  className={
                    'size-3 rounded-full bg-white shadow-sm ' +
                    (showEtchant ? 'translate-x-3' : '')
                  }
                />
              </span>
              Buffered oxide etchant
            </button>
          </div>
        </div>
        <fieldset
          disabled={saving || autoStart}
          aria-busy={saving}
          aria-label="Process playback"
          className="m-0 grid min-w-0 content-start gap-2 border-0 px-4 py-3 sm:px-5 lg:gap-3 lg:border-l lg:border-sim-divider lg:p-5"
        >
          <h3 className="hidden text-sm lg:block">Process playback</h3>
          <p className="text-xs text-sim-secondary">
            {playback.atEtchStart
              ? 'Start at the wet etch, or play from wafer preparation.'
              : 'Use the steps to inspect a stage or replay from the beginning.'}
          </p>
          <div className="grid grid-cols-[9.5rem_minmax(0,max-content)] items-center gap-2">
            <button
              className="min-h-9 whitespace-nowrap border-sim-accent bg-sim-accent text-white hover:bg-sim-accent-hover"
              onClick={playback.playing ? playback.pause : playback.play}
            >
              <span aria-hidden="true" className="mr-2">
                {playback.playing ? 'Ⅱ' : '▶'}
              </span>
              {playLabel}
            </button>
            <button
              type="button"
              className="min-h-9 px-2 text-xs"
              onClick={playback.playFromLoading}
            >
              Play full process
            </button>
          </div>
          <div className="grid max-w-[30rem] grid-cols-[4rem_minmax(0,1fr)_minmax(0,1fr)] items-start gap-x-3 gap-y-1 text-xs text-sim-secondary">
            <label className="gap-1">
              Speed
              <select
                aria-label="Playback speed"
                value={playback.speed}
                onChange={(e) => playback.changeSpeed(Number(e.target.value))}
              >
                {[0.5, 1, 2, 4].map((v) => (
                  <option key={v} value={v}>
                    {v}×
                  </option>
                ))}
              </select>
            </label>
            <div className="grid gap-1">
              <label htmlFor="wafer-exposure">Bath exposure</label>
              <output
                aria-label="Wet etch time"
                aria-live="off"
                className="font-semibold tabular-nums text-sim-text"
              >
                <span
                  className="inline-block text-right"
                  style={{ minWidth: duration.length + 'ch' }}
                >
                  {elapsed}
                </span>{' '}
                s<span className="sr-only"> of wet etching</span>
              </output>
            </div>
            <div className="grid gap-1 text-right">
              <span className="text-[11px] font-semibold">Oxide remaining</span>
              <strong className="tabular-nums text-sim-text">
                {formatOxideThickness(remaining)} nm
              </strong>
            </div>
            <input
              id="wafer-exposure"
              type="range"
              className="col-span-3 py-1 accent-sim-accent"
              aria-valuetext={
                formatSeconds(recipe.seconds * playback.fraction) + ' s'
              }
              min="0"
              max="1"
              step="0.005"
              value={playback.fraction}
              onChange={(e) => playback.seek('etch', Number(e.target.value))}
            />
          </div>
          <label className="flex-row items-center gap-2 border-t border-sim-divider pt-2">
            Playback source
            {sourceControl}
          </label>
          <div
            role="group"
            aria-label="Process stages"
            className="flex flex-wrap gap-1 lg:grid lg:gap-0.5"
          >
            {stages.map(({ id, label, short }, index) => {
              const active = stage === id
              const action =
                id === 'strip' && active && !playback.finished
                  ? `Remove ${maskMaterial.label.toLowerCase()}`
                  : label

              return (
                <button
                  key={id}
                  aria-label={action}
                  aria-pressed={active}
                  aria-current={active ? 'step' : undefined}
                  className="group flex transition-none items-center gap-3 rounded-md border border-transparent bg-transparent px-2 py-1.5 text-left text-xs font-medium text-sim-secondary hover:bg-sim-hover aria-pressed:border-sim-focus aria-pressed:bg-sim-selected aria-pressed:text-sim-selected-text lg:min-h-8"
                  onClick={() => playback.seek(id)}
                >
                  <span
                    aria-hidden="true"
                    className="hidden size-5 items-center justify-center rounded-full border border-sim-border text-[10px] tabular-nums group-aria-pressed:border-sim-accent lg:inline-flex"
                  >
                    {index + 1}
                  </span>
                  <span className="sm:hidden">{short}</span>
                  <span className="max-sm:hidden">{action}</span>
                  {active && (
                    <span
                      aria-hidden="true"
                      className="ml-auto hidden text-[11px] tabular-nums lg:inline"
                    >
                      {stage === 'etch'
                        ? `${elapsed} / ${duration} s`
                        : `${playback.stepProgress}%`}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
          <div className="grid gap-1.5 border-t border-sim-divider pt-2">
            <p
              role="status"
              aria-label="Step explanation"
              aria-atomic="true"
              className="min-h-12 text-xs leading-4 text-sim-secondary"
            >
              {explanation}
            </p>
            <label className="w-fit cursor-pointer flex-row items-center gap-2 py-1">
              <input
                type="checkbox"
                checked={pauseAtSteps}
                onChange={(e) => playback.changeStepMode(e.target.checked)}
              />
              Pause at each step
            </label>
          </div>
        </fieldset>
      </section>
      <details
        style={materialStyle}
        className="min-w-0 max-w-full border-0 py-0 open:basis-full"
        onToggle={(event) => setInspectOpen(event.currentTarget.open)}
      >
        <summary className="mx-3 mb-0 w-fit rounded-md border border-sim-border bg-sim-raised px-3 py-2 text-xs hover:bg-sim-hover sm:mx-4">
          <strong>Wafer map and measurements</strong>
        </summary>
        {inspectOpen && (
          <div className="grid max-w-[76rem] gap-5 p-4 lg:grid-cols-[minmax(190px,17rem)_minmax(0,1fr)]">
            <section className="min-w-0">
              <h2>Wafer map</h2>
              <p className="mt-1 mb-3 text-xs text-sim-muted">
                Ø {recipe.diameterMm} mm - {sites.length} patterned dies
              </p>
              <WaferMap
                recipe={recipe}
                sites={sites}
                index={index}
                onSite={choose}
                exposure={portion}
                clearAbove={sortedTravel[openCount - 1] ?? Infinity}
              />
              <label className="mt-2">
                Inspect die
                <select
                  aria-label="Inspect die"
                  value={index}
                  onChange={(e) => choose(Number(e.target.value))}
                >
                  {options}
                </select>
              </label>
              <button className="mt-2" onClick={() => choose(center)}>
                Center die
              </button>
              <output
                aria-label="Opening oxide comparison"
                aria-live="off"
                className="mt-2 block text-xs tabular-nums"
              >
                Selected {formatOxideThickness(remaining)} nm - Center{' '}
                {formatOxideThickness(
                  oxideRemaining(
                    recipe.oxideNm,
                    sites[center].travelNm * portion,
                    0
                  )
                )}{' '}
                nm
              </output>
              <p className="mt-2 text-xs text-sim-muted">
                At {elapsed} s, {openCount} / {sites.length} dies cleared at
                their mask openings. Green marks exposed silicon.
              </p>
              <p className="mt-1 text-xs text-sim-muted">
                Rates vary with distance from the center. Bath flow is outside
                this model.
              </p>
            </section>
            <section className="min-w-0">
              <h2>Mask transfer and section</h2>
              <div className="mt-3 grid grid-cols-[0.8fr_1.2fr] items-center gap-5 max-[720px]:grid-cols-1">
                <div className="aspect-[32/22] overflow-hidden rounded border border-sim-divider">
                  <MaskMap
                    recipe={recipe}
                    travel={travel}
                    stage={stage}
                    cut={cut}
                    onCut={setCut}
                  />
                </div>
                <div>
                  <label>
                    Section Y (µm)
                    <input
                      aria-label="Section Y"
                      type="range"
                      className="accent-sim-accent"
                      min="-11"
                      max="11"
                      step=".05"
                      value={cut}
                      onChange={(e) => setCut(Number(e.target.value))}
                    />
                  </label>
                  <SectionPlot
                    recipe={recipe}
                    section={section}
                    stage={stage}
                    cut={cut}
                  />
                  <p className="text-xs text-sim-muted">
                    {fieldWidth} µm across at Y = {formatMeasurement(cut)} µm -
                    initial oxide {formatMeasurement(recipe.oxideNm)} nm
                  </p>
                </div>
              </div>
            </section>
          </div>
        )}
        <dl className="mx-4 mt-3 grid max-w-[32rem] grid-cols-2 gap-2 border-t border-sim-divider pt-3">
          <div>
            <dt className="text-xs text-sim-muted">Opening material</dt>
            <dd data-testid="site-material">
              {remaining === 0 ? 'Exposed silicon' : 'Residual oxide'}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-sim-muted">Top lateral travel</dt>
            <dd>{formatMeasurement(travel)} nm</dd>
          </div>
        </dl>
        <p className="mx-4 mt-2 text-xs text-sim-muted">
          Vertical relief is exaggerated. The liquid and mask thicknesses are
          schematic.
        </p>
        {run && <WitnessPanel run={run} site={site} />}
      </details>
    </>
  )
}

function Experiment({
  runtime,
  revision
}: {
  runtime: SimRuntime
  revision: number
}) {
  const model = useWaferExperiment(runtime, revision)
  const [speed, setSpeed] = useState(1)
  const [showEtchant, setShowEtchant] = useState(true)
  const [pauseAtSteps, setPauseAtSteps] = useState(false)

  if (!model) {
    return <p>Opening wafer project…</p>
  }

  const { recipe, draft, run } = model
  const inspected = model.preview ? undefined : run

  return (
    <main className="flex min-w-0 flex-wrap items-start gap-x-2 gap-y-2 bg-sim-page pb-4">
      <WaferInspection
        key={inspected?.id ?? 'loaded'}
        run={inspected}
        saving={model.busy}
        showEtchant={showEtchant}
        setShowEtchant={setShowEtchant}
        speed={speed}
        setSpeed={setSpeed}
        pauseAtSteps={pauseAtSteps}
        setPauseAtSteps={setPauseAtSteps}
        sourceControl={
          <select
            aria-label="Playback source"
            className="w-auto text-xs disabled:opacity-60"
            disabled={!run}
            value={inspected ? 'retained' : 'recipe'}
            onChange={(e) => model.setPreview(e.target.value === 'recipe')}
          >
            <option value="recipe">Current recipe</option>
            <option value="retained">Retained run</option>
          </select>
        }
        autoStart={Boolean(inspected && inspected.id === model.autoplayRun)}
        acknowledge={model.acknowledgePlayback}
        recipe={inspected?.source ?? recipe}
      />
      <details className="min-w-0 max-w-full border-0 py-0 open:basis-full">
        <summary className="mx-3 mb-0 w-fit rounded-md border border-sim-border bg-sim-raised px-3 py-2 text-xs hover:bg-sim-hover sm:mx-4">
          <strong>Recipe and saved runs</strong>
        </summary>
        <div className="grid max-w-[65rem] gap-5 p-4 md:grid-cols-[minmax(0,32rem)_minmax(0,1fr)]">
          <section className="min-w-0">
            <h2>Process recipe</h2>
            <p className="my-2 text-xs leading-relaxed text-sim-secondary">
              {recipe.opticalTransfer
                ? 'Buffered oxide etch through the ideal mask derived from the developed resist.'
                : 'Buffered oxide etch through patterned resist on thermal SiO₂ / Si.'}{' '}
              Rinsing stops removal. Stripping the mask reveals the etched
              pattern.
            </p>
            <div className="grid grid-cols-2 gap-3">
              {recipeFields.map(([key, label]) => {
                const fractionDigits = key === 'diameterMm' ? 0 : 2

                return (
                  <label key={key}>
                    {label}
                    <NumericInput
                      fractionDigits={fractionDigits}
                      disabled={model.busy}
                      type="number"
                      step="any"
                      value={draft[key] ?? recipe[key]}
                      onChange={(e) => model.edit(key, e.target.value)}
                      onBlur={model.commit}
                    />
                  </label>
                )
              })}
            </div>
            {recipe.measurementMap && (
              <p className="mt-2 text-xs text-sim-secondary">
                Edge rate is the mean around the usable rim. Changing a rate,
                diameter or provenance returns the recipe to a radial field.
              </p>
            )}
            <label className="mt-3">
              Rate provenance
              <input
                disabled={model.busy}
                maxLength={180}
                value={draft.rateSource ?? recipe.rateSource}
                onChange={(e) => model.edit('rateSource', e.target.value)}
                onBlur={model.commit}
              />
            </label>
            <CalibrationPanel
              apply={model.calibrate}
              disabled={model.busy || !model.valid}
            />
            <details className="my-4">
              <summary className="cursor-pointer font-semibold">
                Reticle layout
              </summary>
              <label className="mt-2">
                Mask openings (x, y, width, height in µm)
                <textarea
                  aria-label="Mask openings"
                  rows={7}
                  disabled={model.busy}
                  value={draft.mask ?? maskText(recipe.mask)}
                  onChange={(e) => model.edit('mask', e.target.value)}
                  onBlur={model.commit}
                />
              </label>
            </details>
            {!model.valid && (
              <p role="alert">
                Invalid recipe or mask. Use 100, 150, 200 or 300 mm wafers, 5–20
                mm die pitch and openings inside the 32 × 22 µm field.
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                className="border-sim-accent bg-sim-accent text-white hover:bg-sim-accent-hover"
                disabled={model.busy || !model.valid}
                onClick={() => void model.execute()}
              >
                Run wafer etch and save
              </button>
              {model.busy && <button onClick={model.cancel}>Cancel</button>}
              <button
                disabled={model.busy || !model.canUndo}
                onClick={() => model.history('undo')}
              >
                Undo
              </button>
              <button
                disabled={model.busy}
                onClick={() => model.history('redo')}
              >
                Redo
              </button>
            </div>
            {model.error && <p role="alert">{model.error}</p>}
          </section>
          {run && (
            <section className="min-w-0">
              <label>
                Retained wafer run
                <select
                  aria-label="Retained wafer run"
                  value={run.id}
                  onChange={(e) => model.select(e.target.value)}
                >
                  {model.runs.map((r, i) => (
                    <option value={r.id} key={r.id}>
                      Run {i + 1} - {formatSeconds(r.source.seconds)} s
                    </option>
                  ))}
                </select>
              </label>
              <p className="mt-2 text-xs text-sim-secondary">
                {formatMeasurement(run.source.oxideNm)} nm oxide -{' '}
                {run.source.measurementMap
                  ? 'Coordinate rate field'
                  : `${formatMeasurement(run.source.centerRate)} to ${formatMeasurement(run.source.edgeRate)} nm/min`}{' '}
                - {run.source.rateSource}
              </p>
              <button
                className="mt-3"
                onClick={() =>
                  downloadText(
                    'wafer-material-state.json',
                    JSON.stringify(waferMaterialState(run)),
                    'application/json'
                  )
                }
              >
                Export stripped wafer
              </button>
            </section>
          )}
          <MeasurementStudy
            recipe={recipe}
            apply={model.applyMap}
            disabled={model.busy || !model.valid}
          />
          <details className="md:col-span-full">
            <summary className="cursor-pointer font-semibold">
              Model assumptions
            </summary>
            <p className="mt-2 text-xs leading-relaxed">
              Reaction-limited isotropic oxide removal at constant bath
              conditions. The default field varies with radius. A fitted wafer
              map also models X and Y gradients at each die center. A 2 mm
              exclusion surrounds complete dies. Silicon and the intact mask are
              ideal stops. Each die contains the same patterned process cell.
            </p>
          </details>
        </div>
      </details>
    </main>
  )
}

export function WaferWorkbench() {
  const [host, setHost] = useState<HTMLDivElement | null>(null)
  const { resources, lifecycle, revision } = useProjectRuntime(
    host,
    noop,
    'wafer'
  )

  const projectId = useProjectId(resources?.session)

  const optical = lifecycle.runtime?.opticalView.getSnapshot()
  const opticalParams = new URLSearchParams({ example: 'lithography' })

  if (optical?.recipe && projectId) {
    opticalParams.set('projectId', projectId)
    if (optical.linkedRun) {
      opticalParams.set('exposureId', optical.linkedRun)
    }
  }

  return (
    <div className="min-h-dvh bg-sim-page text-sim-text">
      <WorkspaceHeader title="Wafer oxide etch">
        <nav
          aria-label="Examples"
          className="flex items-center gap-5 max-[520px]:flex-col max-[520px]:items-start max-[520px]:gap-0 max-[520px]:text-xs"
        >
          <a href={'?' + opticalParams}>Lithography</a>
          <a href="?example=robot">
            Robot arm<span className="max-[520px]:sr-only"> example</span>
          </a>
        </nav>
        {resources && (
          <ProjectControls
            session={resources.session}
            ready={lifecycle.status === 'ready'}
          />
        )}
      </WorkspaceHeader>
      <div
        ref={setHost}
        className="pointer-events-none absolute size-px overflow-hidden opacity-0"
        aria-hidden="true"
      />
      {lifecycle.error && <p role="alert">{lifecycle.error}</p>}
      {lifecycle.status === 'ready' && lifecycle.runtime ? (
        <Experiment
          key={lifecycle.generation}
          runtime={lifecycle.runtime}
          revision={revision}
        />
      ) : (
        <p>Opening wafer…</p>
      )}
    </div>
  )
}
