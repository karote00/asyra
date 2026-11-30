import { useEffect, useRef, useState } from 'react'
import {
  stations,
  initialSession,
  advance,
  actuate,
  aim,
  equip,
  poseArm,
  armLimits,
  legLimits,
  stride,
  type ArmJoint,
  type LegJoint,
  type Session
} from '../domain/harvester-session'
import { createHarvesterView } from '../engine/harvester-view'
import { Dial } from './arm-bench'
import { LanguageSelector, useTranslation } from './i18n/locale'
import './arm-bench.css'
import './harvester.css'

function fruitState(fruit: Session['fruit']) {
  if (fruit.placed) {
    return 'placed'
  }

  if (fruit.cut) {
    return fruit.holder === null ? 'dropped' : 'severed'
  }

  return fruit.holder === null ? 'attached' : 'held'
}

export function Harvester() {
  const { t } = useTranslation(),
    host = useRef<HTMLDivElement>(null),
    view = useRef<ReturnType<typeof createHarvesterView> | null>(null)
  const [s, setSession] = useState(initialSession),
    [direction, drive] = useState(0),
    [mode, setMode] = useState<'arm' | 'leg'>('arm'),
    [index, select] = useState(0),
    [detail, setDetail] = useState(false),
    [status, setStatus] = useState<'ready' | 'loading' | 'error'>('loading'),
    [out, setOut] = useState(false)
  const current = useRef(s)

  useEffect(() => {
    if (!host.current) {
      return
    }

    try {
      view.current = createHarvesterView(
        host.current,
        () => {
          view.current?.update(current.current)
          setStatus('ready')
        },
        () => setStatus('error')
      )
    } catch {
      setStatus('error')
    }

    return () => {
      view.current?.dispose()
      view.current = null
    }
  }, [])

  function update(fn: (state: Session) => void) {
    const next = structuredClone(current.current)

    fn(next)
    current.current = next
    setSession(next)
    view.current?.update(next)
  }

  useEffect(() => {
    if (!direction) {
      return
    }

    let id = 0,
      previous = performance.now()

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - previous) / 1000)

      previous = now
      update((next) => advance(next, dt * direction * 0.65))
      id = requestAnimationFrame(tick)
    }

    id = requestAnimationFrame(tick)

    const stop = () => drive(0)

    window.addEventListener('blur', stop)

    return () => {
      cancelAnimationFrame(id)
      window.removeEventListener('blur', stop)
    }
  }, [direction])
  const arm = s.arms[index],
    leg = s.legs[index],
    f = s.fruit
  const locked = direction !== 0

  function alignment(tray: boolean) {
    update((n) => setOut(!aim(n, index, tray)))
  }

  return (
    <div className="bench harvester">
      <header>
        <a href="./">← {t('bench.return')}</a>
        <LanguageSelector />
      </header>
      <main>
        <div className="bench-heading">
          <div>
            <p>{t('app.brand')}</p>
            <h1>{t('machine.demo')}</h1>
          </div>
          <span>{t('machine.fixture')}</span>
        </div>
        <div className="bench-body">
          <section className="bench-stage">
            <div className="bench-canvas" ref={host} />
            <button
              className="bench-view-label"
              disabled={status !== 'ready'}
              onClick={() => {
                view.current?.focus(!detail)
                setDetail(!detail)
              }}
            >
              {t(detail ? 'bench.fullView' : 'machine.crop')}
            </button>
            <div className="bench-caption" role="status">
              {t('machine.distance')} <b>{(s.phase * stride).toFixed(2)} m</b>{' '}
              {t(`machine.${fruitState(f)}`)}
            </div>
            {status !== 'ready' && (
              <div className="bench-status">{t(`bench.${status}`)}</div>
            )}
          </section>
          <fieldset className="bench-panel" disabled={status !== 'ready'}>
            <section>
              <h2>{t('machine.walk')}</h2>
              <div className="bench-actions">
                {(
                  [
                    ['reverse', -1],
                    ['stop', 0],
                    ['forward', 1]
                  ] as const
                ).map(([k, d]) => (
                  <button
                    aria-pressed={direction === d}
                    disabled={d !== 0 && f.holder !== null}
                    key={k}
                    onClick={() => drive(d)}
                  >
                    {t(`machine.${k}`)}
                  </button>
                ))}
              </div>
            </section>
            <section>
              <div className="machine-tabs">
                {(['arm', 'leg'] as const).map((k) => (
                  <button
                    key={k}
                    aria-pressed={k === mode}
                    onClick={() => setMode(k)}
                  >
                    {t(`machine.${k}`)}
                  </button>
                ))}
              </div>
              <label className="machine-select">
                {t('machine.part')}{' '}
                <select
                  value={index}
                  onChange={(e) => {
                    select(+e.target.value)
                    setOut(false)
                  }}
                >
                  {stations.map((k, i) => (
                    <option key={k} value={i}>
                      {t(`machine.${k}`)}
                    </option>
                  ))}
                </select>
              </label>
              <fieldset
                disabled={
                  locked || (mode === 'arm' && f.holder === index && !f.cut)
                }
              >
                {mode === 'leg'
                  ? (Object.keys(legLimits) as LegJoint[]).map((k) => (
                      <Dial
                        key={k}
                        label={t(`machine.${k}`)}
                        unit="°"
                        value={Math.round(leg[k])}
                        min={k === 'knee' ? 0 : -legLimits[k]}
                        max={legLimits[k]}
                        change={(v) =>
                          update((n) => {
                            n.legs[index][k] = v
                          })
                        }
                      />
                    ))
                  : (Object.keys(armLimits) as ArmJoint[]).map((k) => (
                      <Dial
                        key={k}
                        label={t(k === 'yaw' ? 'machine.yaw' : `bench.${k}`)}
                        unit="°"
                        value={Math.round(arm[k])}
                        min={-armLimits[k]}
                        max={armLimits[k]}
                        change={(v) => update((n) => poseArm(n, index, k, v))}
                      />
                    ))}
              </fieldset>
            </section>
            {mode === 'arm' && (
              <section>
                <h2>{t(`bench.${arm.tool}`)}</h2>
                <fieldset disabled={locked}>
                  {arm.tool === 'empty' ? (
                    <div className="bench-actions">
                      {(['gripper', 'shears'] as const).map((k) => (
                        <button
                          key={k}
                          onClick={() => update((n) => equip(n, index, k))}
                        >
                          {t(
                            k === 'gripper'
                              ? 'bench.installGripper'
                              : 'bench.installShears'
                          )}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <>
                      <Dial
                        label={t(
                          arm.tool === 'gripper'
                            ? 'bench.closeGrip'
                            : 'bench.closeBlade'
                        )}
                        unit="%"
                        value={arm.stroke}
                        min={0}
                        max={100}
                        change={(v) => update((n) => actuate(n, index, v))}
                      />
                      <div className="bench-actions">
                        <button
                          disabled={f.cut || f.holder === index}
                          onClick={() => alignment(false)}
                        >
                          {t('machine.aim')}
                        </button>
                        {f.cut && f.holder === index && (
                          <button onClick={() => alignment(true)}>
                            {t('machine.tray')}
                          </button>
                        )}
                        <button
                          className="bench-secondary"
                          disabled={f.holder === index}
                          onClick={() =>
                            update((n) => equip(n, index, 'empty'))
                          }
                        >
                          {t('bench.detach')}
                        </button>
                      </div>
                      {out && <p role="alert">{t('machine.reach')}</p>}
                    </>
                  )}
                </fieldset>
              </section>
            )}
            <section>
              <button
                className="bench-secondary"
                onClick={() => {
                  drive(0)
                  setOut(false)
                  update((n) => Object.assign(n, initialSession()))
                  setDetail(false)
                  view.current?.focus(false)
                }}
              >
                {t('machine.reset')}
              </button>
            </section>
          </fieldset>
        </div>
      </main>
    </div>
  )
}
