import { localeName, switchToChinese } from '../i18n/zh-TW'
import { useLanguage } from '../i18n/locale'
import type { Reading } from '../runtime/metrics'
import { useState } from 'react'
import { exercises, stamp } from '../domain/exercises'
import { keys, type Transport } from '../runtime/console'
import { useDesk, useValue } from './session'
import { Icon, Tool } from './icons'

export function Clock() {
  const playback = useValue<Transport | undefined>(keys.playback, undefined)

  return (
    <span className="font-mono text-sm font-medium tracking-wide tabular-nums">
      {playback ? stamp(playback.time) : '--:--:--'}
    </span>
  )
}

function Performance() {
  const { t } = useLanguage()
  const [visible, set] = useState(false)
  const records = useValue<Reading[]>(keys.stats, [])
  const held = useValue(keys.hold, false)
  const state = useValue<Transport | undefined>(keys.playback, undefined)
  const active = records.filter((row) => !held || row.key !== 'flight')
  let title = 'Sampling'

  if (active.length) {
    title = Math.min(...active.map((r) => r.fps)).toFixed(1) + ' FPS'
  }

  if (state?.rate === 0) {
    title = 'Paused'
  }

  return (
    <div className="relative">
      <button
        aria-label={t('Frame performance')}
        aria-expanded={visible}
        onClick={() => set(!visible)}
        className="flex items-center gap-2 rounded-md p-2 font-mono text-xs text-mint hover:bg-white/10"
      >
        <Icon name="chart" />
        <span className="hidden sm:inline">{t(title)}</span>
      </button>
      {visible && (
        <section className="absolute top-11 right-0 w-75 rounded-lg border border-line bg-panel p-4 shadow-xl">
          <h2 className="mb-1 text-sm font-semibold">
            {t('Completed frames')}
          </h2>
          <p className="mb-3 text-xs leading-5 text-muted">
            {t('Last two-second sample. Paused views stay idle.')}
          </p>
          <table className="w-full text-right font-mono text-xs">
            <thead className="text-muted">
              <tr>
                <th className="text-left">{t('View')}</th>
                <th>FPS</th>
                <th>P95 ms</th>
                <th>{t('Max ms')}</th>
              </tr>
            </thead>
            <tbody>
              {records.map((r) => (
                <tr
                  key={r.key}
                  data-frames={r.count}
                  data-duration={r.duration}
                  data-end={r.end}
                >
                  <td className="py-1 text-left capitalize">{t(r.key)}</td>
                  <td>{r.fps.toFixed(1)}</td>
                  <td>{r.p95.toFixed(1)}</td>
                  <td>{r.peak.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  )
}

export function Header() {
  const { t, chinese, change } = useLanguage()
  const { exercise } = useDesk()
  const [about, set] = useState(false)

  return (
    <header className="relative z-30 flex h-16 shrink-0 items-center gap-1 border-b border-line bg-panel px-2 md:gap-5 md:px-5">
      <div className="flex items-center gap-2.5">
        <svg
          viewBox="0 0 32 32"
          className="hidden size-8 text-mint min-[430px]:block"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M12 1h8v10h10v8H20v11h-8V19H2v-8h10z" />
          <path
            fill="#10191d"
            d="M0 16h9l4-7 5 11 3-5h11v2H22l-5 8-4-11-3 4H0z"
          />
        </svg>
        <h1 className="hidden text-lg font-semibold tracking-tight sm:block">
          Asyra Relief
        </h1>
      </div>
      <span className="hidden h-6 w-px bg-line sm:block" />
      <label className="relative flex items-center gap-2 text-sm font-medium">
        <Icon name={exercise.id === 'fire' ? 'fire' : 'wave'} />
        <select
          aria-label={t('Exercise')}
          value={exercise.id}
          onChange={(e) => {
            const next = new URL(location.href)

            next.searchParams.set('exercise', e.target.value)
            location.assign(next)
          }}
          className="cursor-pointer appearance-none bg-transparent pr-5"
        >
          {Object.values(exercises).map((item) => (
            <option key={item.id} value={item.id}>
              {t(item.title)}
            </option>
          ))}
        </select>
        <span className="pointer-events-none absolute right-0 text-muted">
          <Icon name="arrow" size={14} />
        </span>
      </label>
      <span className="whitespace-nowrap rounded border border-amber/35 bg-amber/7 px-1 sm:px-2 py-1 text-[10px] font-bold tracking-[0.12em] text-amber">
        {t('SIMULATION')}
      </span>
      <div className="ml-auto flex items-center gap-1 md:gap-4">
        <button
          onClick={change}
          aria-label={chinese ? 'Switch to English' : switchToChinese}
          className="whitespace-nowrap rounded-md px-1.5 py-1 text-xs font-medium text-muted hover:bg-raised hover:text-white"
        >
          {chinese ? 'EN' : localeName}
        </button>
        <Performance />
        <span className="hidden items-center gap-2 border-l border-line pl-5 md:flex">
          <Icon name="clock" />
          <Clock />
        </span>
        <Tool name="info" label="Exercise guide" action={() => set(!about)} />
      </div>
      {about && (
        <div className="absolute top-14 right-2 w-[min(380px,95vw)] space-y-3 rounded-lg border border-line bg-panel p-5 text-sm leading-6 shadow-lg">
          <div className="flex items-center justify-between">
            <strong>{t('Exercise guide')}</strong>
            <Tool name="close" label="Close guide" action={() => set(false)} />
          </div>
          <p className="text-amber">
            {t(
              'Fictional terrain, reports and aircraft. For practice only. Never use this simulation for navigation or dispatch.'
            )}
          </p>
          <p>
            {t(
              'Pick an aircraft and open all cameras to see three views. Drag the map to pan or use the wheel to zoom.'
            )}
          </p>
          <p>
            {t(
              'Drag the timeline to replay earlier events. Compare with live pairs a replay with the running simulation. From live it starts 30 seconds back.'
            )}
          </p>
          <p>
            {t(
              'Use + to add a report at the map center. Saved reports stay in this tab for each exercise. Export a copy before closing the tab. Undo history resets on reload.'
            )}
          </p>
        </div>
      )}
    </header>
  )
}
