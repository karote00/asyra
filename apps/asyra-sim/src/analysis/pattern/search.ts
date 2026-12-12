import { hasExactOwnKeys } from '../../domain/records'
import { oxideRemaining } from '../wafer/process'
import { grid } from './mask'
import { developedFilm } from './resist'
import { StudyFields } from './reuse'
import { imageField, breakthrough, depthSteps } from './image'
import {
  openingDistance,
  rateEnvelope,
  probeIndex,
  siliconWidth
} from './material'
import { trialCount, trialAt, validStudy, type PatternStudy } from './study'

export interface Trial {
  minWidthUm: number | null
  maxWidthUm: number | null
  remainingNm: number
  lateralNm: number
  openCells: number
}

export type Outcome = 'complete' | 'cancelled' | 'deadline'

export interface StudyRun {
  id: string
  source: PatternStudy
  outcome: Outcome
  trials: Trial[]
}

function prepare(source: PatternStudy, fields: StudyFields) {
  if (!validStudy(source)) {
    throw Error('Invalid patterned study or unresolved target')
  }

  const { layout, mask, kernel } = fields.begin(source)
  const envelope = rateEnvelope(source.substrate, source.variationPercent)

  return {
    layout,
    mask,
    kernel,
    envelope,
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
  etch: number
): Trial {
  const { layout, index, envelope, oxide } = prepared
  const { openCells, distance } = material
  const minTravel = (envelope.minRate * etch) / 60
  const maxTravel = (envelope.maxRate * etch) / 60

  return {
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
  previous?: {
    source: PatternStudy
    recipe: ReturnType<typeof trialAt>
    intensity: Float64Array
    history: Float64Array
    developed: ReturnType<typeof developedFilm>
    arrival: Float64Array
    distance: Float64Array
  }
) {
  const source = structuredClone(study)
  const prepared = prepare(source, fields)
  const recipe = trialAt(source, index)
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
    recipe,
    layout: prepared.layout,
    mask: prepared.mask,
    sites: prepared.envelope.sites,
    intensity,
    arrival,
    history,
    developed,
    distance: material.distance,
    trial: measure(prepared, material, recipe.etch)
  }
}

export function inspectTrial(
  study: PatternStudy,
  index: number,
  previous?: ReturnType<typeof inspect>
) {
  return inspect(study, index, new StudyFields(), previous)
}

// Inner timings never invalidate an outer field. Cache hits across calls
// require the same physical mask, sources and upstream recipe.
export function* enumerate(
  study: PatternStudy,
  fields = new StudyFields()
): Generator<Trial> {
  const prepared = prepare(study, fields)

  for (const source of study.sources) {
    const key = JSON.stringify(source)
    const intensity = fields.field(key, () =>
      imageField(prepared.layout, prepared.mask, source, prepared.kernel)
    )

    for (const exposure of study.exposureSeconds) {
      const doseKey = key + ':' + exposure
      const arrival = fields.field(doseKey, () =>
        breakthrough(intensity, exposure)
      )

      for (const development of study.developmentSeconds) {
        const distance = fields.field(doseKey + ':' + development, () =>
          openingDistance(prepared.layout, arrival, development)
        )
        const material = transfer(distance)

        for (const etch of study.etchSeconds) {
          yield measure(prepared, material, etch)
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
  const feasible = trials
    .map((trial, index) => ({ index, trial }))
    .filter(({ trial }) => verdict(trial, source) === 'Within limits')
    .sort((a, b) => widthError(a.trial, source) - widthError(b.trial, source))
    .map(({ index }) => index)

  return {
    feasible,
    best: run.outcome === 'complete' ? (feasible[0] ?? null) : null
  }
}

export function validTrial(
  value: unknown,
  source: PatternStudy
): value is Trial {
  if (
    !hasExactOwnKeys(value, [
      'minWidthUm',
      'maxWidthUm',
      'openCells',
      'remainingNm',
      'lateralNm'
    ])
  ) {
    return false
  }

  const layout = grid(source.columns)

  const validWidth = (w: unknown): w is number | null =>
    w === null ||
    (typeof w === 'number' &&
      w >= 0 &&
      Number.isInteger(w / layout.pitch) &&
      w / layout.pitch <= layout.columns - 2)

  return (
    validWidth(value.minWidthUm) &&
    validWidth(value.maxWidthUm) &&
    (value.maxWidthUm === null ||
      (value.minWidthUm !== null && value.minWidthUm <= value.maxWidthUm)) &&
    typeof value.openCells === 'number' &&
    Number.isInteger(value.openCells) &&
    value.openCells >= 0 &&
    value.openCells <= layout.size &&
    typeof value.remainingNm === 'number' &&
    value.remainingNm >= 0 &&
    value.remainingNm <= source.substrate.oxideNm &&
    typeof value.lateralNm === 'number' &&
    value.lateralNm >= 0 &&
    Number.isFinite(value.lateralNm)
  )
}

export function validStudyRun(value: unknown): value is StudyRun {
  if (
    !hasExactOwnKeys(value, ['id', 'source', 'outcome', 'trials']) ||
    typeof value.id !== 'string' ||
    !value.id.length ||
    value.id.length > 128 ||
    !validStudy(value.source) ||
    !Array.isArray(value.trials)
  ) {
    return false
  }

  const source = value.source
  const count = trialCount(source)

  return (
    (value.outcome === 'complete'
      ? value.trials.length === count
      : (value.outcome === 'deadline' || value.outcome === 'cancelled') &&
        value.trials.length < count) &&
    Array.from(value.trials).every((trial) => validTrial(trial, source))
  )
}
