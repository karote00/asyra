import { createPortal } from 'react-dom'
import type { HarvestContact } from '../engine/harvester-contact'
import type { MessageKey } from './i18n/messages'
import type { FarmRuntime } from '../runtime/bootstrap'
import type { HarvestStation } from '../engine/harvester-field'
import { useEffect, useRef, useState } from 'react'
import {
  stations,
  initialSession,
  inBasket,
  advance,
  actuate,
  equip,
  poseArm,
  armLimits,
  legLimits,
  stride,
  type ArmJoint,
  type LegJoint,
  type Session
} from '../domain/harvester-session'
import { interpolateHarvestPose } from '../engine/harvester-clearance'
import { inspectPart, type ReviewPart } from '../engine/harvester-view'
import { Dial } from './arm-bench'
import { useTranslation } from './i18n/locale'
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

const obstacleLabels = {
  basket: 'machine.basket',
  arm: 'machine.arm',
  chassis: 'machine.part.chassis',
  path: 'machine.path',
  withdraw: 'machine.withdraw'
} as const

function obstacleMessage(key: string) {
  return (
    obstacleLabels[key as keyof typeof obstacleLabels] ??
    (`layer.${key}` as MessageKey)
  )
}

const movingParts: Record<string, MessageKey> = {
  Shoulder: 'bench.shoulder',
  Elbow: 'bench.elbow',
  Forearm: 'bench.forearm',
  Wrist_roll: 'bench.wrist',
  Gripper: 'bench.gripper',
  Blade_pivot: 'bench.shears',
  Detachable_shears: 'bench.shears'
}
const cropParts: Record<string, MessageKey> = {
  stems: 'machine.stems',
  foliage: 'machine.foliage',
  veins: 'machine.foliage',
  green: 'machine.cropFruit',
  turning: 'machine.cropFruit',
  ripe: 'machine.cropFruit',
  flowers: 'machine.flowers'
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

type Operation = Awaited<ReturnType<FarmRuntime['operate']>>
interface FieldProps {
  runtime: FarmRuntime
  stage: HTMLDivElement
}

export function Harvester(
  props: FieldProps & { station: HarvestStation | undefined }
) {
  const { t } = useTranslation()

  return props.station ? (
    <OperatingHarvester
      key={String(props.station.fixedStance)}
      {...props}
      station={props.station}
    />
  ) : (
    <p>{t('machine.noLane')}</p>
  )
}

function OperatingHarvester({
  runtime,
  stage,
  station
}: FieldProps & { station: HarvestStation }) {
  const { t } = useTranslation()
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<Operation | null>(null)
  const [s, setSession] = useState(() => initialSession(station.target)),
    [direction, drive] = useState(0),
    [mode, setMode] = useState<'arm' | 'leg'>('arm'),
    [index, select] = useState(0),
    [detail, setDetail] = useState(false),
    [status, setStatus] = useState<'ready' | 'loading' | 'error'>('loading'),
    [out, setOut] = useState(false),
    [blocked, setBlocked] = useState<string | null>(null),
    [moving, setMoving] = useState(false)
  const [indication, setIndication] = useState<
    HarvestContact | 'reached' | null
  >(null)
  const [part, setPart] = useState<ReviewPart | null>(null)
  const current = useRef(s)
  const animation = useRef(0)

  useEffect(() => {
    let active = true

    setStatus('loading')
    void runtime
      .operate()
      .then((op) => {
        if (active) {
          view.current = op
          current.current = op.getSession()
          setSession(current.current)
          setStatus('ready')
        }
      })
      .catch(() => {
        if (active) {
          if (active) {
            setStatus('error')
          }
        }
      })

    return () => {
      active = false
      cancelAnimationFrame(animation.current)
      view.current?.clearIndicator()
      view.current = null
    }
  }, [runtime, station])

  useEffect(() => {
    const source = part && view.current?.specimens.get(part)

    if (part && source && host.current) {
      return inspectPart(host.current, part, source)
    }
  }, [part])

  function commit(next: Session) {
    current.current = next
    setSession(next)
    view.current?.update(next)
  }

  function clearIndication() {
    view.current?.clearIndicator()
    setIndication(null)
  }

  function update(fn: (next: Session) => void) {
    clearIndication()
    const next = structuredClone(current.current)

    fn(next)
    const reason = view.current?.clearance.check(current.current, next)

    setBlocked(reason ?? null)
    if (reason) {
      drive(0)

      return false
    }

    commit(next)

    return true
  }

  function play(path: Session[], arrived?: () => void) {
    setMoving(true)
    setBlocked(null)

    const run = (n: number) => {
      if (n === path.length) {
        setMoving(false)
        arrived?.()

        return
      }

      const start = current.current
      const end = path[n]
      const beginning = performance.now()

      const tick = (now: number) => {
        const t = Math.min(1, (now - beginning) / 550)

        commit(interpolateHarvestPose(start, end, t * t * (3 - 2 * t)))
        if (t === 1) {
          run(n + 1)
        } else {
          animation.current = requestAnimationFrame(tick)
        }
      }

      animation.current = requestAnimationFrame(tick)
    }

    run(0)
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
      if (
        !update((next) => advance(next, dt * direction * 0.65, station.travel))
      ) {
        return
      }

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
  const selected = view.current?.getTarget().selected ?? station.selected
  const arm = s.arms[index],
    leg = s.legs[index],
    f = s.fruit
  const locked = direction !== 0 || moving

  function alignment(tray: boolean) {
    const operation = view.current

    if (!operation) {
      return
    }

    const start = current.current

    clearIndication()
    const inspecting =
      !tray &&
      arm.tool === 'gripper' &&
      (arm.stroke === 0 || station.fixedStance) &&
      f.holder === null &&
      !f.cut
    const result = inspecting
      ? operation.clearance.approach(start, index, station.fixedStance)
      : undefined
    const path = result
      ? result.path
      : operation.clearance.plan(start, index, tray)

    setOut(!path)
    if (path) {
      if (tray) {
        operation.focus(false)
        setDetail(false)
      }

      play(
        path,
        inspecting && station.fixedStance
          ? () => {
              operation.showApproach(index)
              setIndication('reached')
              setDetail(true)
            }
          : undefined
      )
    } else {
      const contact = result?.contact

      if (contact) {
        operation.showApproach(index, contact)
        setIndication(contact)
        setDetail(true)
      }

      setBlocked(contact?.layer ?? 'path')
    }
  }

  function releaseFruit(value: number) {
    clearIndication()
    const start = current.current

    const released = structuredClone(start)

    actuate(released, index, value)
    const operation = view.current

    if (!operation) {
      return
    }

    const reason = operation.clearance.check(start, released)

    setBlocked(reason)
    if (reason) {
      return
    }

    if (start.fruit.holder === index && released.fruit.placed) {
      const retreat = operation.clearance.park(released, index)

      operation.update(start)
      play([released, ...(retreat ?? [])])
      if (!retreat) {
        setBlocked('withdraw')
      }

      return
    }

    commit(released)
  }

  return (
    <>
      {createPortal(
        <>
          {part && <div className="machine-specimen" ref={host} />}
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
          {indication && !part && (
            <div
              className="machine-indication"
              role={indication === 'reached' ? 'status' : 'alert'}
              data-target={selected?.id}
              data-kind={indication === 'reached' ? 'reached' : 'contact'}
              data-source={
                indication === 'reached' ? undefined : indication.source
              }
              data-triangle={
                indication === 'reached' ? undefined : indication.triangleIndex
              }
            >
              <strong>
                {t(
                  indication === 'reached'
                    ? 'machine.approached'
                    : 'machine.predictedContact'
                )}
              </strong>
              {indication !== 'reached' && (
                <span>
                  {t('machine.contactPair', {
                    part: indication.part.startsWith('Finger-')
                      ? t('machine.finger', {
                          n: Number(indication.part.slice(7)) + 1
                        })
                      : t(movingParts[indication.part] ?? 'machine.arm'),
                    obstacle: t(
                      cropParts[indication.component ?? ''] ??
                        obstacleMessage(indication.layer)
                    )
                  })}
                </span>
              )}
              <small>{selected?.id}</small>
            </div>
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
        </>,
        stage
      )}
      <fieldset className="bench-panel" disabled={status !== 'ready'}>
        {blocked && !indication && (
          <p role="alert" className="machine-blocked">
            {t('machine.obstruction', {
              obstacle: t(obstacleMessage(blocked))
            })}
          </p>
        )}
        <section>
          <label className="machine-select">
            {t('machine.target')}
            <select
              aria-label={t('machine.target')}
              value={selected?.id ?? ''}
              disabled={locked || f.cut || f.holder !== null}
              onChange={(event) => {
                const next = view.current?.chooseFruit(event.target.value)

                if (next) {
                  clearIndication()
                  commit(next)
                  setBlocked(null)
                  setOut(false)
                  if (detail) {
                    view.current?.focus(true)
                  }
                }
              }}
            >
              {view.current?.candidates.map((candidate) => (
                <option
                  key={candidate.selected.id}
                  value={candidate.selected.id}
                >
                  {candidate.selected.id}
                </option>
              ))}
            </select>
          </label>
          {selected ? (
            <p>
              {t('machine.fixture')} - {selected.id}
            </p>
          ) : (
            t('machine.noFruit')
          )}
        </section>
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
                if (!next) {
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
            <h2>
              {t(station.fixedStance ? 'machine.stationary' : 'machine.walk')}
            </h2>
            <button
              className="bench-secondary"
              disabled={locked || f.cut || f.holder !== null}
              onClick={() => runtime.setFixedStance(!station.fixedStance)}
            >
              {t(
                station.fixedStance
                  ? 'machine.mobileStation'
                  : 'machine.startFixed'
              )}
            </button>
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
                  disabled={
                    station.fixedStance ||
                    moving ||
                    (d !== 0 && f.holder !== null)
                  }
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
                  disabled={station.fixedStance && k === 'leg'}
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
                  clearIndication()
                  setBlocked(null)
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
                      change={releaseFruit}
                    />
                    <div className="bench-actions">
                      <button
                        disabled={!s.target || f.cut || f.holder === index}
                        onClick={() => alignment(false)}
                      >
                        {t('machine.aim')}
                      </button>
                      {f.cut &&
                        f.holder === index &&
                        !inBasket(s, f.position) && (
                          <button onClick={() => alignment(true)}>
                            {t('machine.tray')}
                          </button>
                        )}
                      {f.holder === index &&
                        f.cut &&
                        inBasket(s, f.position) && (
                          <button onClick={() => releaseFruit(0)}>
                            {t('machine.release')}
                          </button>
                        )}
                      <button
                        className="bench-secondary"
                        disabled={f.holder !== null}
                        onClick={() => update((n) => equip(n, index, 'empty'))}
                      >
                        {t('bench.detach')}
                      </button>
                    </div>
                    {out && !blocked && (
                      <p role="alert">{t('machine.reach')}</p>
                    )}
                  </>
                )}
              </fieldset>
            </section>
          )}
          <section>
            <button
              className="bench-secondary"
              onClick={() => {
                clearIndication()
                cancelAnimationFrame(animation.current)
                setMoving(false)
                setPart(null)
                drive(0)
                setOut(false)
                setBlocked(null)
                commit(
                  initialSession(
                    view.current?.getTarget().target ?? station.target
                  )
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
    </>
  )
}
