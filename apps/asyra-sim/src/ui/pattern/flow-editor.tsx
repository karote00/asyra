import { CheckSummary, MethodConditions } from './method-evidence'
import { useMemo, useState } from 'react'
import { baseProgram, catalog } from '../../analysis/program/catalog'
import { compile, timed } from '../../analysis/program/sequence'
import type { ProcessMethod, ProcessProgram } from '../../extensions/process'
import { formatMeasurement as fmt } from '../../presentation/format-measurement'
import { formatSeconds } from '../../presentation/format-seconds'
import type { Studio, useStudy } from './use-study'
import { Field } from './controls'

const methods = Object.keys(baseProgram.methods) as ProcessMethod[]
const labels: Record<ProcessMethod, string> = {
  equipment: 'Equipment',
  material: 'Oxide material',
  solver: 'Etch solver',
  measurement: 'File adapter',
  calibration: 'Calibration',
  validation: 'Validation'
}
const operations = catalog.list('operation')

function Models({
  program,
  change
}: {
  program: ProcessProgram
  change: (value: ProcessProgram) => void
}) {
  return (
    <details>
      <summary>Equipment and methods</summary>
      <p>
        Local methods run on this device. The example alternatives use synthetic
        assumptions.
      </p>
      {methods.map((kind) => {
        const key = program.methods[kind]
        const method = catalog.get(kind, key)

        return (
          <div key={kind}>
            <label>
              {labels[kind]}
              <select
                value={key}
                onChange={(e) =>
                  change({
                    ...program,
                    methods: { ...program.methods, [kind]: e.target.value }
                  })
                }
              >
                {catalog.list(kind).map((m) => (
                  <option key={m.key} value={m.key}>
                    {m.title}
                  </option>
                ))}
              </select>
            </label>
            <p>
              {method.conditions} <span className="break-all">({key})</span>
            </p>
          </div>
        )
      })}
    </details>
  )
}

