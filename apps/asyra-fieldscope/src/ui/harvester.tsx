import { DEFAULT_CONFIGURATION } from '../domain/farm-configuration'
import { SiteGeometry, type PreparedScene } from '../render-app/site-geometry'
import {
  buildSiteMeshes,
  INITIAL_VIEW,
  type ViewState
} from '../render-app/site-projection'
import {
  selectHarvestStation,
  type HarvestStation
} from '../engine/harvester-field'
import { useEffect, useMemo, useRef, useState } from 'react'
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
import { createHarvesterView, type ReviewPart } from '../engine/harvester-view'
import { Dial } from './arm-bench'
import { LanguageSelector, useTranslation } from './i18n/locale'
import './arm-bench.css'
import './harvester.css'

const references = {
  chassis: new URL(
    '../../../../docs/ai/apps/asyra-fieldscope/references/robot-components/01-chassis.png',
    import.meta.url
  ).href,
  arm: new URL(
    '../../../../docs/ai/apps/asyra-fieldscope/references/robot-components/02-three-link-arm.png',
    import.meta.url
  ).href,
  shears: new URL(
    '../../../../docs/ai/apps/asyra-fieldscope/references/robot-components/03-scissors.png',
    import.meta.url
  ).href,
  gripper: new URL(
    '../../../../docs/ai/apps/asyra-fieldscope/references/robot-components/04-enveloping-gripper.png',
    import.meta.url
  ).href,
  leg: new URL(
    '../../../../docs/ai/apps/asyra-fieldscope/references/robot-components/05-leg-and-foot.png',
    import.meta.url
  ).href
}

function fruitState(fruit: Session['fruit']) {
  if (fruit.placed) {
    return 'placed'
  }

  if (fruit.cut) {
    return fruit.holder === null ? 'dropped' : 'severed'
  }

  return fruit.holder === null ? 'attached' : 'held'
}

export function InitialHarvester() {
  const farm = useMemo(() => {
    const source = new SiteGeometry()

    return source.prepareScene(
      DEFAULT_CONFIGURATION,
      buildSiteMeshes(DEFAULT_CONFIGURATION, source)
    )
  }, [])

  const station = useMemo(
    () => selectHarvestStation(farm, DEFAULT_CONFIGURATION, INITIAL_VIEW),
    [farm]
  )

  return (
    <Harvester
      farm={farm}
      layers={INITIAL_VIEW}
      station={station}
      leave={() => location.assign('./')}
    />
  )
}

interface FieldProps {
  farm: PreparedScene
  layers: ViewState
  leave: () => void
}

export function Harvester(
  props: FieldProps & { station: HarvestStation | undefined }
) {
  const { t } = useTranslation()

  if (!props.station) {
    return (
      <main className="p-6">
        <a
          href="./"
          onClick={(event) => {
            event.preventDefault()
            props.leave()
          }}
        >
          ← {t('bench.return')}
        </a>
        <p role="status">{t('machine.noLane')}</p>
      </main>
    )
  }

  return <OperatingHarvester {...props} station={props.station} />
}

function OperatingHarvester({
  farm,
  layers,
  station,
  leave
}: FieldProps & { station: HarvestStation }) {
  const { t } = useTranslation(),
    host = useRef<HTMLDivElement>(null),
    view = useRef<ReturnType<typeof createHarvesterView> | null>(null)
  const [s, setSession] = useState(() => initialSession(station.target)),
    [direction, drive] = useState(0),
    [mode, setMode] = useState<'arm' | 'leg'>('arm'),
    [index, select] = useState(0),
    [detail, setDetail] = useState(false),
    [status, setStatus] = useState<'ready' | 'loading' | 'error'>('loading'),
    [out, setOut] = useState(false)
  const [part, setPart] = useState<ReviewPart | null>(null)
  const current = useRef(s)

  useEffect(() => {
    const canvasHost = host.current

    if (!canvasHost) {
      return
    }

    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        try {
          view.current = createHarvesterView(
            canvasHost,
            farm,
            layers,
            station,
            () => {
              view.current?.update(current.current)
              setStatus('ready')
            },
            () => setStatus('error')
          )
        } catch {
          setStatus('error')
        }
      })
    })

    return () => {
      cancelAnimationFrame(frame)
      view.current?.dispose()
      view.current = null
    }
  }, [farm, layers, station])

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
      const dt = Math.min(0.25, (now - previous) / 1000)

      previous = now
      update((next) => advance(next, dt * direction * 0.65, station.travel))
      const limit = direction > 0 ? station.travel.max : station.travel.min

      if (current.current.phase === limit / stride) {
        drive(0)

        return
      }

      id = requestAnimationFrame(tick)
    }

    id = requestAnimationFrame(tick)

    const stop = () => drive(0)

    window.addEventListener('blur', stop)

    return () => {
      cancelAnimationFrame(id)
      window.removeEventListener('blur', stop)
    }
  }, [direction, station])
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
        <a
          href="./"
          onClick={(e) => {
            e.preventDefault()
            leave()
          }}
        >
          ← {t('bench.return')}
        </a>
        <LanguageSelector />
      </header>
      <main>
        <div className="bench-heading">
          <div>
            <p>{t('machine.soilLane', { bay: station.bay + 1 })}</p>
            <h1>{t('machine.demo')}</h1>
          </div>
          <span>
            {station.selected
              ? `${t('machine.fixture')} - ${station.selected.id}`
              : t('machine.noFruit')}
          </span>
        </div>
        <div className="bench-body">
          <section className="bench-stage">
            <div className="bench-canvas" ref={host} />
            <button
              className="bench-view-label"
              disabled={status !== 'ready'}
              onClick={() => {
                setPart(null)
                view.current?.focus(!detail && !part)
                setDetail(!detail && !part)
              }}
            >
              {t(detail || part ? 'machine.fullView' : 'machine.crop')}
            </button>
            {part && (
              <figure className="machine-reference">
                <img src={references[part]} alt={t('machine.reference')} />
                <figcaption>{t('machine.reference')}</figcaption>
              </figure>
            )}
            <div className="bench-caption" role="status">
              {t('machine.distance')} <b>{(s.phase * stride).toFixed(2)} m</b>{' '}
              {station.target
                ? t(`machine.${fruitState(f)}`)
                : t('machine.noFruit')}
            </div>
            {status !== 'ready' && (
              <div className="bench-status">{t(`bench.${status}`)}</div>
            )}
          </section>
          <fieldset className="bench-panel" disabled={status !== 'ready'}>
            <section>
              <label className="machine-select">
                {t('machine.inspect')}
                <select
                  value={part ?? ''}
                  onChange={(e) => {
                    const next = e.target.value as ReviewPart | ''

                    drive(0)
                    setPart(next || null)
                    setDetail(false)
                    if (next) {
                      view.current?.inspect(next)
                    } else {
                      view.current?.focus(false)
                    }
                  }}
                >
                  <option value="">{t('machine.fullView')}</option>
                  {(Object.keys(references) as ReviewPart[]).map((k) => (
                    <option key={k} value={k}>
                      {t(`machine.part.${k}`)}
                    </option>
                  ))}
                </select>
              </label>
            </section>
            <fieldset disabled={!!part}>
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
                            disabled={!s.target || f.cut || f.holder === index}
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
                    setPart(null)
                    drive(0)
                    setOut(false)
                    update((n) =>
                      Object.assign(n, initialSession(station.target))
                    )
                    setDetail(false)
                    view.current?.focus(false)
                  }}
                >
                  {t('machine.reset')}
                </button>
              </section>
            </fieldset>
          </fieldset>
        </div>
      </main>
    </div>
  )
}
