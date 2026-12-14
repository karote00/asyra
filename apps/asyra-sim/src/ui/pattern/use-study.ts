import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore
} from 'react'
import { StudyRunner } from '../../analysis/pattern/runner'
import {
  inspectTrial,
  rank,
  type StudyRun
} from '../../analysis/pattern/search'
import {
  validStudy,
  trialCount,
  type PatternStudy
} from '../../analysis/pattern/study'
import { grid } from '../../analysis/pattern/mask'
import type { Inspection } from '../../analysis/pattern/sample'
import type { SimRuntime } from '../../init/bootstrap'
import { useHistoryShortcuts } from '../shared/history-shortcuts'

export type View = 'Process' | 'Mask' | 'Section' | 'Wafer'
export type Panel = 'Flow' | 'Recipe' | 'Search' | 'Results'
export type Studio = ReturnType<typeof useStudy> & { detail: Inspection }

function message(error: unknown) {
  return error instanceof Error ? error.message : 'The study could not run.'
}

function useInspection(source: PatternStudy, index: number) {
  const previous = useRef<Inspection | undefined>(undefined)
  const result = useMemo(() => {
    try {
      return {
        detail: inspectTrial(source, index, previous.current),
        issue: ''
      }
    } catch (error) {
      return { detail: undefined, issue: message(error) }
    }
  }, [source, index])

  useEffect(() => {
    previous.current = result.detail
  }, [result])

  return result
}

