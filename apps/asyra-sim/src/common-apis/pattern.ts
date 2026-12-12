import { baseProgram } from '../analysis/program/catalog'
import { compile } from '../analysis/program/sequence'
import { resolveMethods } from '../analysis/program/model'
import { runTransaction, type Core } from '@asyra/core'
import { ComponentTypes, PropertyFields, patternId } from '../constants'
import {
  defaultStudy,
  validStudy,
  type PatternStudy
} from '../analysis/pattern/study'
import { validStudyRun, type StudyRun } from '../analysis/pattern/search'

export function createPattern(core: Core) {
  return runTransaction(() =>
    core.createElement({
      id: patternId,
      name: 'Patterned wafer',
      type: ComponentTypes.PATTERN,
      x: 0,
      y: 0,
      [PropertyFields.PATTERN]: structuredClone(defaultStudy)
    })
  )
}

export function readPattern(core: Core) {
  const value = core.getElementComputedData(patternId, [
    PropertyFields.PATTERN
  ])?.[PropertyFields.PATTERN]

  if (!validStudy(value)) {
    throw Error('Invalid mask or process settings')
  }

  return value
}

export function editPattern(core: Core, source: PatternStudy) {
  if (!validStudy(source) || !core.getElementData(patternId)) {
    throw Error('Check the mask, resolution and process limits')
  }

  const program = source.program ?? baseProgram

  compile(program, source)
  resolveMethods(program)
  if (JSON.stringify(readPattern(core)) === JSON.stringify(source)) {
    return
  }

  return runTransaction(() =>
    core.updateElementProperties([
      { elementId: patternId, values: { [PropertyFields.PATTERN]: source } }
    ])
  )
}

export function retainPattern(core: Core, run: StudyRun) {
  if (
    !validStudyRun(run) ||
    core.getElementData(run.id) ||
    JSON.stringify(run.source) !== JSON.stringify(readPattern(core))
  ) {
    throw Error('Study no longer matches the active recipe')
  }

  return runTransaction(() =>
    core.createElementInParent(
      {
        id: run.id,
        type: ComponentTypes.PATTERN_RESULT,
        name: 'Process search',
        x: 0,
        y: 0,
        [PropertyFields.PATTERN_RESULT]: run
      },
      patternId
    )
  )
}

export function readPatternRuns(core: Core, previous: readonly StudyRun[]) {
  const prior = new Map(previous.map((run) => [run.id, run]))

  return core
    .getElementChildren(patternId, 0, Number.MAX_SAFE_INTEGER)
    .elementIds.map((id) => {
      const cached = prior.get(id)

      if (cached) {
        return cached
      }

      const run = core.getElementComputedData(id, [
        PropertyFields.PATTERN_RESULT
      ])?.[PropertyFields.PATTERN_RESULT]

      if (!validStudyRun(run) || run.id !== id) {
        throw Error('Unreadable process study')
      }

      return run
    })
}
