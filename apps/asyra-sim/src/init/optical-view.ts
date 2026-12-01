import type { Core } from '@asyra/core'
import { opticalId, waferId } from '../constants'
import { opticalRecipe, opticalRunReader } from '../common-apis/lithography'
import { waferRecipe } from '../common-apis/wafer'
import type { OpticalRecipe } from '../analysis/lithography/model'
import type { OpticalRun } from '../analysis/lithography/process'

const property = 'lithography.inspection-revision'

interface OpticalView {
  recipe: OpticalRecipe | null
  runs: readonly OpticalRun[]
  linkedRun: string | null
}

/** Read-only projection, scoped to one Core lifetime. A UI notification carries
 * only its revision; immutable numerical arrays stay in the evidence reader. */
export function installOpticalView(core: Core) {
  const readRuns = opticalRunReader(core)
  let view: OpticalView = { recipe: null, runs: [], linkedRun: null },
    revision = 0

  core.registerUIProperty(property, { defaultValue: 0 })

  function refresh(recipe: boolean, runs: boolean, wafer: boolean) {
    if (!recipe && !runs && !wafer) {
      return
    }

    const present = !!core.getElementData(opticalId)

    if (!view.recipe && !present) {
      return
    }

    const next = { ...view }

    if (recipe) {
      next.recipe = present ? opticalRecipe(core) : null
    }

    if (runs) {
      next.runs = present ? readRuns() : []
    }

    if (wafer) {
      next.linkedRun = core.getElementData(waferId)
        ? (waferRecipe(core).opticalTransfer?.runId ?? null)
        : null
    }

    view = next
    core.setUIProperty(property, ++revision)
  }

  refresh(true, true, true)

  return {
    refresh,

    getSnapshot: () => view,

    subscribe: (listen: () => void) => core.onUIPropertyChange(property, listen)
  }
}
