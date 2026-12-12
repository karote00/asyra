import { useEffect, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import type { FarmRuntime } from '../runtime/bootstrap'
import type { HarvestRun, RunOptions } from '../runtime/continuous-harvest'
import { basket } from '../domain/harvest-basket'
import { movingParts, cropParts } from './harvest-labels'
import { useTranslation } from './i18n/locale'
import './continuous-harvest.css'

export function RunStart({
  runtime,
  disabled
}: {
  runtime: FarmRuntime
  disabled: boolean
}) {
  const { t } = useTranslation()
  const [options, setOptions] = useState<RunOptions>({
    load: 'empty',
    zone: 'forward'
  })

  return (
    <>
      <p>{t('run.guide')}</p>
      <button
        disabled={disabled}
        onClick={() => runtime.setFixedStance(true, true, options)}
      >
        {t('run.start')}
      </button>
      <details className="run-settings">
        <summary>{t('run.settings')}</summary>
        <label className="machine-select">
          {t('run.load')}
          <select
            value={options.load}
            onChange={(e) =>
              setOptions({
                ...options,
                load: e.currentTarget.value as RunOptions['load']
              })
            }
          >
            {(['empty', 'nearFull', 'full'] as const).map((load) => (
              <option value={load} key={load}>
                {t(`run.${load}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="machine-select">
          {t('run.zone')}
          <select
            value={options.zone}
            onChange={(e) =>
              setOptions({
                ...options,
                zone: e.currentTarget.value as RunOptions['zone']
              })
            }
          >
            {(['forward', 'far'] as const).map((zone) => (
              <option value={zone} key={zone}>
                {t(`run.${zone}`)}
              </option>
            ))}
          </select>
        </label>
      </details>
      <strong className="run-divider">{t('run.single')}</strong>
    </>
  )
}

type Operation = Awaited<ReturnType<FarmRuntime['operate']>>
interface PanelProps {
  run: HarvestRun
  operation: Operation
  runtime: FarmRuntime
  stage: HTMLDivElement
}

export function RunPanel({ run, operation, runtime, stage }: PanelProps) {
  const { t } = useTranslation()
  const state = useSyncExternalStore(run.subscribe, run.get)

  useEffect(() => {
    run.start()

    return () => run.stop()
  }, [run])
  const { inventory } = run
  const { phase, source, last, held, detached, step, total } = state
  const checking = phase === 'checking' || phase === 'rechecking'
  const contact = last?.problem?.collision?.contact
  let caption: 'settling' | 'held' | 'placed' | 'severed' | 'attached' =
    detached ? 'placed' : 'attached'

  if (held) {
    caption = detached ? 'severed' : 'held'
  }

  if (state.rolling) {
    caption = 'settling'
  }

  const retryMessage =
    phase === 'checking' || phase === 'paused' ? 'run.retry' : 'run.recovered'
  const index = Math.min(
    3,
    inventory.count + Number(!detached || held || state.rolling)
  )

  return (
    <>
      {createPortal(
        <>
          <div
            className="machine-camera-views run-views"
            role="group"
            aria-label={t('machine.cameraControls')}
          >
            <button onClick={() => operation.focus(false)}>
              {t('machine.fullView')}
            </button>
            <button onClick={() => operation.focusArms()}>
              {t('machine.viewArms')}
            </button>
            <button onClick={() => operation.focus(true)}>
              {t('machine.viewFruit')}
            </button>
            <button onClick={() => operation.focusBasket()}>
              {t('run.basket')}
            </button>
          </div>
          <div className="bench-caption run-caption">
            {t(`machine.${caption}`)}
          </div>
        </>,
        stage
      )}
      <fieldset
        className="bench-panel run-panel"
        data-phase={phase}
        data-source={source?.selected.id}
        data-count={inventory.count}
        data-fruit={caption}
        data-retained={operation.retainedSources.join(',')}
        data-stance={operation.getTarget().origin.join(',')}
      >
        <section className="machine-guide">
          <h2>{t('run.title')}</h2>
          <div className="run-heading">
            <strong>{t('run.progress', { n: inventory.count })}</strong>
            <small>{t('run.contents', { n: inventory.items.length })}</small>
          </div>
          <div
            className="run-status"
            role={phase === 'capacity' ? 'alert' : 'status'}
          >
            {checking && (
              <span className="machine-spinner" aria-hidden="true" />
            )}
            {t(`run.${phase}`)}
          </div>
          {!state.ended && (
            <div className="run-actions">
              {phase === 'paused' ? (
                <button onClick={run.resume}>{t('run.resume')}</button>
              ) : (
                <button onClick={run.pause}>{t('run.pause')}</button>
              )}
              <button className="bench-secondary" onClick={run.stop}>
                {t('machine.stop')}
              </button>
            </div>
          )}
          {source && (
            <div className="run-source">
              <span title={source.selected.id}>
                {t('run.target', { n: index })}
              </span>
              {checking && total > 0 && (
                <small>{t('run.checkpoint', { n: step + 1, total })}</small>
              )}
            </div>
          )}
          {!state.ended && total > 0 && (
            <progress value={step} max={total} aria-label={t('run.title')} />
          )}
          {last && !state.ended && (
            <div
              className="run-event"
              data-attempt={last.phase}
              data-source={last.source.selected.id}
            >
              <p>
                {t(last.phase === 'deferred' ? 'run.deferred' : retryMessage)}
              </p>
              {contact && (
                <>
                  <small>
                    {t(movingParts[contact.part] ?? 'machine.arm')} -{' '}
                    {t(cropParts[contact.component ?? ''] ?? 'machine.foliage')}
                  </small>
                  <button
                    className="bench-secondary"
                    onClick={() => operation.focusContact(contact)}
                  >
                    {t('machine.viewContact')}
                  </button>
                </>
              )}
            </div>
          )}
        </section>
        <section className="run-load">
          <svg
            role="img"
            aria-label={t('run.map')}
            viewBox={[
              -basket.halfWidth,
              -basket.halfLength,
              basket.halfWidth * 2,
              basket.halfLength * 2
            ]
              .map((v) => v * 1000)
              .join(' ')}
          >
            {inventory.items.map(({ center: [x, , z] }, i) => (
              <ellipse
                key={i}
                cx={x * 1000}
                cy={z * 1000}
                rx={19}
                ry={12}
                fill={i < run.initial.length ? '#a76f52' : '#cf391f'}
              />
            ))}
          </svg>
          <div>
            <strong>{t('run.map')}</strong>
            <ol>
              {inventory.deposits.map(({ source }, i) => (
                <li key={source.selected.id} data-deposit={source.selected.id}>
                  {t('run.target', { n: i + 1 })}
                </li>
              ))}
            </ol>
          </div>
        </section>
        {state.ended && (
          <section className="run-actions">
            <button onClick={() => runtime.setFixedStance(false)}>
              {t('run.reset')}
            </button>
          </section>
        )}
      </fieldset>
    </>
  )
}
