import { runTransaction, type Core } from '@asyra/core'
import { ComponentTypes, PropertyFields, waferId } from '../constants'
import {
  defaultWafer,
  validRecipe,
  validWaferRun,
  type WaferRecipe,
  type WaferRun
} from '../analysis/wafer/process'

export function createWafer(core: Core) {
  return runTransaction(() =>
    core.createElement({
      id: waferId,
      type: ComponentTypes.WAFER,
      name: 'Patterned oxide wafer',
      x: 0,
      y: 0,
      [PropertyFields.WAFER]: structuredClone(defaultWafer)
    })
  )
}

export function waferRecipe(core: Core) {
  const value = core.getElementComputedData(waferId, [PropertyFields.WAFER])?.[
    PropertyFields.WAFER
  ]

  if (!validRecipe(value)) {
    throw new Error('Wafer recipe is unavailable')
  }

  return value
}

export function editWafer(core: Core, input: WaferRecipe) {
  if (!validRecipe(input) || !core.getElementData(waferId)) {
    throw new Error('Invalid wafer recipe')
  }

  return runTransaction(() =>
    core.updateElementProperties([
      { elementId: waferId, values: { [PropertyFields.WAFER]: input } }
    ])
  )
}

export function retainWafer(core: Core, run: WaferRun) {
  if (
    !validWaferRun(run) ||
    core.getElementData(run.id) ||
    !core.getElementData(waferId)
  ) {
    throw new Error('Invalid or duplicate wafer result')
  }

  return runTransaction(() =>
    core.createElementInParent(
      {
        id: run.id,
        type: ComponentTypes.WAFER_RESULT,
        name: 'Wafer etch run',
        x: 0,
        y: 0,
        [PropertyFields.WAFER_RESULT]: run
      },
      waferId
    )
  )
}

export function waferRunReader(core: Core) {
  let cache = new Map<string, WaferRun>()

  return () => {
    const next = new Map<string, WaferRun>()

    for (const id of core.getElementChildren(
      waferId,
      0,
      Number.MAX_SAFE_INTEGER
    ).elementIds) {
      let run = cache.get(id)

      if (!run) {
        const value = core.getElementComputedData(id, [
          PropertyFields.WAFER_RESULT
        ])?.[PropertyFields.WAFER_RESULT]

        if (!validWaferRun(value) || value.id !== id) {
          throw new Error('Unreadable wafer evidence')
        }

        value.sites.forEach(Object.freeze)
        Object.freeze(value.sites)
        value.source.mask.forEach(Object.freeze)
        Object.freeze(value.source.mask)
        if (value.source.measurementMap) {
          Object.freeze(value.source.measurementMap)
        }

        Object.freeze(value.source)
        run = Object.freeze(value)
      }

      next.set(id, run)
    }

    cache = next

    return [...next.values()]
  }
}
