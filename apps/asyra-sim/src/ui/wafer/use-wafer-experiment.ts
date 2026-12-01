import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  resolveMeasurementMap,
  type MeasurementMap
} from '../../analysis/wafer/measurement-map'
import type { SimRuntime } from '../../init/bootstrap'
import {
  defaultWafer,
  fitWaferRates,
  validRecipe,
  type BlanketCoupon,
  type WaferRecipe,
  type MaskOpening
} from '../../analysis/wafer/process'

export const recipeFields = [
  ['diameterMm', 'Wafer diameter (mm)'],
  ['pitchMm', 'Die pitch (mm)'],
  ['oxideNm', 'Oxide film (nm)'],
  ['centerRate', 'Center rate (nm/min)'],
  ['edgeRate', 'Edge rate (nm/min)'],
  ['seconds', 'Etch time (s)']
] as const

type RecipeField = (typeof recipeFields)[number][0] | 'mask' | 'rateSource'

export const maskText = (mask: MaskOpening[]) =>
  mask.map(({ x, y, w, h }) => [x, y, w, h].join(',')).join('\n')

function parseMask(text: string) {
  if (text.length > 4096) {
    return []
  }

  return text
    .trim()
    .split('\n')
    .map((line) => {
      const columns = line.split(',')
      const [x, y, w, h] = columns.map((cell) =>
        cell.trim() ? Number(cell) : NaN
      )

      return { x, y, w, h: columns.length === 4 ? h : NaN }
    })
}

export function useWaferExperiment(runtime: SimRuntime, revision: number) {
  const { recipe, runs, history } = useMemo(
    () => ({
      recipe: runtime.getWaferRecipe(),
      runs: runtime.getWaferRuns(),
      history: runtime.getHistoryDepth()
    }),
    [runtime, revision]
  )
  const [baseline] = useState(() => runtime.getHistoryDepth())
  const [draft, setDraft] = useState<Partial<Record<RecipeField, string>>>({})
  const [selected, select] = useState('')
  const [preview, setPreview] = useState(false)
  const [autoplayRun, requestPlayback] = useState('')
  const acknowledgePlayback = useCallback(() => requestPlayback(''), [])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const executing = useRef(false)
  const pending = useRef<Promise<unknown> | null>(null),
    active = useRef(true)

  useEffect(() => {
    active.current = true

    return () => {
      active.current = false
    }
  }, [])
  if (!recipe) {
    return null
  }

  const proposed: WaferRecipe = { ...recipe }

  for (const [key] of recipeFields) {
    const text = draft[key]

    if (text !== undefined) {
      proposed[key] = text.trim() ? Number(text) : NaN
    }
  }

  if (draft.mask !== undefined) {
    proposed.mask = parseMask(draft.mask)
    if (maskText(proposed.mask) !== maskText(recipe.mask)) {
      delete proposed.opticalTransfer
    }
  }

  if (
    proposed.centerRate !== recipe.centerRate ||
    proposed.edgeRate !== recipe.edgeRate ||
    proposed.diameterMm !== recipe.diameterMm
  ) {
    delete proposed.measurementMap
    proposed.rateSource = defaultWafer.rateSource
  }

  if (draft.rateSource !== undefined) {
    if (draft.rateSource !== recipe.rateSource) {
      delete proposed.measurementMap
    }

    proposed.rateSource = draft.rateSource
  }

  const valid = validRecipe(proposed)
  const run = runs.find((r) => r.id === selected) ?? runs.at(-1)

  const report = (reason: unknown) => {
    if (active.current) {
      setError(reason instanceof Error ? reason.message : String(reason))
    }
  }

  async function commit() {
    if (!valid) {
      throw new Error('Correct the recipe or mask before running the etch.')
    }

    if (pending.current) {
      await pending.current
    }

    if (
      Object.keys(draft).length &&
      JSON.stringify(runtime.getWaferRecipe()) !== JSON.stringify(proposed)
    ) {
      const update = runtime.features.edit.editWafer(proposed)

      pending.current = update
      try {
        await update
      } finally {
        if (pending.current === update) {
          pending.current = null
        }
      }
    }

    if (active.current) {
      setDraft((current) => {
        if (current === draft) {
          return {}
        }

        return Object.fromEntries(
          Object.entries(current).filter(
            ([key, value]) => draft[key as RecipeField] !== value
          )
        )
      })
    }
  }

  async function execute() {
    if (executing.current || !valid) {
      return
    }

    executing.current = true
    setBusy(true)
    setError('')
    try {
      await commit()
      const result = await runtime.features.analysis.runWafer()

      if (active.current) {
        requestPlayback(result.id)
        await runtime.features.edit.retainWafer(result)
        setPreview(false)
        select(result.id)
      }
    } catch (reason) {
      if (active.current) {
        requestPlayback('')
      }

      report(reason)
    } finally {
      executing.current = false
      if (active.current) {
        setBusy(false)
      }
    }
  }

  async function applyRates(calibrated: WaferRecipe) {
    if (pending.current) {
      await pending.current
    }

    await runtime.features.edit.editWafer(calibrated)
    if (active.current) {
      setDraft({})
      setPreview(true)
    }
  }

  async function calibrate(reference: string, coupons: BlanketCoupon[]) {
    const calibrated = {
      ...proposed,
      ...fitWaferRates(proposed, reference, coupons)
    }

    delete calibrated.measurementMap
    await applyRates(calibrated)
  }

  async function applyMap(reference: string, input: MeasurementMap) {
    const { field } = resolveMeasurementMap(input, proposed.diameterMm)

    await applyRates({
      ...proposed,
      centerRate: field.centerRate,
      edgeRate: field.edgeRate,
      rateSource: reference.trim(),
      measurementMap: input
    })
  }

  return {
    recipe,
    calibrate,
    applyMap,
    valid,
    busy,
    error,
    run,
    runs,
    draft,
    preview,
    setPreview,

    select: (id: string) => {
      setPreview(false)
      select(id)
    },

    execute,
    autoplayRun,
    acknowledgePlayback,
    canUndo: history > baseline,

    edit: (key: RecipeField, value: string) => {
      setPreview(true)
      setDraft((prior) => ({ ...prior, [key]: value }))
    },

    commit: () => {
      if (valid) {
        void commit().catch(report)
      }
    },

    cancel: () => runtime.features.analysis.cancel(),

    history: (action: 'undo' | 'redo') => {
      setDraft({})
      void runtime.features.history[action]().catch(report)
    }
  }
}
