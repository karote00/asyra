import { Journey, journeyLines, useJourney } from './journey'
import type { Itinerary } from '../domain/model'
import { BuildingStudy } from './study'
import { assessments, questionsFor } from '../domain/assessments'
import { useValue, useOps, useChoice } from './context'
import { Icon, Tool } from './icons'
import { t } from '../i18n/text'
import { planKey } from '../runtime/household'
import { sites } from '../domain/district'
import {
  blank,
  contacts,
  records,
  places,
  steps,
  progress,
  sources,
  type Plan,
  type Book
} from '../domain/preparation'

const warning = 'No safety score. This exercise cannot assess a real building.'
const during =
  'Drop, cover and hold on during shaking. Protect your head and neck.'
const after =
  'After shaking stops, check for danger and follow local instructions. Do not follow drill routes in real life.'

function exportPlan(
  index: number,
  floor: number,
  room: number,
  retrofit: boolean,
  p: Plan,
  rows: Itinerary
) {
  const s = sites[index]
  const lines = [
    t('Simulation') + ' - ' + t('Household plan'),
    s.id + ' - ' + t(s.name) + ' - ' + floor + 'F',
    t(warning),
    String(s.year) + ' - ' + t(s.material) + ' - ' + s.levels + 'F',
    t('Sample assessment') + ' - ' + t(assessments[s.id].summary),
    t(assessments[s.id].note),
    t('Structural report') + ' - ' + t(p.report),
    ...steps.map((m, i) => (p.checks[i] ? '[x] ' : '[ ] ') + t(m)),
    t('Backup location') + ' - ' + t(p.gathering),
    t('Contact plan') + ' - ' + t(p.contact),
    [
      t('Meeting point drill'),
      t(retrofit ? 'Retrofit' : 'Original'),
      t('Room') + ' ' + floor + '0' + (room + 1)
    ].join(' - '),
    ...journeyLines(rows),
    t('Next step') + ' - ' + t(progress(p).next),
    t(during),
    t(after),
    t('Municipal inquiry'),
    ...questionsFor(s).map(t),
    ...sources.map(([name, url]) => t(name) + ' - ' + url)
  ]
  const url = URL.createObjectURL(
    new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' })
  )
  const anchor = document.createElement('a')

  anchor.href = url
  anchor.download = 'practice-' + s.id + '.txt'
  anchor.click()
  URL.revokeObjectURL(url)
}

const empty = { book: sites.map(blank), notice: '', undo: false, redo: false }

export function Household() {
  const { site, floor, room, retrofit } = useChoice(),
    entries = useJourney(),
    ops = useOps()
  const { book, notice, undo, redo } = useValue<{
    book: Book
    notice: string
    undo: boolean
    redo: boolean
  }>(planKey, empty)
  const p = book[site],
    s = sites[site]
  const { next, complete } = progress(p)

  const edit = (patch: Partial<Plan>) => void ops?.edit(site, patch)

  const checklist = (index: number) => (
    <label className="check">
      <input
        type="checkbox"
        checked={p.checks[index]}
        disabled={index === 1 && p.report !== 'Obtained'}
        onChange={(e) =>
          edit({
            checks: p.checks.map((v, i) => (index === i ? e.target.checked : v))
          })
        }
      />
      {t(steps[index])}
    </label>
  )

  return (
    <section className="pane household" aria-label={t('Household plan')}>
      <div className="bar">
        <Icon name="house" />
        <h2>{t('Household plan')}</h2>
        <span className="end dim">
          {s.id} - {t(s.name)}
        </span>
        <Tool
          icon="undo"
          label="Undo"
          run={() => void ops?.history(false)}
          disabled={!undo}
        />
        <Tool
          icon="redo"
          label="Redo"
          run={() => void ops?.history(true)}
          disabled={!redo}
        />
      </div>
      <nav aria-label={t('Plan sections')} className="contents">
        {[
          ['assessment', 'Assessment'],
          ['municipal', 'Municipal support'],
          ['practice', 'Family drill']
        ].map(([id, label]) => (
          <button
            key={id}
            onClick={() => {
              const section = document.getElementById(id)

              section?.focus({ preventScroll: true })
              section?.scrollIntoView({ block: 'start' })
            }}
          >
            {t(label)}
          </button>
        ))}
      </nav>
      <div className="sheet">
        <BuildingStudy />
        <div className="row">
          <b>{t('Preparation')}</b>
          <span className="end mint">{complete} / 6</span>
        </div>
        <progress max="6" value={complete} />
        <p className="gold">{t(warning)}</p>
        {notice && <p role="status">{t(notice)}</p>}
        <h3>{t('Building record')}</h3>
        {checklist(0)}
        <label className="row">
          {t('Structural report')}
          <select
            className="end"
            value={p.report}
            onChange={(e) => edit({ report: e.target.value as Plan['report'] })}
          >
            {records.map((r) => (
              <option key={r} value={r}>
                {t(r)}
              </option>
            ))}
          </select>
        </label>
        {checklist(1)}
        <div className="suggest">
          <b>{t('Next step')}</b>
          <p>{t(next)}</p>
        </div>
        <h3 id="municipal" tabIndex={-1}>
          {t('Questions for the city')}
        </h3>
        <p>
          {t(
            'Ask your local building authority about screening records and an initial evaluation by a qualified organization.'
          )}
        </p>
        <details>
          <summary>{t('Municipal inquiry')}</summary>
          <ul>
            {questionsFor(s).map((q) => (
              <li key={q}>{t(q)}</li>
            ))}
          </ul>
        </details>
        <a href={sources[0][1]} target="_blank" rel="noopener noreferrer">
          {t(sources[0][0])} ↗
        </a>
        <h3 id="practice" tabIndex={-1}>
          {t('Family arrangements')}
        </h3>
        <label className="row">
          {t('Backup location')}
          <select
            className="end"
            value={p.gathering}
            onChange={(e) =>
              edit({ gathering: e.target.value as Plan['gathering'] })
            }
          >
            {places.map((r) => (
              <option key={r} value={r}>
                {t(r)}
              </option>
            ))}
          </select>
        </label>
        <label className="row">
          {t('Contact plan')}
          <select
            className="end"
            value={p.contact}
            onChange={(e) =>
              edit({ contact: e.target.value as Plan['contact'] })
            }
          >
            {contacts.map((r) => (
              <option key={r} value={r}>
                {t(r)}
              </option>
            ))}
          </select>
        </label>
        <Journey />
        {checklist(2)}
        <p>
          {t(during)} {t(after)}
        </p>
        <div className="row">
          {sources.slice(1).map(([name, url]) => (
            <a key={name} href={url} target="_blank" rel="noopener noreferrer">
              {t(name)} ↗
            </a>
          ))}
        </div>
        <p className="dim">
          {t('Plan is for the selected fictional building only.')}{' '}
          {t('Local only')}
        </p>
      </div>
      <div className="buttons row">
        <button
          onClick={() => exportPlan(site, floor, room, retrofit, p, entries)}
        >
          <Icon name="download" />
          {t('Download plan')}
        </button>
        <button className="primary" onClick={() => ops?.mode(false)}>
          <Icon name="play" />
          {t('Run drill')}
        </button>
      </div>
    </section>
  )
}
