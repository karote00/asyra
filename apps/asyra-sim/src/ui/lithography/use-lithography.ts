import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore
} from 'react'
import type { SimRuntime } from '../../init/bootstrap'
import type { ProjectSession } from '../../storage/project-session'
import { transferOpening } from '../../analysis/lithography/transfer'
import type { OpticalRecipe } from '../../analysis/lithography/model'

import { useProjectId } from '../runtime/use-project-runtime'

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))

export function useLithography(runtime: SimRuntime, session: ProjectSession) {
  const currentProjectId = useProjectId(session)
  const { recipe, runs, linkedRun } = useSyncExternalStore(
    runtime.opticalView.subscribe,
    runtime.opticalView.getSnapshot
  )
  const history = useSyncExternalStore(
    (listen) => runtime.views.subscribe((s) => s.historyDepth, listen),
    runtime.getHistoryDepth
  )
  const [selected, select] = useState<string | null>(() =>
      new URLSearchParams(location.search).get('exposureId')
    ),
    [autoplay, setAutoplay] = useState(''),
    [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(false),
    [error, setError] = useState('')
  const form = useRef<HTMLFormElement>(null)
  const pending = useRef<Promise<unknown> | null>(null),
    alive = useRef(true),
    running = useRef(false)
  const [historyBase] = useState(() => runtime.getHistoryDepth())

  useEffect(() => {
    alive.current = true

    return () => {
      alive.current = false
    }
  }, [])
  const run =
    selected === ''
      ? undefined
      : (runs.find((r) => r.id === selected) ?? runs.at(-1))
  const reviewing = !!run && autoplay !== run.id
  const viewer = useRef<HTMLDivElement>(null)
  const transfer = useMemo(() => {
    if (!run) {
      return null
    }

    try {
      return { source: transferOpening(run), error: '' }
    } catch (e) {
      return { source: null, error: errorText(e) }
    }
  }, [run])

  async function perform(fn: () => Promise<unknown>) {
    setError('')
    try {
      await fn()
    } catch (e) {
      if (alive.current) {
        setError(errorText(e))
      }
    }
  }

  function edit(next: OpticalRecipe) {
    setConfirm(false)
    select('')
    setAutoplay('')
    const task = runtime.features.edit.editOptical(next)

    pending.current = task
    void perform(() => task).finally(() => {
      if (pending.current === task) {
        pending.current = null
      }
    })
  }

  async function execute() {
    if (running.current || !form.current?.reportValidity()) {
      return
    }

    if (reviewing) {
      return
    }

    const top = viewer.current?.getBoundingClientRect().top

    if (top !== undefined && (top < 0 || top > window.innerHeight / 2)) {
      viewer.current?.scrollIntoView({ block: 'start' })
    }

    running.current = true
    // A retained result is published before the running animation is selected.
    // Hold the current view until the new run and its playback mode are ready.
    select(run?.id ?? '')
    setBusy(true)
    setConfirm(false)
    await perform(async () => {
      if (pending.current) {
        await pending.current
      }

      const output = await runtime.features.analysis.runOptical()

      if (!alive.current) {
        return
      }

      await runtime.features.edit.retainOptical(output)
      if (!alive.current) {
        return
      }

      select(output.id)
      setAutoplay(output.id)
      await session.flush()
    })
    running.current = false
    if (alive.current) {
      setBusy(false)
    }
  }

  async function openWafer() {
    await session.flush()
    const id = session.getState().project?.id

    if (!id || session.getState().dirty) {
      throw Error('Save the linked project before opening the etch.')
    }

    location.assign(
      '?' + new URLSearchParams({ example: 'wafer', projectId: id })
    )
  }

  function selectRun(id: string) {
    setAutoplay('')
    select(id)
    setConfirm(false)
    setError('')
  }

  return {
    recipe,
    viewer,
    reviewing,
    linkedRun,
    currentProjectId,
    runs,
    run,
    transfer,
    form,
    busy,
    confirm,
    setConfirm,
    error,
    autoplay,
    edit,
    execute,
    selectRun,
    placement: runtime.features.placement,

    onPlacementError: (e: unknown) => setError(errorText(e)),

    linkedHere: !!run && linkedRun === run.id,

    openWafer: () => perform(openWafer),

    createMask: () =>
      perform(async () => {
        if (!run) {
          return
        }

        await runtime.features.edit.transferOptical(run.id)
        setConfirm(false)
        await session.flush()
      }),

    cancel: () => runtime.features.analysis.cancel(),

    canUndo: history > historyBase,

    undo: () =>
      perform(async () => {
        setConfirm(false)
        setAutoplay('')
        await runtime.features.history.undo()
      }),

    saveFailed: session.getState().status === 'error',

    retry: () => perform(() => session.flush())
  }
}
