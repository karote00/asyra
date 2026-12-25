import { type Core } from '@asyra/core'
import {
  opticalId,
  headIds,
  waferId,
  ComponentTypes,
  PropertyFields
} from '../constants'
import {
  opticalDefaults,
  illuminationSettings,
  validSettings,
  validEmitter,
  validOpticalRecipe,
  type OpticalRecipe
} from '../analysis/lithography/model'
import {
  validOpticalRun,
  type OpticalRun
} from '../analysis/lithography/process'
import { transferOpening, lineMask } from '../analysis/lithography/transfer'
import { waferRecipe } from './wafer'
import { defaultWafer, validRecipe } from '../analysis/wafer/process'

export function createOptical(core: Core) {
  return core.runTransaction(() => {
    core.createElement({
      id: opticalId,
      type: ComponentTypes.OPTICAL,
      name: 'Interference lithography',
      x: 0,
      y: 0,
      [PropertyFields.OPTICAL]: illuminationSettings(opticalDefaults)
    })
    headIds.forEach((id, i) => {
      const h = opticalDefaults.heads[i]

      core.createElementInParent(
        {
          id,
          type: ComponentTypes.OPTICAL_HEAD,
          name: 'Projection head ' + (i + 1),
          x: h.x,
          y: -h.height,
          rotation: -h.angle,
          [PropertyFields.OPTICAL_HEAD]: { irradiance: h.irradiance }
        },
        opticalId
      )
    })
  })
}

export function opticalRecipe(core: Core): OpticalRecipe {
  const settings = core.getElementComputedData(opticalId, [
    PropertyFields.OPTICAL
  ])?.[PropertyFields.OPTICAL]

  if (!validSettings(settings)) {
    throw Error('Invalid illumination settings')
  }

  const heads = headIds.map((id) => {
    const h = core.getElementComputedData(id, [
      'x',
      'y',
      'rotation',
      PropertyFields.OPTICAL_HEAD
    ])
    const emitter = h?.[PropertyFields.OPTICAL_HEAD]

    if (!h || !validEmitter(emitter)) {
      throw Error('Invalid optical head')
    }

    return {
      x: h.x,
      height: -Number(h.y),
      angle: -Number(h.rotation),
      irradiance: emitter.irradiance
    }
  })
  const recipe = { ...settings, heads }

  if (!validOpticalRecipe(recipe)) {
    throw Error('Head position or scan extends beyond the optical field')
  }

  return recipe
}

export function editOptical(core: Core, next: OpticalRecipe) {
  if (!validOpticalRecipe(next)) {
    throw Error('Head position or scan extends beyond the optical field')
  }

  const prior = opticalRecipe(core)
  const updates: Parameters<Core['updateElementProperties']>[0][number][] = []
  const settings = illuminationSettings(next)

  if (
    Object.entries(settings).some(
      ([key, v]) => prior[key as keyof typeof settings] !== v
    )
  ) {
    updates.push({
      elementId: opticalId,
      values: { [PropertyFields.OPTICAL]: settings }
    })
  }

  headIds.forEach((id, i) => {
    const h = next.heads[i],
      p = prior.heads[i]

    if (
      h.x !== p.x ||
      h.height !== p.height ||
      h.angle !== p.angle ||
      h.irradiance !== p.irradiance
    ) {
      updates.push({
        elementId: id,
        values: {
          x: h.x,
          y: -h.height,
          rotation: -h.angle,
          [PropertyFields.OPTICAL_HEAD]: { irradiance: h.irradiance }
        }
      })
    }
  })
  if (updates.length) {
    core.runTransaction(() => core.updateElementProperties(updates))
  }
}

export function retainOptical(core: Core, run: OpticalRun) {
  if (
    !validOpticalRun(run) ||
    core.getElementData(run.id) ||
    !core.getElementData(opticalId)
  ) {
    throw Error('Invalid or duplicate optical evidence')
  }

  return core.runTransaction(() =>
    core.createElementInParent(
      {
        id: run.id,
        type: ComponentTypes.OPTICAL_RESULT,
        name: 'Developed resist',
        x: 0,
        y: 0,
        [PropertyFields.OPTICAL_RESULT]: run
      },
      opticalId
    )
  )
}

function immutable<T>(v: T): T {
  if (v && typeof v === 'object' && !Object.isFrozen(v)) {
    Object.freeze(v)
    if (!Array.isArray(v) || typeof v[0] === 'object') {
      Object.values(v).forEach(immutable)
    }
  }

  return v
}

export function opticalRunReader(core: Core) {
  let previous = new Map<string, OpticalRun>()

  return () => {
    const next = new Map<string, OpticalRun>()

    for (const id of core.getElementChildren(
      opticalId,
      0,
      Number.MAX_SAFE_INTEGER
    ).elementIds) {
      if (headIds.some((head) => id === head)) {
        continue
      }

      let run = previous.get(id)

      if (!run) {
        const v = core.getElementComputedData(id, [
          PropertyFields.OPTICAL_RESULT
        ])?.[PropertyFields.OPTICAL_RESULT]

        if (!validOpticalRun(v) || v.id !== id) {
          throw Error('Invalid retained optical evidence')
        }

        run = immutable(v)
      }

      next.set(id, run)
    }

    previous = next

    return [...next.values()]
  }
}

export function transferOptical(core: Core, id: string) {
  const data = core.getElementData(id)

  if (!data || data.parentId !== opticalId) {
    throw Error('Select a retained optical result')
  }

  const run = core.getElementComputedData(id, [
    PropertyFields.OPTICAL_RESULT
  ])?.[PropertyFields.OPTICAL_RESULT]

  if (!validOpticalRun(run) || run.id !== id) {
    throw Error('Unreadable developed pattern')
  }

  const origin = transferOpening(run)
  const exists = !!core.getElementData(waferId)
  const recipe = {
    ...(exists ? waferRecipe(core) : defaultWafer),
    opticalTransfer: origin,
    mask: [lineMask(origin)]
  }

  if (!validRecipe(recipe)) {
    throw Error('Developed opening falls outside the wafer mask')
  }

  return core.runTransaction(() =>
    exists
      ? core.updateElementProperties([
          { elementId: waferId, values: { [PropertyFields.WAFER]: recipe } }
        ])
      : core.createElement({
          id: waferId,
          type: ComponentTypes.WAFER,
          name: 'Wafer with developed opening',
          x: 0,
          y: 0,
          [PropertyFields.WAFER]: recipe
        })
  )
}
