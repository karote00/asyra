'use client'

import { useReducer, useState } from 'react'
import { move, sourceUrl, traces, type Scenario } from '@/lib/ci-atlas'
import { stations, type Station } from '@/lib/ci-stations'
import { CiMap, type Inspect } from './ci-map'
import { DialogCloseButton } from './dialog-close-button'
import { useModalDialog } from './use-modal-dialog'

const choices = Object.keys(traces) as Scenario[]

export function CiWalkthrough() {
  const [{ scenario, step }, dispatch] = useReducer(move, {
    scenario: 'cold',
    step: null
  })
  const [selected, setSelected] = useState<Station>('desk')
  const { dialogRef, openDialog, closeDialog } = useModalDialog()
  const trace = traces[scenario]
  const current = step === null ? undefined : trace.steps[step]
  const station = stations[selected]

  const inspect: Inspect = (id) => (event) => {
    // Native modal focus restoration runs before the queued close event.
    // A later close handler could move focus away from the next station.
    event.currentTarget.focus({ preventScroll: true })
    setSelected(id)
    openDialog()
  }

  const terminal = step === null || step === trace.steps.length - 1
  const outcome = trace.rejected ? 'Evidence rejected' : 'Validation passed'
  const advance = terminal ? 'Show outcome' : 'Next step'

  return (
    <>
      <section className="ci-console" aria-label="CI walkthrough">
        <div className="ci-picker" role="group" aria-label="Choose a scenario">
          {choices.map((id) => (
            <button
              type="button"
              key={id}
              onClick={() => dispatch(id)}
              aria-pressed={scenario === id}
            >
              {traces[id].title}
            </button>
          ))}
        </div>
        <CiMap
          scenario={scenario}
          active={current?.station}
          inspect={inspect}
        />
        <div className="ci-controls">
          <div aria-live="polite" aria-atomic="true">
            <strong data-rejected={trace.rejected && terminal}>
              {step === null
                ? outcome
                : 'Step ' +
                  (step + 1) +
                  ' of ' +
                  trace.steps.length +
                  ' - ' +
                  stations[trace.steps[step].station].title}
            </strong>
            <p>{current?.text ?? trace.summary}</p>
          </div>
          <div className="ci-steppers">
            {step !== null && (
              <button
                type="button"
                onClick={() => dispatch('previous')}
                disabled={step === 0}
              >
                Back
              </button>
            )}
            <button
              type="button"
              className="ci-step"
              onClick={() => dispatch('next')}
            >
              {step === null ? 'Trace this run' : advance}
              <span aria-hidden="true">→</span>
            </button>
          </div>
        </div>
        <details className="ci-counts">
          <summary>
            <span>{trace.fresh} fresh checks</span>
            <span>{trace.reused} reused results</span>
            <span>
              {trace.groups} worker {trace.groups === 1 ? 'group' : 'groups'}
            </span>
            <span>View checks</span>
          </summary>
          <p>{trace.input}</p>
          <ul>
            {trace.observations.map(({ name, outcome }) => (
              <li key={name}>
                {name}
                <span>{outcome}</span>
              </li>
            ))}
          </ul>
          {trace.rejected && (
            <p>
              Counts describe execution before the report was altered. No
              successful receipt is issued.
            </p>
          )}
        </details>
        <p className="ci-hint">
          Select a station to inspect the rules and source. Merge requires a
          separate decision.
        </p>
      </section>

      <section className="ci-lanes" aria-labelledby="ci-lanes-heading">
        <div>
          <h2 id="ci-lanes-heading">Beyond the pull request</h2>
          <p>Scheduled checks and manual runs have their own entry points.</p>
        </div>
        <button
          type="button"
          onClick={inspect('schedule')}
          aria-haspopup="dialog"
        >
          <span className="ci-art" aria-hidden="true" />
          <span>
            Scheduled regression
            <small>Daily at 05:00 and Sundays at 00:00 in Taipei</small>
          </span>
        </button>
        <button
          type="button"
          onClick={inspect('manual')}
          aria-haspopup="dialog"
        >
          <span>
            Manual dispatch
            <small>On-demand checks and separate publishing workflows</small>
          </span>
        </button>
      </section>
      <dialog
        ref={dialogRef}
        aria-labelledby="ci-station-title"
        className="ci-detail"
      >
        <header>
          <h2 id="ci-station-title">{station.title}</h2>
          <DialogCloseButton label="Close station" onClick={closeDialog} />
        </header>
        <p>{station.lead}</p>
        {station.rows.map(([name, text]) => (
          <section key={name}>
            <h3>{name}</h3>
            <p>{text}</p>
          </section>
        ))}
        <h3>Source on GitHub</h3>
        {station.files.map((file) => (
          <a
            key={file}
            href={sourceUrl(file)}
            target="_blank"
            rel="noopener noreferrer"
          >
            {file}
          </a>
        ))}
      </dialog>
    </>
  )
}