export function FlowEditor({ studio: t }: { studio: Studio }) {
  const source = t.study.program ?? baseProgram
  const [buffer, write] = useState<{
    source: ProcessProgram
    draft: ProcessProgram
  } | null>(null)
  const draft = buffer?.source === source ? buffer.draft : source

  const change = (value: ProcessProgram) => write({ source, draft: value })

  const [cursor, select] = useState(0)
  const [addition, add] = useState('measure@1')
  const { steps } = draft
  const index = Math.min(cursor, steps.length - 1)
  const current = steps[index]
  const active = catalog.get('operation', current.operation)

  const insert = () => {
    const next = [...steps]

    next.splice(index + 1, 0, { operation: addition, percent: 100 })
    change({ ...draft, steps: next })
    select(index + 1)
  }

  const move = (to: number) => {
    const next = [...steps]

    next.splice(index, 1)
    next.splice(to, 0, current)
    change({ ...draft, steps: next })
    select(to)
  }

  const preview = useMemo(() => {
    try {
      return { timeline: compile(draft, t.study) }
    } catch (e) {
      return {
        issue: e instanceof Error ? e.message : 'Check the process order.'
      }
    }
  }, [draft, t.study])
  const dirty = JSON.stringify(source) !== JSON.stringify(draft)
  const totals = preview.timeline?.clock

  const apply = async () => {
    try {
      await t.commitChange({ program: draft })
      write(null)
    } catch (e) {
      t.warn(e instanceof Error ? e.message : 'Could not apply this flow.')
    }
  }

  return (
    <fieldset
      disabled={t.busy}
      className="ps-fields m-0 p-0 border-0 grid gap-3 min-w-0"
    >
      <h2>Process flow</h2>
      <p>
        Start with a {t.study.substrate.diameterMm} mm wafer and{' '}
        {fmt(t.study.substrate.oxideNm)} nm of oxide.{' '}
        {catalog.get('operation', steps[0].operation).phase === 'Coat'
          ? 'Coat before exposing.'
          : 'Resist is already applied.'}
      </p>
      <ol className="grid gap-1 list-none m-0 p-0" aria-label="Process steps">
        {steps.map((s, i) => {
          const op = catalog.get('operation', s.operation)

          return (
            <li key={i}>
              <button
                className="w-full flex items-center gap-3 text-left"
                aria-label={'Edit step ' + (i + 1) + ' - ' + op.title}
                aria-pressed={i === index}
                onClick={() => select(i)}
              >
                <span className="opacity-70">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <span className="flex-1 text-left truncate">{op.title}</span>
                {timed(op.phase) && <span>{s.percent}%</span>}
              </button>
            </li>
          )
        })}
      </ol>
      <h3 className="text-[13px] font-semibold">Editing step {index + 1}</h3>
      <div className="grid grid-cols-3 gap-1">
        <button disabled={!index} onClick={() => move(index - 1)}>
          ↑ Up
        </button>
        <button
          disabled={index === steps.length - 1}
          onClick={() => move(index + 1)}
        >
          ↓ Down
        </button>
        <button
          disabled={steps.length === 1}
          onClick={() =>
            change({ ...draft, steps: steps.filter((_, i) => i !== index) })
          }
        >
          Remove
        </button>
      </div>
      {timed(active.phase) && (
        <div>
          <Field
            key={index + '-' + current.operation}
            label={active.title + ' - recipe time (%)'}
            digits={0}
            step="1"
            value={current.percent}
            onValue={(percent) =>
              change({
                ...draft,
                steps: steps.map((s, i) =>
                  i === index ? { ...s, percent } : s
                )
              })
            }
          />
          <p>
            Each pass uses 1–100% of its time in Recipe. Passes add up.{' '}
            {active.factor !== 1 && active.conditions}
          </p>
        </div>
      )}
      <div className="flex gap-2 items-end">
        <label className="min-w-0 flex-1">
          Insert after step {index + 1}
          <select value={addition} onChange={(e) => add(e.target.value)}>
            {operations.map((op) => (
              <option key={op.key} value={op.key}>
                {op.title}
              </option>
            ))}
          </select>
        </label>
        <button onClick={insert} disabled={steps.length >= 16}>
          + Add
        </button>
      </div>
      <Models program={draft} change={change} />
      {totals && (
        <p>
          Active time for the first recipe -{' '}
          {formatSeconds(
            totals.exposure * t.study.exposureSeconds[0] +
              totals.development * t.study.developmentSeconds[0] +
              totals.etch * t.study.etchSeconds[0]
          )}{' '}
          s
        </p>
      )}
      {preview.issue && <p role="alert">{preview.issue}</p>}
      {dirty && (
        <p role="status">Apply before leaving Flow to keep your edits.</p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button disabled={!dirty} onClick={() => write(null)}>
          Discard
        </button>
        <button
          className="ps-primary bg-sim-accent text-white"
          disabled={!dirty || !!preview.issue}
          onClick={() => void apply()}
        >
          Apply flow
        </button>
      </div>
      <button
        onClick={() => {
          change({
            ...baseProgram,
            objective: draft.objective,
            timeCostNmPerMinute: draft.timeCostNmPerMinute
          })
          select(0)
        }}
      >
        Restore standard flow
      </button>
    </fieldset>
  )
}

export function Unavailable({
  session: t
}: {
  session: ReturnType<typeof useStudy>
}) {
  return (
    <section className="relative col-span-2 row-span-3 p-6 overflow-auto bg-sim-surface">
      <h2>Recipe unavailable</h2>
      <p role="alert">{t.issue}</p>
      {t.active ? (
        <button
          onClick={() => {
            t.choose({ id: '', index: 0 })
            t.setPanel('Recipe')
          }}
        >
          Back to recipe
        </button>
      ) : (
        <button
          onClick={() => t.edit({ program: structuredClone(baseProgram) })}
        >
          Replace with standard flow
        </button>
      )}
      <h3>Recorded measurements</h3>
      {t.runs.map((run) => (
        <details key={run.id}>
          <summary>
            {run.id} - {run.trials.length} candidates
          </summary>
          <p>{run.source.substrate.rateSource}</p>
          {run.evidence && (
            <>
              <MethodConditions evidence={run.evidence} />
              <CheckSummary checks={run.evidence.checks} />
            </>
          )}
          <p>
            {Object.values((run.source.program ?? baseProgram).methods).join(
              ', '
            )}
          </p>
          <table>
            <thead>
              <tr>
                <th>Candidate</th>
                <th>Oxide left (nm)</th>
                <th>Lateral (nm)</th>
                <th>Width (µm)</th>
              </tr>
            </thead>
            <tbody>
              {run.trials.map((r, i) => (
                <tr key={i}>
                  <td>{i + 1}</td>
                  <td>{fmt(r.remainingNm)}</td>
                  <td>{fmt(r.lateralNm)}</td>
                  <td>
                    {r.maxWidthUm === null || r.minWidthUm === null
                      ? 'Off field'
                      : fmt(r.minWidthUm, 3) + ' – ' + fmt(r.maxWidthUm, 3)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      ))}
    </section>
  )
}
