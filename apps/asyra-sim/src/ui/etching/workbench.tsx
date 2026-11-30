import { useEffect, useMemo, useRef, useState } from 'react'
import type { SimRuntime } from '../../init/bootstrap'
import {
  type EtchingSlice,
  type EtchingInput,
  validEtchingInput
} from '../../analysis/etching/model'
import { EtchingInterruption } from '../../analysis/etching/runner'
import { ProjectControls } from '../projects/project-controls'
import { useProjectRuntime } from '../runtime/use-project-runtime'
import { SectionView } from './section-view'
import './workbench.css'

const fields = [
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

function Experiment({
  runtime,
  revision
}: {
  runtime: SimRuntime
  revision: number
}) {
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
    return <p>Opening project…</p>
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

  return (
    <main className="etch-layout">
      <section className="etch-panel">
        <h2>Experiment settings</h2>
        <p>Synthetic material - model verification</p>
        <p>Single opening in a fixed mask over a synthetic cubic material.</p>
        <div className="etch-fields">
          {fields.map(([key, label, factor]) => (
            <label key={key}>
              {label}
              <input
                type="number"
                step="any"
                disabled={busy}
                value={
                  draft[key] ?? Number((input[key] * factor).toPrecision(12))
                }
                onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
                onBlur={() => {
                  if (valid) {
                    void apply().catch(report)
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.currentTarget.blur()
                  }

                  if (e.key === 'Escape') {
                    setDraft({})
                  }
                }}
              />
            </label>
          ))}
        </div>
        {!valid && (
          <p role="alert">
            Check the section dimensions, rate order, duration and sampling
            limits. Choose 32, 64, 128 or 256 angular intervals and 2–32 slices.
          </p>
        )}
        <div className="etch-actions">
          <button
            className="etch-primary"
            disabled={!valid || busy}
            onClick={() => void start()}
          >
            Run etching
          </button>
          {busy && (
            <button onClick={() => runtime.features.analysis.cancel()}>
              Cancel run
            </button>
          )}
          <button
            disabled={busy || runtime.getHistoryDepth() <= initialHistoryDepth}
            onClick={() => {
              setDraft({})
              void runtime.features.history.undo().catch(report)
            }}
          >
            Undo
          </button>
          <button
            disabled={busy}
            onClick={() => {
              setDraft({})
              void runtime.features.history.redo().catch(report)
            }}
          >
            Redo
          </button>
        </div>
        {busy && <p role="status">Computing etching slices…</p>}
        {error && <p role="alert">{error}</p>}
        {partial && (
          <details>
            <summary>Partial measurements</summary>
            <ul>
              {partial.slices.map((s) => (
                <li key={s.time}>
                  {s.time} s - depth {Number((s.depth * 1e6).toPrecision(5))} µm
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>
      <div className="etch-results">
        {!!runs.length && (
          <div className="etch-panel etch-choices">
            <label>
              Selected run
              <select
                aria-label="Selected run"
                value={run?.id}
                onChange={(e) => setChoice(e.target.value)}
              >
                {runs.map((r, i) => (
                  <option key={r.id} value={r.id}>
                    Run {i + 1} - {r.source.duration} s
                  </option>
                ))}
              </select>
            </label>
            <label>
              Compare with
              <select
                aria-label="Compare with"
                value={comparison?.id ?? ''}
                onChange={(e) => setCompare(e.target.value)}
              >
                <option value="">None</option>
                {runs.map(
                  (r, i) =>
                    r.id !== run?.id && (
                      <option key={r.id} value={r.id}>
                        Run {i + 1} - {r.source.duration} s
                      </option>
                    )
                )}
              </select>
            </label>
            {run && (
              <button
                disabled={busy}
                onClick={() => {
                  setDraft({})
                  void runtime.features.edit
                    .editEtching(run.source)
                    .catch(report)
                }}
              >
                Use selected settings
              </button>
            )}
          </div>
        )}
        {run && fields.some(([key]) => run.source[key] !== input[key]) && (
          <p>Current settings differ from the selected run.</p>
        )}
        <SectionView
          key={run?.id ?? 'initial'}
          source={input}
          run={run}
          comparison={comparison}
        />
      </div>
    </main>
  )
}

const observeRuntime = () => undefined

export function EtchingWorkbench() {
  const [host, setHost] = useState<HTMLDivElement | null>(null)
  const { resources, lifecycle, revision } = useProjectRuntime(
    host,
    observeRuntime,
    'etching'
  )

  return (
    <div className="etch-page">
      <header className="etch-top">
        <h1>
          Asyra Sim <span> - </span> Etching
        </h1>
        <nav aria-label="Other examples">
          <a href="?example=robot">Robot arm example</a>
        </nav>
        {resources && (
          <ProjectControls
            session={resources.session}
            ready={lifecycle.status === 'ready'}
          />
        )}
      </header>
      <div ref={setHost} className="etch-runtime" aria-hidden="true" />
      {lifecycle.error && <p role="alert">{lifecycle.error}</p>}
      {lifecycle.status === 'ready' && lifecycle.runtime ? (
        <Experiment
          key={lifecycle.generation}
          runtime={lifecycle.runtime}
          revision={revision}
        />
      ) : (
        <p>Opening experiment…</p>
      )}
    </div>
  )
}
