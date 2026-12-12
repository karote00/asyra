import { Receipt } from './receipt'
import type { ReactNode } from 'react'
import { sites, stamp, shift } from '../domain/district'
import { names } from '../runtime/start'
import type { Pane } from '../runtime/types'
import { t } from '../i18n/text'
import { useOps, useSummary, useChoice, useTime, useHome } from './context'
import { Tool, Icon } from './icons'
import { Variant } from './chrome'

function Panel({
  name,
  children,
  action,
  foot
}: {
  name: Exclude<Pane, 'time'>
  children?: ReactNode
  action?: ReactNode
  foot?: ReactNode
}) {
  return (
    <section className={'pane ' + name} aria-label={t(names[name])}>
      <div className="bar">
        <Icon name={name} />
        <h2>{t(names[name])}</h2>
        {action}
      </div>
      <div className="surface">
        <div id={name} className="canvas" />
        {children}
      </div>
      {foot && <div className="foot">{foot}</div>}
    </section>
  )
}

export function BuildingSelector() {
  const ops = useOps(),
    choice = useChoice()

  return (
    <select
      value={choice.site}
      aria-label={t('Choose building')}
      onChange={(e) => ops?.select({ site: Number(e.target.value) })}
    >
      {sites.map((s, i) => (
        <option key={s.id} value={i}>
          {s.id} - {t(s.name)}
        </option>
      ))}
    </select>
  )
}

function Status() {
  const { shaking, condition } = useSummary()
  const time = useTime()
  const phase = time < 0 ? 'Before shaking' : 'After shaking'

  return (
    <div className="status">
      <span className={shaking ? 'warn' : ''}>
        {t(shaking ? 'Shaking' : phase)}
      </span>
      <b data-damage={condition}>{t(condition)}</b>
      {shaking && <strong className="gold">{t('Drop, cover, hold on')}</strong>}
    </div>
  )
}

function Path() {
  const { paths, shaking } = useSummary(),
    { site, destination } = useChoice(),
    home = useHome(),
    ops = useOps()

  const result = paths.route
    ? t(paths.route.meeting) + ' - ' + paths.route.length + ' m'
    : t('No connected path')

  return (
    <>
      <Icon name="route" />
      <span>{t('Street path')}</span>
      <strong className={paths.route && !shaking ? 'mint' : 'warn'}>
        {shaking ? t('Transit paused') : result}
      </strong>
      <label className="row end">
        {t('Destination')}
        <select
          aria-label={t('Destination')}
          value={destination}
          onChange={(e) => {
            const target = e.target.value as typeof destination

            if (home) {
              void ops?.edit(site, {
                gathering: target === 'auto' ? 'Pick a place' : target
              })
            } else {
              ops?.select({ destination: target })
            }
          }}
        >
          {['auto', 'west', 'east'].map((k) => (
            <option key={k} value={k}>
              {t(k)}
            </option>
          ))}
        </select>
      </label>
    </>
  )
}

export function City() {
  const ops = useOps()

  return (
    <Panel
      name="city"
      action={
        <>
          <BuildingSelector />
          <div className="end">
            <Variant />
          </div>
        </>
      }
      foot={<Path />}
    >
      <div id="pins" />
      <Status />
      <div className="camera">
        <Tool icon="zoom" label="Zoom in" run={() => ops?.camera('near')} />
        <Tool icon="out" label="Zoom out" run={() => ops?.camera('far')} />
        <Tool
          icon="reset"
          label="Reset view"
          run={() => ops?.camera('reset')}
        />
      </div>
      <div className="hint">
        {t('Rotate by dragging. Use the wheel to zoom.')}
      </div>
    </Panel>
  )
}

export function Orbital() {
  const { network: n } = useSummary()

  return (
    <Panel
      name="orbital"
      action={
        <>
          <span className="end dim">{t('Slide to compare')}</span>
          <Receipt />
        </>
      }
      foot={
        <>
          <span>
            {t(n.image ? 'Received' : 'Archived')}{' '}
            <b>{stamp(n.scene.delivery)}</b>
          </span>
          <span className="end">
            {t('Scene age')} <b className="gold">{n.age} s</b>
          </span>
        </>
      }
    >
      {n.inFlight && <small className="inflight">{t('Receiving')}</small>}
    </Panel>
  )
}

export function Floor() {
  const choice = useChoice(),
    ops = useOps()
  const { paths, shaking } = useSummary()
  const s = sites[choice.site]
  const unavailable = paths.blocked.every(Boolean)
    ? 'Stairs closed'
    : 'No street connection'
  const exit = paths.route?.exit ? 'East exit' : 'West exit'
  const message = paths.route ? exit : unavailable

  return (
    <Panel
      name="floor"
      action={
        <>
          <span className="dim">
            {s.id} - {t(s.name)}
          </span>
          <select
            className="end"
            aria-label={t('Floor')}
            value={choice.floor}
            onChange={(e) => ops?.select({ floor: Number(e.target.value) })}
          >
            {Array.from({ length: s.levels }, (_, i) => (
              <option key={i} value={i + 1}>
                {i + 1}F
              </option>
            ))}
          </select>
        </>
      }
      foot={
        <>
          <span>
            {t('Room')}{' '}
            <b>
              {choice.floor}0{choice.room + 1}
            </b>
          </span>
          <span className="dim">{t('Choose a room')}</span>
          <b className={'end ' + (paths.route && !shaking ? 'mint' : 'warn')}>
            {t(shaking ? 'Transit paused' : message)}
          </b>
        </>
      }
    />
  )
}

export function CrossSection() {
  const s = sites[useChoice().site],
    { stage } = useSummary()
  const delta = shift(s.x, s.y, stage)

  return (
    <Panel
      name="section"
      action={
        <span className="end dim">
          {s.id} - {t(s.name)}
        </span>
      }
      foot={
        <>
          <span className="gold">━ {t('Before')}</span>
          <span className="mint">━ {t('Terrain')}</span>
          <span className="end">
            {t('Difference')}{' '}
            <b>
              {delta > 0 ? '+' : ''}
              {delta.toFixed(2)} m
            </b>
          </span>
        </>
      }
    />
  )
}

export function Response() {
  const { basePeak, retroPeak } = useSummary()

  return (
    <Panel
      name="response"
      action={<span className="end dim">{t('Relative motion')} (mm)</span>}
      foot={
        <>
          <span className="gold">
            {t('Original peak')} <b>{basePeak.toFixed(1)}</b>
          </span>
          <span className="mint">
            {t('Retrofit peak')} <b>{retroPeak.toFixed(1)}</b>
          </span>
          <span className="dim end">{t('Drag to rewind')}</span>
        </>
      }
    />
  )
}

export function Relay() {
  const { network: n } = useSummary(),
    ops = useOps(),
    { terminal } = useChoice()

  return (
    <Panel
      name="relay"
      action={
        <>
          <span className={n.linked || n.ground ? 'mint' : 'warn'}>
            {t(n.state)}
          </span>
          <button
            className="end toggleLink"
            aria-pressed={terminal}
            aria-label={t('Terminal')}
            onClick={() => ops?.select({ terminal: !terminal })}
          >
            {t('Terminal')}
            <i />
          </button>
        </>
      }
      foot={
        <>
          <span>
            {t('Ground camera')}{' '}
            <b className={n.ground ? 'mint' : 'warn'}>
              {t(n.ground ? 'Online' : 'Lost')}
            </b>
          </span>
          <span>
            {t('Queued')} <b>{n.queued}</b>
          </span>
          <span className="end">
            {t('Last sensor sample')} <b>{stamp(n.received)}</b>
          </span>
        </>
      }
    />
  )
}
