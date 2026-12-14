import { translateMask, type ContactStudy } from '../stack/design'
import { prepareWindow, compareScores, type WindowScore } from '../stack/window'
import type { ProcessEvidence } from '../program/evidence'
import { baseProgram } from '../program/catalog'
import { compile } from '../program/sequence'
import { processModel } from '../program/model'
import { oxideRemaining } from '../wafer/process'
export { validTrial, validStudyRun } from './validation'
import { developedFilm } from './resist'
import { StudyFields } from './reuse'
import { imageField, breakthrough, depthSteps } from './image'
import {
  openingDistance,
  rateEnvelope,
  probeIndex,
  siliconWidth
} from './material'
import { trialAt, validStudy, type PatternStudy } from './study'

export interface Trial {
  score?: WindowScore
  minWidthUm: number | null
  maxWidthUm: number | null
  remainingNm: number
  lateralNm: number
  activeSeconds?: number
  rejected?: boolean
  openCells: number
}

export type Outcome = 'complete' | 'cancelled' | 'deadline'

export interface StudyRun {
  id: string
  source: PatternStudy
  outcome: Outcome
  trials: Trial[]
  evidence?: ProcessEvidence
}

function prepareWafer(source: PatternStudy) {
  const model = processModel(source.program ?? baseProgram, source.substrate)

  return {
    envelope: rateEnvelope(
      source.substrate,
      source.variationPercent,
      model.rate
    ),
    conditions: model.conditions,
    checks: model.checks
  }
}

interface PreparedWafer {
  source: PatternStudy
  wafer: ReturnType<typeof prepareWafer>
}

function prepare(
  source: PatternStudy,
  fields: StudyFields,
  previous?: PreparedWafer
) {
  if (!validStudy(source)) {
    throw Error('Invalid patterned study or unresolved target')
  }

  const { layout, mask, kernel } = fields.begin(source)
  const program = source.program ?? baseProgram
  const timeline = compile(program, source)
  const wafer =
    previous &&
    previous.source.variationPercent === source.variationPercent &&
    JSON.stringify(previous.source.substrate) ===
      JSON.stringify(source.substrate) &&
    JSON.stringify((previous.source.program ?? baseProgram).methods) ===
      JSON.stringify(program.methods)
      ? previous.wafer
      : prepareWafer(source)

  return {
    timeline,
    programmed: !!source.program,
    wafer,
    checks: wafer.checks,
    layout,
    mask,
    kernel,
    envelope: wafer.envelope,
    index: probeIndex(layout, source.probe),
    oxide: source.substrate.oxideNm
  }
}

type Prepared = ReturnType<typeof prepare>

function transfer(distance: Float64Array) {
  let openCells = 0

  for (const d of distance) {
    if (d === 0) {
      openCells++
    }
  }

  return { distance, openCells }
}

function measure(
  prepared: Prepared,
  material: ReturnType<typeof transfer>,
  etch: number,
  raw: { exposure: number; development: number; etch: number }
): Trial {
  const { layout, index, envelope, oxide } = prepared
  const { openCells, distance } = material
  const { clock } = prepared.timeline
  const activeSeconds =
    raw.exposure * clock.exposure +
    raw.development * clock.development +
    raw.etch * clock.etch
  const minTravel = (envelope.minRate * etch) / 60
  const maxTravel = (envelope.maxRate * etch) / 60

  return {
    ...(prepared.programmed ? { activeSeconds } : {}),
    ...(prepared.checks.accepted === false ? { rejected: true } : {}),
    openCells,
    minWidthUm: siliconWidth(layout, distance, index, oxide, minTravel),
    maxWidthUm: siliconWidth(layout, distance, index, oxide, maxTravel),
    remainingNm: openCells ? oxideRemaining(oxide, minTravel, 0) : oxide,
    lateralNm: openCells ? maxTravel : 0
  }
}

