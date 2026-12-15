import { useState } from 'react'
import { keys, names } from '../runtime/start'
import type { Stats } from '../runtime/metrics'
import { events } from '../domain/communications'
import { start, stamp } from '../domain/district'
import { english, t } from '../i18n/text'
import {
  useChoice,
  useValue,
  useHome,
  useOps,
  useSpeed,
  useTime
} from './context'
import { Icon, Tool } from './icons'

function Meter() {
  const stats = useValue<Stats>(keys.stats, [])
  const speed = useSpeed()
  const [show, set] = useState(false)
  const sampling = stats.length
    ? Math.min(...stats.map((s) => s.fps)).toFixed(1) + ' FPS'
    : t('Sampling')

  return (
    <div className="popover">
      <button
        className="meter"
        aria-label={t('FPS by view')}
        aria-expanded={show}
        onClick={() => set(!show)}
      >
        <Icon name="response" />
        <span>{speed ? sampling : t('Paused')}</span>
      </button>
      {show && (
        <aside className="popup">
          <strong>{t('Completed frames')}</strong>
          <table>
            <thead>
              <tr>
                <th>{t('View')}</th>
                <th>FPS</th>
                <th>P95 ms</th>
                <th>{t('Max gap')} ms</th>
              </tr>
            </thead>
            <tbody>
              {stats.map((s) => (
                <tr
                  key={s.name}
                  data-pane={s.name}
                  data-count={s.count}
                  data-elapsed={s.elapsed}
                  data-end={s.end}
                  data-max={s.max}
                  data-p95={s.p95}
                >
                  <td>{t(names[s.name])}</td>
                  <td>{s.fps.toFixed(1)}</td>
                  <td>{s.p95.toFixed(1)}</td>
                  <td>{s.max.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!stats.length && <p>{speed ? t('Sampling') : t('Paused')}</p>}
        </aside>
      )}
    </div>
  )
}

export function Variant() {
  const { retrofit } = useChoice(),
    ops = useOps()

  return (
    <div className="toggle variant">
      {[false, true].map((r, i) => (
        <button
          key={i}
          aria-pressed={r === retrofit}
          onClick={() => ops?.select({ retrofit: r })}
        >
          {t(r ? 'Retrofit' : 'Original')}
        </button>
      ))}
    </div>
  )
}

export function Header() {
  const home = useHome(),
    ops = useOps()
  const [guide, set] = useState(false)

  return (
    <header>
      <h1>
        <svg aria-hidden="true" viewBox="0 0 34 34" width="35" height="35">
          <path
            d="M2 10 17 2l15 8-15 8zM2 16l15 8 15-8M2 22l15 8 15-8"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
          />
          <path
            d="m20 1-7 10 6 1-5 8"
            stroke="#0f1d29"
            strokeWidth="4"
            fill="none"
          />
        </svg>
        <span>
          Asyra <b>Quake</b>
        </span>
      </h1>
      <div className="toggle modes">
        <button aria-pressed={!home} onClick={() => !home || ops?.mode(false)}>
          <Icon name="city" />
          {t('District twin')}
        </button>
        <button aria-pressed={home} onClick={() => home || ops?.mode(true)}>
          <Icon name="house" />
          {t('Household')}
        </button>
      </div>
      <div className="right">
        <span className="sim">{t('Simulation')}</span>
        <Meter />
        <div className="popover">
          <Tool icon="info" label="Guide" run={() => set(!guide)} />
          {guide && (
            <aside className="popup guide">
              <div className="row">
                <b>{t('Guide')}</b>
                <Tool icon="close" label="Close" run={() => set(false)} />
              </div>
              <a
                style={{ color: 'inherit' }}
                href={english ? './prepare.html?lang=en' : './prepare.html'}
              >
                {t('Family practice')}
              </a>
              {[
                'Local simulation only. No real satellite, cameras or dispatch.',
                'Select a building in either map. Drag the globe to rotate or use the wheel to zoom.',
                'Drag the comparison line. The right image only changes after a scene arrives. Turn off the terminal to replay a communications failure.',
                'Choose a room and meeting point to test connectivity. The drawn paths are fictional.',
                'The chart compares two simplified oscillators under identical input. Damage and closures are scripted separately.'
              ].map((m) => (
                <p key={m}>{t(m)}</p>
              ))}
            </aside>
          )}
        </div>
      </div>
    </header>
  )
}

function Readout() {
  const time = useTime()

  return <strong className="timer">{stamp(time)}</strong>
}

export function Footer() {
  const ops = useOps(),
    speed = useSpeed(),
    choice = useChoice()

  return (
    <footer aria-label={t('Time')}>
      <div className="row transport">
        <Tool icon="reset" label="Restart" run={() => ops?.seek(start)} />
        <button
          aria-label={t(speed ? 'Pause' : 'Play')}
          className="play"
          onClick={() => ops?.speed(speed ? 0 : 1)}
        >
          <Icon name={speed ? 'pause' : 'play'} size={20} />
        </button>
        <Readout />
      </div>
      <div id="time" className="canvas" />
      <div className="row speeds">
        <select
          aria-label={t('Speed')}
          value={speed || 1}
          onChange={(e) => ops?.speed(Number(e.target.value))}
        >
          {[0.5, 1, 2, 4].map((n) => (
            <option value={n} key={n}>
              {n}×
            </option>
          ))}
        </select>
        <select
          aria-label={t('Event')}
          value=""
          onChange={(e) => ops?.seek(Number(e.target.value))}
        >
          <option disabled value="">
            {t('Event')}
          </option>
          {events.map((e) => (
            <option
              disabled={!choice.terminal && e.terminal}
              key={e.time}
              value={e.time}
            >
              {stamp(e.time)} - {t(e.label)}
            </option>
          ))}
        </select>
      </div>
    </footer>
  )
}
