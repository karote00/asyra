import { useEffect, useMemo, useRef, useState } from 'react'
import type { SimRuntime } from '../../init/bootstrap'
import {
  type EtchingSlice,
  type EtchingInput,
  validEtchingInput
} from '../../analysis/etching/model'
import { EtchingInterruption } from '../../analysis/etching/runner'
export const fields = [
  ['width', 'Section width (µm)', 1e6],
  ['thickness', 'Thickness (µm)', 1e6],
  ['opening', 'Mask opening (µm)', 1e6],
  ['fast', 'Fast rate (µm/s)', 1e6],
  ['slow', 'Slow rate (µm/s)', 1e6],
  ['duration', 'Duration (s)', 1],
  ['resolution', 'Angular intervals', 1],
  ['slices', 'Output slices', 1]
] as const

type Field = (typeof fields)[number][0]

export function useEtchingExperiment(runtime: SimRuntime, revision: number) {
  const { input, runs } = useMemo(
    () => ({
      input: runtime.getEtchingInput(),
      runs: runtime.getEtchingRuns()
    }),
    [runtime, revision]
  )
  const [draft, setDraft] = useState<Partial<Record<Field, string>>>({})
  const [initialHistoryDepth] = useState(() => runtime.getHistoryDepth())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [partial, setPartial] = useState<{
    slices: readonly EtchingSlice[]
  } | null>(null)
  const [choice, setChoice] = useState('')
  const [compare, setCompare] = useState('')
  const pendingEdit = useRef<Promise<unknown> | null>(null)
  const active = useRef(true)

  useEffect(() => {
    active.current = true

    return () => {
      active.current = false
    }
  }, [])
  if (!input) {
    return null
  }

  const proposed: EtchingInput = { ...input }

  for (const [key, , factor] of fields) {
    const value = draft[key]

    if (value !== undefined) {
      proposed[key] = value.trim() ? Number(value) / factor : NaN
    }
  }

  const valid = validEtchingInput(proposed)
  const run = runs.find((r) => r.id === choice) ?? runs.at(-1)
  const comparison = runs.find((r) => r.id === compare && r !== run)

  async function apply() {
    if (pendingEdit.current) {
      await pendingEdit.current

      return
    }

    if (!valid || !input) {
      return
    }

    if (fields.some(([key]) => proposed[key] !== input[key])) {
      pendingEdit.current = runtime.features.edit.editEtching(proposed)
      try {
        await pendingEdit.current
      } finally {
        pendingEdit.current = null
      }
    }

    setDraft({})
  }

  function report(reason: unknown) {
    if (active.current) {
      setError(
        reason instanceof Error
          ? reason.message +
              (reason instanceof EtchingInterruption
                ? ' - ' + reason.partial.length + ' complete slices received.'
                : '')
          : String(reason)
      )
    }
  }

  async function start() {
    setBusy(true)
    setError('')
    setPartial(null)
    try {
      await apply()
      const result = await runtime.features.analysis.runEtching()

      if (!active.current) {
        return
      }

      await runtime.features.edit.retainEtching(result)
      setChoice(result.id)
    } catch (reason) {
      if (
        active.current &&
        reason instanceof EtchingInterruption &&
        reason.partial.length
      ) {
        setPartial({ slices: reason.partial })
      }

      report(reason)
    } finally {
      if (active.current) {
        setBusy(false)
      }
    }
  }

  function changeHistory(action: 'undo' | 'redo') {
    setDraft({})
    void runtime.features.history[action]().catch(report)
  }

  function restoreSelectedSettings() {
    if (!run) {
      return
    }

    setDraft({})
    void runtime.features.edit.editEtching(run.source).catch(report)
  }

  return {
    input,
    runs,
    draft,
    setDraft,
    busy,
    error,
    partial,
    setChoice,
    setCompare,
    run,
    comparison,
    valid,

    apply: () => void apply().catch(report),

    start,

    cancel: () => runtime.features.analysis.cancel(),

    canUndo: runtime.getHistoryDepth() > initialHistoryDepth,
    changeHistory,
    restoreSelectedSettings
  }
}
