import { useState } from 'react'
import { rank, type StudyRun } from '../../analysis/pattern/search'
import { trialAt } from '../../analysis/pattern/study'
import { probes } from '../../analysis/stack/window'
import { formatMeasurement as fmt } from '../../presentation/format-measurement'
import { formatSeconds } from '../../presentation/format-seconds'
import type { Studio } from './use-study'

const percent = (share: number) => fmt(100 * share) + '%'

const signed = (n: number) => (n > 0 ? '+' : '') + fmt(n, 3)

export function WindowReport({
  studio: t,
  run
}: {
  studio: Studio
  run: StudyRun
}) {
  const { best } = rank(run)
  const [pin, setPin] = useState(0)
  const { source, trials } = run
  const { contact } = t.detail
  const score = trials[t.index]?.score

  if (!contact || !score) {
    return <p>Search {run.outcome}. No completed recipes to compare.</p>
  }

  const site = contact.map[t.site]

  const choose = (index: number) => t.choose({ id: run.id, index })

  const label = (index: number) => {
    const c = trialAt(source, index)

    return formatSeconds(c.exposure) + ' s, ' + formatSeconds(c.etch) + ' s'
  }

  const exposure = [...source.exposureSeconds].sort((a, b) => a - b)
  const etch = [...source.etchSeconds].sort((a, b) => a - b)
  const reference = trials[pin].score

  if (!reference) {
    throw Error('Missing pinned window score')
  }

  const noBest =
    run.outcome === 'complete'
      ? 'No recipe passes every die at nominal settings.'
      : 'Incomplete search. No recommendation.'

  function color(value: number) {
    if (value === 1) {
      return 'bg-[#17584f] !text-[#e2fff9]'
    }

    return value > 0
      ? 'bg-[#584328] !text-[#ffe9c5]'
      : 'bg-[#432f3b] !text-[#ffced2]'
  }

  function round(value: number) {
    if (value > 0 && value < 0.01) {
      return '<1'
    }

    if (value < 1 && value > 0.99) {
      return '>99'
    }

    return fmt(value * 100, 0)
  }

  function width(w: number | null) {
    if (w === null) {
      return 'Clipped'
    }

    return w ? fmt(w, 3) : 'Covered'
  }

  return (
    <>
      <h2>Process window</h2>
      <p>
        {best === null
          ? noBest
          : 'Recommended for mask B - ' + label(best) + '.'}{' '}
        Select a cell to view its 3D result.
      </p>
      <div className="overflow-auto">
        <table
          aria-label="Sampled yield by exposure and etch"
          className="w-full tabular-nums [&_th]:font-medium [&_td]:!p-0.5 [&_button]:!px-1 [&_button]:w-full [&_button]:min-w-11"
        >
          <thead>
            <tr>
              <th>Exp ↓</th>
              {etch.map((e) => (
                <th key={e}>{formatSeconds(e)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {exposure.map((x) => (
              <tr key={x}>
                <th>{formatSeconds(x)}</th>
                {etch.map((e) => {
                  const i =
                    source.exposureSeconds.indexOf(x) * etch.length +
                    source.etchSeconds.indexOf(e)
                  const value = trials[i]?.score?.yieldFraction

                  return (
                    <td key={i}>
                      {value === undefined ? (
                        '—'
                      ) : (
                        <button
                          aria-label={'Preview ' + label(i)}
                          aria-pressed={t.index === i}
                          title={
                            percent(value) +
                            (i === best ? ' - Recommended' : '')
                          }
                          onClick={() => choose(i)}
                          className={color(value)}
                        >
                          {round(value)}
                        </button>
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        Exposure ↓ and etch → in seconds. Cells show estimated yield (%). Green
        passes every sampled condition.
      </p>
      <div className="flex justify-between items-baseline">
        <strong>{label(t.index)}</strong>
        <strong className="text-sim-selected-text">
          {percent(score.yieldFraction)}
        </strong>
      </div>
      <p>
        Nominal {percent(score.nominal)} - Worst {percent(score.worst)}
      </p>
      <div className="grid grid-cols-2 gap-2">
        <button onClick={() => setPin(t.index)}>Pin selection</button>
        <button
          disabled={best === null}
          onClick={() => best !== null && choose(best)}
        >
          Show best
        </button>
      </div>
      <button onClick={() => choose(pin)}>Show pinned - {label(pin)}</button>
      <p>
        Change from pinned{' '}
        {signed(100 * (score.yieldFraction - reference.yieldFraction))}{' '}
        percentage points.
      </p>
      <h3 className="text-sm">Nominal contact widths</h3>
      <table className="w-full" aria-label="Probe comparison">
        <thead>
          <tr>
            <th>Section</th>
            <th>Width (µm)</th>
            <th>Error (µm)</th>
          </tr>
        </thead>
        <tbody>
          {probes(contact.design).map((point, i) => {
            const w = site.widths[i]

            return (
              <tr key={i}>
                <td>
                  <button
                    aria-pressed={t.probe === i && t.view === 'Section'}
                    onClick={() => {
                      t.setProbe(i)
                      t.setView('Section')
                    }}
                    title={
                      'X ' +
                      fmt(point.x, 3) +
                      ' µm, Y ' +
                      fmt(point.y, 3) +
                      ' µm'
                    }
                  >
                    P{i + 1} - Y {fmt(point.y, 3)}
                  </button>
                </td>
                <td>{width(w)}</td>
                <td>{w === null ? '—' : signed(w - source.widthUm)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <button onClick={() => t.setView('Wafer')}>View wafer map</button>
      <button
        onClick={() => {
          const recipe = trialAt(source, t.index)

          t.loadTemplate({
            ...source,
            exposureSeconds: [recipe.exposure],
            etchSeconds: [recipe.etch]
          })
        }}
      >
        Use this recipe
      </button>
      <details>
        <summary>Variation and model limits</summary>
        <p>
          Pass range with only dose changing {fmt(100 * score.doseImpact)}{' '}
          points. With only rate changing {fmt(100 * score.rateImpact)} points.
        </p>
        <p>
          Target {fmt(source.widthUm, 3)} ± {fmt(source.toleranceUm, 3)} µm.
          Rate ±{fmt(source.variationPercent)}%, B dose ±
          {fmt(contact.design.stack.dosePercent)}%,{' '}
          {contact.design.stack.distribution} weights. Each die must pass all
          probes.
        </p>
        <p>
          Only recipes passing every nominal die are ranked. Higher weighted
          yield wins, then the worst condition and smallest maximum error.
          Synthetic model, no production yield data.
        </p>
      </details>
    </>
  )
}
