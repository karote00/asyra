import { useLanguage } from '../i18n/locale'
import { useState } from 'react'
import { StationReading } from './weather'
import { ReportForm } from './report-form'
import { stamp, type Report } from '../domain/exercises'
import { logKeys, type Responses } from '../runtime/log'
import { Icon, Tool } from './icons'
import { useDesk, useValue } from './session'

const tones = {
  Urgent: 'bg-coral/12 text-coral',
  Watch: 'bg-amber/12 text-amber',
  Info: 'bg-sky-300/10 text-sky-300'
}

function ReportIcon({ site, done }: { site: Report; done: boolean }) {
  return (
    <span
      className={
        'grid size-9 shrink-0 place-items-center rounded-full ' +
        (done ? 'bg-mint/10 text-mint' : tones[site.priority])
      }
    >
      {done ? (
        <Icon name="check" />
      ) : (
        <Icon name={site.priority === 'Info' ? 'info' : 'alert'} />
      )}
    </span>
  )
}

function Detail({ site, entries }: { site: Report; entries: Responses }) {
  const { t, describe } = useLanguage()
  const { commands, open } = useDesk()
  const entry = entries[site.id]
  const [note, set] = useState(entry?.note ?? '')
  const [error, fail] = useState('')
  const [pending, busy] = useState(false)

  async function save() {
    if (!commands || pending) {
      return
    }

    busy(true)
    try {
      await commands.respond(site, note, !entry?.reviewed)
      open(null)
    } catch (cause) {
      fail(String(cause))
    } finally {
      busy(false)
    }
  }

  return (
    <article className="space-y-3 px-4 pb-4 wrap-anywhere">
      <button
        className="flex items-center gap-1 text-xs text-muted hover:text-white"
        onClick={() => open(null)}
      >
        <Icon name="back" size={14} />
        {t('All reports')}
      </button>
      <div className="flex items-center gap-3">
        <ReportIcon site={site} done={!!entry?.reviewed} />
        <div>
          <h3 className="text-sm font-semibold">{describe(site, 'title')}</h3>
          <p className="text-xs text-muted">
            {describe(site, 'place')} - {stamp(site.time)}
          </p>
        </div>
      </div>
      <p className="text-[13px] leading-5 text-slate-300">
        {describe(site, 'detail')}
      </p>
      <StationReading site={site} />
      <label className="block text-xs text-muted">
        {t('Exercise note')}
        <textarea
          className="mt-1.5 block min-h-16 w-full rounded-lg border border-line bg-black/15 p-2 text-sm text-white"
          placeholder={t("Record your team's response")}
          maxLength={500}
          value={note}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      {error && (
        <p role="alert" className="text-xs text-coral">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button
          onClick={() => commands?.seek(site.time)}
          className="flex items-center gap-1.5 rounded-md bg-raised px-3 py-2.5 text-xs hover:bg-white/10"
        >
          <Icon name="clock" size={15} />
          {t('Replay event')}
        </button>
        <button
          disabled={pending}
          onClick={() => void save()}
          className="flex-1 rounded-md bg-mint px-2 py-2 text-xs font-bold text-panel hover:brightness-110"
        >
          {t(entry?.reviewed ? 'Reopen report' : 'Mark reviewed')}
        </button>
      </div>
    </article>
  )
}

export function Reports() {
  const { t, describe } = useLanguage()
  const { exercise, report, commands, open, adding, draft } = useDesk()
  const entries = useValue<Responses>(logKeys.entries, {})
  const undo = useValue(logKeys.undo, false),
    redo = useValue(logKeys.redo, false)
  const reports = useValue<Report[]>(logKeys.visible, [])
  const all = useValue<Report[]>(logKeys.all, [])
  const notice = useValue(logKeys.notice, '')
  const active = reports.find((r) => r.id === report)
  const pending = reports.filter((r) => !entries[r.id]?.reviewed).length

  function download() {
    if (!commands) {
      return
    }

    const time = commands.currentTime()
    const data = {
      version: 1,
      simulation: true,
      exercise: exercise.title,
      region: exercise.region,
      at: stamp(time),
      reports: all.map((site) => ({
        ...site,
        response: entries[site.id] ?? null
      }))
    }
    const link = document.createElement('a')
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    )

    link.href = url
    link.download = exercise.id + '-exercise-log.json'
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <section
      aria-label={t('Field reports')}
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="flex h-14 shrink-0 items-center gap-2 px-4">
        <h2 className="text-sm font-semibold">{t('Field reports')}</h2>
        <span className="rounded-full bg-raised px-2 py-1 font-mono text-[10px] text-muted">
          {pending} {t('open')}
        </span>
        <div className="ml-auto flex">
          <Tool
            name="plus"
            label="New report"
            active={adding}
            action={() => {
              open(null)
              draft(!adding)
            }}
          />
          <Tool
            name="undo"
            label="Undo response"
            disabled={!undo}
            action={() => void commands?.replay(false)}
          />
          <Tool
            name="redo"
            label="Redo response"
            disabled={!redo}
            action={() => void commands?.replay(true)}
          />
          <Tool name="download" label="Export exercise log" action={download} />
        </div>
      </div>
      {notice && (
        <p role="status" className="px-4 text-xs text-amber">
          {t(notice)}
        </p>
      )}
      <div
        key={adding ? 'new' : report}
        className="min-h-0 flex-1 overflow-y-auto"
      >
        {adding && <ReportForm />}
        {!adding && (
          <>
            {active ? (
              <Detail
                key={active.id + String(entries[active.id]?.reviewed)}
                site={active}
                entries={entries}
              />
            ) : (
              reports.map((site) => {
                const reviewed = !!entries[site.id]?.reviewed

                return (
                  <button
                    type="button"
                    key={site.id}
                    onClick={() => open(site.id)}
                    className="group flex w-full items-center gap-3 border-t border-line/70 px-4 py-3.5 text-left hover:bg-raised"
                  >
                    <ReportIcon site={site} done={reviewed} />
                    <span className="min-w-0 flex-1 space-y-1 wrap-anywhere">
                      <span className="block text-[13px] font-semibold">
                        {describe(site, 'title')}
                      </span>
                      <span className="flex items-center gap-2 text-xs text-muted">
                        {describe(site, 'place')}
                        {reviewed && (
                          <span className="text-mint">{t('Reviewed')}</span>
                        )}
                      </span>
                    </span>
                    <span className="shrink-0 text-right font-mono text-[11px] text-muted">
                      {stamp(site.time)}
                    </span>
                    <span className="text-muted group-hover:text-mint">
                      <Icon name="right" size={14} />
                    </span>
                  </button>
                )
              })
            )}
            {!reports.length && (
              <p className="px-4 text-sm text-muted">
                {t('No reports yet. Resume playback to see the first event.')}
              </p>
            )}
          </>
        )}
      </div>
    </section>
  )
}
