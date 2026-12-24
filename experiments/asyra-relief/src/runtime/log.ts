import core from '@asyra/core'
import { getPropertyComponentAccessor } from '@asyra/props-manager'
import {
  redoWithRenderPolicy,
  undoWithRenderPolicy
} from '@asyra/reactive-events'
import type { Exercise, Point, Report } from '../domain/exercises'
import {
  emptyLog,
  latestTime,
  ReportProjection,
  validateEntry,
  validateReport,
  type Logbook,
  type DraftReport
} from '../domain/logbook'
import { tabStorage } from './tab-storage'

export type { Responses } from '../domain/logbook'
const entryType = 'exercise-response'
export const logKeys = {
  entries: 'log.responses',
  all: 'log.reports',
  visible: 'log.visible',
  notice: 'log.notice',
  undo: 'log.undo',
  redo: 'log.redo'
} as const

export function registerLog(exercise: Exercise, refresh: () => void) {
  const storage = tabStorage(exercise)
  const { initial, notice } = storage.read()
  let id = ''
  let redoDepth = 0
  let projection = new ReportProjection(exercise, initial)
  let visible: Report[] | undefined

  core.defineUIProperty(logKeys.entries, { defaultValue: initial.entries })
  core.defineUIProperty(logKeys.notice, { defaultValue: notice })
  core.defineUIProperty(logKeys.all, { defaultValue: projection.all })
  core.defineUIProperty(logKeys.visible, { defaultValue: [] })
  core.defineUIProperty(logKeys.undo, { defaultValue: false })
  core.defineUIProperty(logKeys.redo, { defaultValue: false })
  core.definePropertyComponent({
    type: entryType,
    defaults: { responses: emptyLog() }
  })
  core.defineComponent({
    type: entryType,
    idPrefix: 'response',
    namePrefix: 'Response',
    properties: [
      { name: 'responses', type: entryType, defaultValue: emptyLog() }
    ],

    renderStrategy: () => undefined
  })

  const read = () => {
    const key = core.getElementData(id)?.props?.responses
    const property = key && getPropertyComponentAccessor().getPropertyById(key)

    if (!property) {
      throw new Error('Response log unavailable')
    }

    return (property.save() as unknown as { responses: Logbook }).responses
  }

  function publish() {
    const book = read()

    projection = new ReportProjection(exercise, book)
    core.setUIProperty(logKeys.all, projection.all)
    core.setUIProperty(logKeys.entries, book.entries)
    core.setUIProperty(logKeys.undo, core.getUndoHistoryDepth() > 0)
    core.setUIProperty(logKeys.redo, redoDepth > 0)
    core.setUIProperty(logKeys.notice, storage.save(book))
    refresh()
  }

  function commit(book: Logbook) {
    core.runTransaction(() =>
      core.updateElementProperties([
        { elementId: id, values: { responses: book } }
      ])
    )
    redoDepth = 0
    publish()
  }

  const afterGesture = (change: () => Promise<void>) =>
    core
      .getSessionManager()
      .runAfterCancellingActiveSessions(
        () => core.getSystemContextSnapshot(),
        change,
        'exercise.review'
      )

  const feature = core.defineFeature('exercise.review', undefined, {
    priority: 50,
    exclusive: true,
    api: {
      add(draft: DraftReport, where: Point, time: number) {
        const detached = { ...draft, ...where, time }

        return afterGesture(async () => {
          const book = read()
          const report = validateReport({
            ...detached,
            id: 'local-' + (book.added.length + 1)
          })

          commit({ ...book, added: [...book.added, report] })
        })
      },

      respond(report: Report, note: string, reviewed: boolean, time: number) {
        return afterGesture(async () => {
          const target = projection.all.find((site) => site.id === report.id)

          if (!target) {
            throw new Error('Unknown report')
          }

          const response = validateEntry({ note, reviewed, time }, target)
          const book = read()
          const previous = book.entries[target.id]

          if (
            previous?.note === response.note &&
            previous.reviewed === reviewed
          ) {
            return
          }

          commit({
            ...book,
            entries: { ...book.entries, [target.id]: response }
          })
        })
      },

      replay(redo: boolean) {
        return afterGesture(async () => {
          if (redo && redoDepth > 0) {
            await redoWithRenderPolicy({ mode: 'atomic' })
            redoDepth--
          } else if (!redo && core.getUndoHistoryDepth() > 0) {
            await undoWithRenderPolicy({ mode: 'atomic' })
            redoDepth++
          }

          publish()
        })
      }
    }
  })

  return {
    api: feature.api,
    startTime: latestTime(initial),

    sample(time: number) {
      const reports = projection.at(time)

      if (visible !== reports) {
        visible = reports
        core.setUIProperty(logKeys.visible, reports)
      }

      return projection.all
    },

    visible: () => visible ?? [],

    find(key: string) {
      return projection.all.find((r) => r.id === key)
    },

    initialize() {
      core.sceneTreeInit()
      core.runTransaction(() => {
        id = core.createElement(
          { type: entryType, x: 0, y: 0, responses: initial, visible: false },
          undefined,
          undefined,
          { undoable: false }
        )
      })
    }
  }
}