export function useStudy(
  runtime: SimRuntime,
  study: PatternStudy,
  runs: readonly StudyRun[]
) {
  const [view, setView] = useState<View>('Process')
  const [panel, setPanel] = useState<Panel>('Recipe')
  const [warning, warn] = useState('')
  const [choice, choose] = useState({ id: '', index: 0 })
  const [siteId, selectSite] = useState('')
  const [head, setHead] = useState(0)
  const [runner] = useState(() => new StudyRunner())
  const request = useRef<AbortController | null>(null)
  const [count, progress] = useState<number | null>(null)
  const busy = count !== null
  const active = runs.find((r) => r.id === choice.id)
  const current = active?.source ?? study
  const index =
    choice.index < trialCount(current) && (!choice.id || active)
      ? choice.index
      : 0
  const { detail: inspection, issue } = useInspection(current, index)
  const [firstMask, setFirstMask] = useState(true)
  const [selectedProbe, setProbe] = useState(0)
  const probe =
    selectedProbe <= (current.stack?.probes.length ?? 0) ? selectedProbe : 0
  const detail = useMemo(() => {
    const point = current.stack?.probes[probe - 1]

    return inspection && point
      ? { ...inspection, source: { ...inspection.source, probe: point } }
      : inspection
  }, [inspection, probe, current])
  const site = useMemo(() => {
    if (!detail) {
      return 0
    }

    const pos = detail.sites.findIndex((s) => [s.x, s.y].join() === siteId)

    return pos < 0
      ? Math.max(
          0,
          detail.sites.findIndex((s) => !s.x && !s.y)
        )
      : pos
  }, [detail, siteId])

  const select = (i: number) => {
    if (!detail) {
      return
    }

    const s = detail.sites[i]

    selectSite([s.x, s.y].join())
  }

  // Creating a new study has a Core transaction. Restored studies start
  // with an empty history. Each runtime generation mounts its own editor.
  const [initialDepth] = useState(() => runtime.getHistoryDepth())
  const canUndo = !busy && runtime.getHistoryDepth() > initialDepth
  const history = useCallback(
    (dir: 'undo' | 'redo') => {
      if (busy || (dir === 'undo' && !canUndo)) {
        return
      }

      warn('')
      choose({ id: '', index: 0 })
      void runtime.features.history[dir]().catch((error) =>
        warn(message(error))
      )
    },
    [busy, canUndo, runtime]
  )

  useHistoryShortcuts(!busy, history)
  useEffect(
    () => () => {
      request.current = null
      runner.dispose()
    },
    [runner]
  )
  const editingFirstMask = view === 'Mask' && firstMask && !!study.stack
  const commitChange = useCallback(
    async (change: Partial<PatternStudy>) => {
      if (request.current) {
        throw Error('Wait for the search to finish before editing.')
      }

      const source = runtime.patternView.getSnapshot().recipe

      if (!source) {
        throw Error('The selected study is no longer available.')
      }

      const { apertures, ...patch } = change
      const next =
        editingFirstMask && source.stack && apertures
          ? {
              ...source,
              ...patch,
              stack: { ...source.stack, first: apertures }
            }
          : { ...source, ...change }
      const min = grid(next.columns).pitch * 2

      if (next.toleranceUm < min || next.widthUm < min) {
        throw Error(
          'Width and tolerance must each be at least ' +
            min +
            ' µm at this resolution. Increase the grid density or choose a wider tolerance.'
        )
      }

      if (trialCount(next) > 1000) {
        throw Error(
          'Use fewer time or light settings. A search supports up to 1,000 combinations.'
        )
      }

      const layered = !!next.stack

      if (!validStudy(next)) {
        throw Error(
          layered
            ? 'Check both masks after alignment, distinct probes, layer bounds and up to seven unique times per axis. Include dose variation within 8 s.'
            : 'Change not applied. Check mask boundaries, unique times and equipment limits.'
        )
      }

      warn('')
      choose((prior) => {
        const variants = next.sources.length
        const previousPair = prior.id
          ? 0
          : Math.floor(
              (prior.index * source.sources.length) / trialCount(source)
            )
        const pair =
          variants > source.sources.length
            ? variants - 1
            : Math.min(previousPair, variants - 1)

        return { id: '', index: (pair * trialCount(next)) / variants }
      })
      await runtime.features.edit.editPattern(next)
    },
    [editingFirstMask, runtime]
  )

  const edit = useCallback(
    (change: Partial<PatternStudy>) => {
      void commitChange(change).catch((e) => warn(message(e)))
    },
    [commitChange]
  )

  const run = async (source = study) => {
    if (request.current) {
      return
    }

    const controller = new AbortController()

    request.current = controller
    warn('')
    progress(0)
    try {
      const result = await runner.run(source, controller.signal, (n) => {
        if (request.current === controller && (n % 10 === 0 || n === 1)) {
          progress(n)
        }
      })

      if (request.current !== controller) {
        return
      }

      await runtime.features.edit.retainPattern(result)
      if (request.current !== controller) {
        return
      }

      choose({ id: result.id, index: rank(result).best ?? 0 })
      setPanel('Results')
      setView('Process')
    } catch (e) {
      if (request.current === controller) {
        warn(message(e))
      }
    } finally {
      if (request.current === controller) {
        request.current = null
        progress(null)
      }
    }
  }

  function loadTemplate(next: PatternStudy) {
    if (request.current) {
      return
    }

    warn('')
    choose({ id: '', index: 0 })
    setPanel('Recipe')
    setView('Process')
    setProbe(0)
    setFirstMask(true)
    runtime.patternView.select(0)
    void runtime.features.edit.editPattern(next).catch((e) => warn(message(e)))
  }

  return {
    study:
      editingFirstMask && study.stack
        ? { ...study, apertures: study.stack.first }
        : study,
    loadTemplate,
    probe,
    setProbe,
    firstMask,
    setFirstMask,
    inspection,
    edit,
    commitChange,
    warn,
    warning,
    detail,
    issue,
    active,
    index,
    choose,
    site,
    select,
    view,
    setView,
    panel,
    setPanel,
    head,
    setHead,
    runs,
    run,
    busy,
    count,

    cancel: () => request.current?.abort(),

    history,
    canUndo,
    runtime
  }
}

export function usePattern(runtime: SimRuntime) {
  const { getSnapshot, subscribe } = runtime.patternView

  return useSyncExternalStore(subscribe, getSnapshot)
}