// Reconstruct one selected candidate for inspection. Camera and clock changes
// can sample these retained fields without running a search.
function inspect(
  study: PatternStudy,
  index: number,
  fields: StudyFields,
  previous?: PreparedWafer & {
    recipe: ReturnType<typeof trialAt>
    intensity: Float64Array
    history: Float64Array
    developed: ReturnType<typeof developedFilm>
    arrival: Float64Array
    distance: Float64Array
  }
) {
  const source = structuredClone(study)
  const prepared = prepare(source, fields, previous)
  const raw = trialAt(source, index)
  const { total } = prepared.timeline
  const recipe = {
    ...raw,
    exposure: raw.exposure * total.exposure,
    development: raw.development * total.development,
    etch: raw.etch * total.etch
  }
  const light =
    previous &&
    previous.source.columns === source.columns &&
    JSON.stringify(previous.source.apertures) ===
      JSON.stringify(source.apertures) &&
    JSON.stringify(previous.recipe.source) === JSON.stringify(recipe.source)
      ? previous
      : undefined
  const intensity =
    light?.intensity ??
    imageField(prepared.layout, prepared.mask, recipe.source, prepared.kernel)
  const exposed = light?.recipe.exposure === recipe.exposure ? light : undefined
  const history =
    exposed?.history ?? new Float64Array(prepared.layout.size * depthSteps)
  const arrival =
    exposed?.arrival ?? breakthrough(intensity, recipe.exposure, history)
  const sameDevelopment =
    exposed?.recipe.development === recipe.development ? exposed : undefined
  const material = transfer(
    sameDevelopment?.distance ??
      openingDistance(prepared.layout, arrival, recipe.development)
  )
  const developed =
    sameDevelopment?.developed ?? developedFilm(history, recipe.development)

  return {
    source,
    wafer: prepared.wafer,
    timeline: prepared.timeline,
    time: {
      exposure: raw.exposure * prepared.timeline.clock.exposure,
      development: raw.development * prepared.timeline.clock.development,
      etch: raw.etch * prepared.timeline.clock.etch
    },
    checks: prepared.checks,
    recipe,
    layout: prepared.layout,
    mask: prepared.mask,
    sites: prepared.envelope.sites,
    intensity,
    arrival,
    history,
    developed,
    distance: material.distance,
    trial: measure(prepared, material, recipe.etch, raw)
  }
}

type Single = ReturnType<typeof inspect>

function passes(study: ContactStudy) {
  const { stack, ...common } = study

  return {
    first: {
      ...common,
      apertures: stack.first,
      exposureSeconds: [stack.firstExposure],
      developmentSeconds: [stack.firstDevelopment],
      etchSeconds: [stack.firstEtch]
    },
    second: {
      ...common,
      apertures: translateMask(common.apertures, stack.offset)
    }
  }
}

function doseSamples(
  study: ContactStudy,
  layout: Single['layout'],
  intensity: Float64Array,
  exposure: number,
  cache: StudyFields,
  key: string,
  nominal?: Float64Array
) {
  const development = study.developmentSeconds[0]

  return [-1, 0, 1].map((dir) => {
    const seconds = exposure * (1 + (dir * study.stack.dosePercent) / 100)

    if (nominal && seconds === exposure) {
      return nominal
    }

    const doseKey = key + ':' + seconds

    return cache.field(doseKey + ':' + development, () =>
      openingDistance(
        layout,
        cache.field(doseKey, () => breakthrough(intensity, seconds)),
        development
      )
    )
  })
}

export function inspectTrial(
  study: PatternStudy,
  index: number,
  previous?: Single & {
    contact?: { first: Single; distances: Float64Array[]; design: ContactStudy }
  }
) {
  const fields = new StudyFields()

  if (!study.stack) {
    return { ...inspect(study, index, fields, previous), contact: undefined }
  }

  if (!validStudy(study)) {
    throw Error('Invalid two-mask design')
  }

  const design = structuredClone({ ...study, stack: study.stack })
  const { first, second } = passes(design)
  const a = inspect(first, 0, new StudyFields(), previous?.contact?.first)
  const b = inspect(second, index, fields, previous)
  const retained = previous?.contact
  const distances =
    retained &&
    previous.distance === b.distance &&
    retained.design.stack.dosePercent === design.stack.dosePercent
      ? retained.distances
      : doseSamples(
          design,
          b.layout,
          b.intensity,
          b.recipe.exposure,
          fields,
          'selected',
          b.distance
        )
  const { map, trial, films } = prepareWindow(
    design,
    b.layout,
    a.distance,
    b.sites
  )(distances, b.recipe.etch, true)

  return { ...b, trial, contact: { first: a, design, map, distances, films } }
}

function* enumerateContact(study: ContactStudy, fields: StudyFields) {
  const { first, second } = passes(study)
  const a = inspect(first, 0, new StudyFields())
  const { layout, mask, kernel } = fields.begin(second)
  const measureWindow = prepareWindow(study, layout, a.distance, a.sites)
  const source = study.sources[0]
  const key = JSON.stringify(source)
  const intensity = fields.field(key, () =>
    imageField(layout, mask, source, kernel)
  )

  for (const exposure of study.exposureSeconds) {
    const distances = doseSamples(
      study,
      layout,
      intensity,
      exposure,
      fields,
      key
    )

    for (const etch of study.etchSeconds) {
      yield measureWindow(distances, etch).trial
    }
  }
}

