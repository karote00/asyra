import { runTransaction, type Core } from '@asyra/core'
import { sectionId, ComponentTypes, PropertyFields } from '../constants'
import {
  etchingDefaults,
  validEtchingInput,
  type EtchingInput
} from '../analysis/etching/model'
import { validEtchingRun, type EtchingRun } from '../analysis/etching/result'

export function createEtchingSection(core: Core) {
  return runTransaction(() =>
    core.createElement({
      id: sectionId,
      type: ComponentTypes.ETCHING,
      name: 'Synthetic cubic section',
      x: 0,
      y: 0,
      [PropertyFields.ETCHING]: { ...etchingDefaults }
    })
  )
}

export function sectionInput(core: Core): EtchingInput {
  const value = core.getElementComputedData(sectionId, [
    PropertyFields.ETCHING
  ])?.[PropertyFields.ETCHING]

  if (!validEtchingInput(value)) {
    throw new Error('Etching section is unavailable')
  }

  return structuredClone(value)
}

export function editSection(core: Core, patch: Partial<EtchingInput>) {
  const input = { ...sectionInput(core), ...patch }

  if (!validEtchingInput(input)) {
    throw new Error('Invalid etching settings')
  }

  return runTransaction(() =>
    core.updateElementProperties([
      { elementId: sectionId, values: { [PropertyFields.ETCHING]: input } }
    ])
  )
}

export function retainSectionRun(core: Core, run: EtchingRun) {
  if (
    !validEtchingRun(run) ||
    core.getElementData(run.id) ||
    !core.getElementData(sectionId)
  ) {
    throw new Error('Invalid or duplicate etching evidence')
  }

  return runTransaction(() =>
    core.createElementInParent(
      {
        id: run.id,
        type: ComponentTypes.ETCHING_RESULT,
        name: 'Etching run',
        x: 0,
        y: 0,
        [PropertyFields.ETCHING_RESULT]: run
      },
      sectionId
    )
  )
}

/** A run ID identifies immutable evidence for the lifetime of this document. */
export function createSectionRunReader(core: Core) {
  let retained = new Map<string, EtchingRun>()

  return () => {
    const ids = core.getElementChildren(
      sectionId,
      0,
      Number.MAX_SAFE_INTEGER
    ).elementIds
    const next = new Map<string, EtchingRun>()

    for (const id of ids) {
      let run = retained.get(id)

      if (!run) {
        const data = core.getElementComputedData(id, [
          PropertyFields.ETCHING_RESULT
        ])?.[PropertyFields.ETCHING_RESULT]

        if (!validEtchingRun(data) || data.id !== id) {
          throw new Error('Unreadable etching evidence')
        }

        // Core returns detached data. Freeze the projection before sharing it.
        for (const slice of data.slices) {
          Object.freeze(slice.contour)
          Object.freeze(slice)
        }

        Object.freeze(data.slices)
        Object.freeze(data.source)
        run = Object.freeze(data)
      }

      next.set(id, run)
    }

    retained = next

    return [...next.values()]
  }
}
