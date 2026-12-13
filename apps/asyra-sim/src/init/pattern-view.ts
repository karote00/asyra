import type { Core } from '@asyra/core'
import { patternId } from '../constants'
import { readPattern, readPatternRuns } from '../common-apis/pattern'
import type { PatternStudy } from '../analysis/pattern/study'
import type { StudyRun } from '../analysis/pattern/search'

const revision = 'pattern.study-revision'
const selection = 'pattern.aperture-index'

export function installPatternView(core: Core) {
  let current: { recipe: PatternStudy | null; runs: readonly StudyRun[] } = {
      recipe: null,
      runs: []
    },
    version = 0

  core.registerUIProperty(revision, { defaultValue: 0 })
  core.registerUIProperty(selection, { defaultValue: 0 })

  function refresh(input: boolean, results: boolean) {
    if (!input && !results) {
      return
    }

    const present = !!core.getElementData(patternId)

    if (!present && !current.recipe) {
      return
    }

    let { recipe, runs } = current

    if (!present) {
      recipe = null
      runs = []
    } else {
      if (input) {
        recipe = readPattern(core)
      }

      if (results) {
        runs = readPatternRuns(core, current.runs)
      }
    }

    if (
      recipe &&
      (core.getUIProperty<number>(selection) ?? 0) >=
        Math.max(recipe.apertures.length, recipe.stack?.first.length ?? 0)
    ) {
      core.setUIProperty(selection, 0)
    }

    current = { recipe, runs }
    core.setUIProperty(revision, ++version)
  }

  refresh(true, true)

  return {
    ray: (x: number, y: number) => core.getSpatialRayAtClientPoint({ x, y }),

    refresh,

    getSnapshot: () => current,

    subscribe: (listener: () => void) =>
      core.onUIPropertyChange(revision, listener),

    select: (index: number) => core.setUIProperty(selection, index),

    selected: () => core.getUIProperty<number>(selection) ?? 0,

    subscribeSelection: (listener: () => void) =>
      core.onUIPropertyChange(selection, listener)
  }
}