// Inner timings never invalidate an outer field. Cache hits across calls
// require the same physical mask, sources and upstream recipe.
export function* enumerate(
  study: PatternStudy,
  fields = new StudyFields(),
  record?: (evidence: ProcessEvidence) => void
): Generator<Trial> {
  if (study.stack) {
    if (!validStudy(study)) {
      throw Error('Invalid two-mask design')
    }

    yield* enumerateContact({ ...study, stack: study.stack }, fields)

    return
  }

  const prepared = prepare(study, fields)

  if (
    prepared.checks.accepted === null &&
    study.program &&
    (study.program.methods.validation !== baseProgram.methods.validation ||
      study.program.methods.calibration !== baseProgram.methods.calibration)
  ) {
    throw Error(
      'Apply a measurement map with reserved sites before using this calibration or validation method.'
    )
  }

  const { total, clock, steps } = prepared.timeline

  if (study.program && record) {
    const { program } = study

    record({
      conditions: [
        ...prepared.wafer.conditions,
        ...steps.map(
          (step, i) => program.steps[i].operation + ' - ' + step.conditions
        )
      ],
      clock,
      checks: prepared.checks
    })
  }

  for (const source of study.sources) {
    const key = JSON.stringify(source)
    const intensity = fields.field(key, () =>
      imageField(prepared.layout, prepared.mask, source, prepared.kernel)
    )

    for (const seconds of study.exposureSeconds) {
      const exposure = seconds * total.exposure
      const doseKey = key + ':' + exposure
      const arrival = fields.field(doseKey, () =>
        breakthrough(intensity, exposure)
      )

      for (const duration of study.developmentSeconds) {
        const development = duration * total.development
        const distance = fields.field(doseKey + ':' + development, () =>
          openingDistance(prepared.layout, arrival, development)
        )
        const material = transfer(distance)

        for (const etch of study.etchSeconds) {
          yield measure(prepared, material, etch * total.etch, {
            exposure: seconds,
            development: duration,
            etch
          })
        }
      }
    }
  }
}

export function widthError(trial: Trial, study: PatternStudy) {
  if (
    trial.minWidthUm === null ||
    trial.maxWidthUm === null ||
    trial.minWidthUm === 0
  ) {
    return Infinity
  }

  return Math.max(
    Math.abs(trial.minWidthUm - study.widthUm),
    Math.abs(trial.maxWidthUm - study.widthUm)
  )
}

export function verdict(trial: Trial, study: PatternStudy) {
  if (trial.score) {
    return trial.score.nominal === 1 ? 'Within limits' : 'Nominal die failure'
  }

  if (trial.rejected) {
    return 'Outside validation limit'
  }

  if (!trial.openCells) {
    return 'Resist remains'
  }

  if (trial.remainingNm > 0) {
    return 'Oxide remains'
  }

  if (trial.lateralNm > study.lateralLimitNm) {
    return 'Lateral limit exceeded'
  }

  if (trial.maxWidthUm === null) {
    return 'Outside field'
  }

  if (!trial.minWidthUm) {
    return 'Probe covered'
  }

  if (widthError(trial, study) > study.toleranceUm) {
    return 'Width outside tolerance'
  }

  return 'Within limits'
}

export function rank(run: StudyRun) {
  const { source, trials } = run
  const objective = source.program?.objective

  const score = (trial: Trial) => {
    if (objective === 'duration' && trial.activeSeconds !== undefined) {
      return trial.activeSeconds
    }

    if (
      objective === 'balanced' &&
      trial.activeSeconds !== undefined &&
      source.program
    ) {
      return (
        widthError(trial, source) * 1000 +
        (source.program.timeCostNmPerMinute * trial.activeSeconds) / 60
      )
    }

    if (objective === 'lateral') {
      return trial.lateralNm
    }

    if (objective === 'window') {
      return (trial.maxWidthUm ?? 0) - (trial.minWidthUm ?? 0)
    }

    return widthError(trial, source)
  }

  const feasible = trials
    .map((trial, index) => ({ index, trial }))
    .filter(({ trial }) => verdict(trial, source) === 'Within limits')
    .map(({ index, trial }) => ({ index, score: score(trial) }))
    .sort((a, b) => {
      const left = trials[a.index].score,
        right = trials[b.index].score

      return left && right
        ? compareScores(left, right) || a.index - b.index
        : a.score - b.score || a.index - b.index
    })
    .map(({ index }) => index)

  return {
    feasible,
    best: run.outcome === 'complete' ? (feasible[0] ?? null) : null
  }
}
