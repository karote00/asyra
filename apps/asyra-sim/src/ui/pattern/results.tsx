import { CheckSummary, MethodConditions } from './method-evidence'
import { useMemo, useState } from 'react'
import { rank, verdict, type StudyRun } from '../../analysis/pattern/search'
import { baseProgram, objectives } from '../../analysis/program/catalog'
import { differences, sensitivity } from '../../analysis/pattern/sensitivity'
import { trialAt, trialCount } from '../../analysis/pattern/study'
import { formatMeasurement as fmt } from '../../presentation/format-measurement'
import { formatSeconds } from '../../presentation/format-seconds'
import type { Studio } from './use-study'

import { WindowReport } from './window-report'

function metrics(run: StudyRun, index: number) {
  const trial = run.trials[index],
    s = trialAt(run.source, index)
  const neighbors = sensitivity(run, index)
  const clock = run.evidence?.clock

  return [
    ['Exposure', formatSeconds(s.exposure * (clock?.exposure ?? 1)) + ' s'],
    [
      'Develop',
      formatSeconds(s.development * (clock?.development ?? 1)) + ' s'
    ],
    ['Etch', formatSeconds(s.etch * (clock?.etch ?? 1)) + ' s'],
    [
      'Active time',
      formatSeconds(
        trial.activeSeconds ?? s.exposure + s.development + s.etch
      ) + ' s'
    ],
    ['Phase', fmt(s.source.phase) + '°'],
    [
      'Min width',
      trial.minWidthUm === null ? 'Off field' : fmt(trial.minWidthUm, 3) + ' µm'
    ],
    [
      'Max width',
      trial.maxWidthUm === null ? 'Off field' : fmt(trial.maxWidthUm, 3) + ' µm'
    ],
    ['Oxide left', fmt(trial.remainingNm) + ' nm'],
    ['Lateral', fmt(trial.lateralNm) + ' nm'],
    [
      'Nearby pass',
      neighbors?.tested.length
        ? neighbors.passing + ' of ' + neighbors.tested.length
        : 'Untested'
    ],
    ['Outcome', verdict(trial, run.source)]
  ]
}

function candidates(run: StudyRun) {
  const order = rank(run)
  const passed = new Set(order.feasible)
  const indexes = [
    ...order.feasible,
    ...run.trials.map((_, i) => i).filter((i) => !passed.has(i))
  ]

  return { order, indexes }
}

function Report({ studio: t, run }: { studio: Studio; run: StudyRun }) {
  const { order, indexes } = useMemo(() => candidates(run), [run])
  const [otherId, compare] = useState(run.id)
  const [other, pick] = useState<number | null>(null)
  const secondary = t.runs.find((r) => r.id === otherId)
  const first = run.trials[t.index] ? metrics(run, t.index) : null
  const second =
    secondary && other !== null && secondary.trials[other]
      ? metrics(secondary, other)
      : null
  const { source } = run
  const recipe = trialAt(source, t.index)
  let summary =
    order.feasible.length +
    ' of ' +
    run.trials.length +
    ' within limits. Best match first.'

  if (order.best === null) {
    summary =
      'No match in this search. Review the failed limit below, then change the times or target.'
  }

  if (run.outcome !== 'complete') {
    summary =
      (run.outcome === 'deadline' ? 'Time limit reached. ' : 'Cancelled. ') +
      run.trials.length +
      ' of ' +
      trialCount(source) +
      ' tested. No optimum claimed.'
  }

  return (
    <>
      <p role="status">{summary}</p>
      <p>
        Goal - {objectives[(source.program ?? baseProgram).objective]}
        {source.program?.objective === 'balanced' &&
          ' - ' + fmt(source.program.timeCostNmPerMinute) + ' nm per minute'}
      </p>
      <details>
        <summary>Methods and validation</summary>
        <p className="break-words">
          {Object.values((source.program ?? baseProgram).methods).join(', ')}
        </p>
        <p>
          {t.detail.timeline.steps
            .map((s) => s.title + ' ' + s.percent + '%')
            .join(' → ')}
        </p>
        <p>
          Width bounds include the wafer and ±{fmt(source.variationPercent)}%
          rate variation. They are not confidence levels.
        </p>
        {run.evidence && <MethodConditions evidence={run.evidence} />}
        <CheckSummary checks={run.evidence?.checks ?? t.detail.checks} />
      </details>
      <p className="ps-rate-source wrap-anywhere">
        Rate source - {source.substrate.rateSource}
      </p>
      {first && (
        <>
          <label>
            Candidate
            <select
              value={t.index}
              onChange={(e) =>
                t.choose({ id: run.id, index: Number(e.target.value) })
              }
            >
              {indexes.map((i) => (
                <option key={i} value={i}>
                  #{i + 1} - {verdict(run.trials[i], source)}
                </option>
              ))}
            </select>
          </label>
          <details>
            <summary>Compare with another candidate</summary>
            <label>
              Comparison study
              <select
                value={otherId}
                onChange={(e) => {
                  compare(e.target.value)
                  pick(null)
                }}
              >
                {t.runs.map((r, i) => (
                  <option key={r.id} value={r.id} disabled={!!r.source.stack}>
                    Study {i + 1}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Compare with
              <select
                value={other ?? ''}
                onChange={(e) =>
                  pick(e.target.value === '' ? null : Number(e.target.value))
                }
              >
                <option value="">None</option>
                {secondary?.trials.map((v, i) => (
                  <option key={i} value={i}>
                    #{i + 1} - {verdict(v, secondary.source)}
                  </option>
                ))}
              </select>
            </label>
          </details>
          <table aria-label="Candidate comparison">
            <thead>
              <tr>
                <th>Measure</th>
                <th>#{t.index + 1}</th>
                {second && <th>#{Number(other) + 1}</th>}
              </tr>
            </thead>
            <tbody>
              {first.map(([key, value], i) => (
                <tr key={key}>
                  <td>{key}</td>
                  <td>{value}</td>
                  {second && <td>{second[i][1]}</td>}
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            Width goal {fmt(source.widthUm, 3)} ± {fmt(source.toleranceUm, 4)}{' '}
            µm. Nearby settings vary one timing or light pair at a time.
          </p>
          {run.outcome === 'complete' && (
            <details>
              <summary>Sampled sensitivity</summary>
              <p>
                Change from this candidate at the slowest rate for width and the
                fastest rate for lateral removal.
              </p>
              <table className="w-full">
                <thead>
                  <tr>
                    <th>Setting</th>
                    <th>Δ width (µm)</th>
                    <th>Δ lateral (nm)</th>
                  </tr>
                </thead>
                <tbody>
                  {differences(run, t.index).map((d) => (
                    <tr key={d.index}>
                      <td>
                        <button
                          onClick={() =>
                            t.choose({ id: run.id, index: d.index })
                          }
                        >
                          {d.setting}
                        </button>
                        <p>{d.reason}</p>
                      </td>
                      <td>
                        {d.widthUm === null ? 'Off field' : fmt(d.widthUm, 3)}
                      </td>
                      <td>{fmt(d.lateralNm)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          )}
          <button
            onClick={() => {
              t.loadTemplate({
                ...source,
                program: source.program ?? baseProgram,
                sources: [recipe.source],
                exposureSeconds: [recipe.exposure],
                developmentSeconds: [recipe.development],
                etchSeconds: [recipe.etch]
              })
            }}
          >
            Use this recipe
          </button>
        </>
      )}
      <button
        onClick={() => {
          t.choose({ id: '', index: 0 })
          t.setPanel('Search')
        }}
      >
        Back to design
      </button>
    </>
  )
}

export function Results({ studio: t }: { studio: Studio }) {
  return (
    <div className="ps-fields m-0 p-0 border-0 flex flex-col gap-3.5 min-w-0">
      <h2>Saved studies</h2>
      {!t.runs.length ? (
        <p>
          Run a search to save the tested recipes and compare their results
          here.
        </p>
      ) : (
        <>
          <label>
            Study
            <select
              value={t.active?.id ?? ''}
              onChange={(e) => {
                const run = t.runs.find((v) => v.id === e.target.value)

                t.choose({
                  id: e.target.value,
                  index: run ? (rank(run).best ?? 0) : 0
                })
              }}
            >
              <option value="">Current design</option>
              {t.runs.map((r, i) => (
                <option key={r.id} value={r.id}>
                  Study {i + 1} - {r.source.stack ? 'Two masks - ' : ''}
                  {r.trials.length} tested
                </option>
              ))}
            </select>
          </label>
          {t.active &&
            (t.active.source.stack ? (
              <WindowReport studio={t} run={t.active} key={t.active.id} />
            ) : (
              <Report studio={t} run={t.active} key={t.active.id} />
            ))}
        </>
      )}
    </div>
  )
}
