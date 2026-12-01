import { createPortal } from 'react-dom'
import type { HarvestContact } from '../engine/harvester-contact'
import type { MessageKey } from './i18n/messages'
import type { FarmRuntime } from '../runtime/bootstrap'
import type { HarvestMotion, HarvestStage } from '../engine/harvester-rehearsal'
import type { HarvestStation } from '../engine/harvester-field'
import { useEffect, useRef, useState } from 'react'
import {
  stations,
  initialSession,
  inBasket,
  advance,
  bendSupportedFruit,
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
  pedicel: 'machine.pedicelLimit',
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
      key={props.station.paired ? 'paired' : String(props.station.fixedStance)}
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
  const [busyArm, setBusyArm] = useState<number | null>(null)
  const [recovery, setRecovery] = useState<{
    arm: number
    phase: 'searching' | 'detour' | 'resumed' | 'exhausted'
  } | null>(null)
  const [leafState, setLeafState] = useState<{
    phase: 'seekingLeaf' | 'held' | 'restored' | 'returning' | 'unavailable'
    id: string
    offset: number
  } | null>(null)
  const [sequence, setSequence] = useState<{
    expected: Session
    remaining: HarvestMotion[]
    completed?: HarvestStage
  } | null>(null)
  const [planning, setPlanning] = useState(false)
  const heldLeaf = useRef<Parameters<Operation['flexLeaf']>[0] | null>(null)
  const leafAmount = useRef(0)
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
      view.current?.restoreLeaf()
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
    setRecovery(null)
    setLeafState(null)
  }

  function update(fn: (next: Session) => void) {
    const next = structuredClone(current.current)

    fn(next)
    const reason = view.current?.clearance.check(current.current, next)

    setBlocked(reason ?? null)
    if (reason) {
      drive(0)

      return false
    }

    if (busyArm === null) {
      clearIndication()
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

  const stanceLabel = station.fixedStance
    ? 'machine.stationary'
    : 'machine.walk'
  const sharedBusy = busyArm !== null
  const armLocked = locked || busyArm === index

  function fixedApproach(op: Operation, owner: number, support = false) {
    setBusyArm(owner)
    setLeafState(null)
    setOut(false)
    setBlocked(null)
    setRecovery(null)
    let baseline = current.current
    const directions = support
      ? op.clearance.supportDirections
      : op.clearance.directions
    let search = directions(baseline, owner)
    let retried = false

    function armPose(pose: Session) {
      const live = current.current
      const arms = live.arms.slice()

      arms[owner] = pose.arms[owner]

      return {
        ...live,
        arms,
        fruit: support && pose.fruit.holder === owner ? pose.fruit : live.fruit
      }
    }

    function retry() {
      baseline = current.current
      search = directions(baseline, owner)
      retried = true
      setRecovery({ arm: owner, phase: 'searching' })
      animation.current = requestAnimationFrame(step)
    }

    function advanceRoute(path: Session[], n: number) {
      if (n === path.length) {
        if (support) {
          op.focus(true)
        } else {
          op.showApproach(owner)
          setIndication('reached')
        }

        setDetail(true)
        setBusyArm(null)
        if (support) {
          setRecovery(null)
        } else if (retried) {
          setRecovery({ arm: owner, phase: 'resumed' })
        }

        return
      }

      const from = current.current
      const end = armPose(path[n])

      if (
        from.arms.some((arm, i) => i !== owner && arm !== baseline.arms[i]) &&
        op.clearance.check(from, end)
      ) {
        retry()

        return
      }

      let neighbors = from
      const beginning = performance.now()

      function tick(now: number) {
        if (
          neighbors !== current.current &&
          op.clearance.check(current.current, armPose(end))
        ) {
          retry()

          return
        }

        const t = Math.min(1, (now - beginning) / 550)

        commit(armPose(interpolateHarvestPose(from, end, t * t * (3 - 2 * t))))
        neighbors = current.current
        if (t === 1) {
          advanceRoute(path, n + 1)
        } else {
          animation.current = requestAnimationFrame(tick)
        }
      }

      animation.current = requestAnimationFrame(tick)
    }

    function step() {
      if (current.current !== baseline) {
        retry()

        return
      }

      const deadline = performance.now() + 10

      do {
        const next = search.next()

        if (next.done) {
          if (next.value.path) {
            if (retried) {
              setRecovery({ arm: owner, phase: 'detour' })
            }

            advanceRoute(next.value.path, 0)
          } else {
            const { contact } = next.value

            if (contact) {
              op.showApproach(owner, contact)
              setIndication(contact)
              setDetail(true)
            }

            setBlocked(contact?.layer ?? 'path')
            setRecovery({ arm: owner, phase: 'exhausted' })
            setBusyArm(null)
          }

          return
        }

        if (!retried) {
          retried = true
          setRecovery({ arm: owner, phase: 'searching' })
          break
        }
      } while (performance.now() < deadline)

      animation.current = requestAnimationFrame(step)
    }

    animation.current = requestAnimationFrame(step)
  }

  function operateLeaf(op: Operation) {
    const owner = index
    const start = current.current
    const held = heldLeaf.current

    if (!held) {
      clearIndication()
    }

    setRecovery(null)
    setBlocked(null)
    setBusyArm(owner)

    function flex(sweep: Parameters<Operation['flexLeaf']>[0], amount: number) {
      heldLeaf.current = sweep
      leafAmount.current = amount
      op.flexLeaf(sweep, amount)
    }

    function fail() {
      const active = heldLeaf.current

      if (active) {
        const fraction = Math.max(
          0,
          (leafAmount.current - active.touchFraction) /
            (1 - active.touchFraction)
        )

        setLeafState({
          phase: 'held',
          id: active.leaf.id,
          offset: active.offset.length() * fraction
        })

        return
      }

      setLeafState({ phase: 'unavailable', id: '', offset: 0 })
      setBusyArm(null)
    }

    function travel(
      from: Session,
      to: Session,
      progress: ((amount: number) => void) | undefined,
      finish: () => void
    ) {
      const beginning = performance.now()
      let accepted = 0

      const tick = (now: number) => {
        const t = Math.min(1, (now - beginning) / 700)
        const amount = t * t * (3 - 2 * t)
        const next = structuredClone(current.current)

        next.arms[owner] = interpolateHarvestPose(from, to, amount).arms[owner]
        progress?.(amount)
        if (op.clearance.check(current.current, next)) {
          progress?.(accepted)
          fail()

          return
        }

        accepted = amount
        commit(next)
        if (t === 1) {
          finish()
        } else {
          animation.current = requestAnimationFrame(tick)
        }
      }

      animation.current = requestAnimationFrame(tick)
    }

    if (held) {
      const before = leafAmount.current

      setLeafState({
        phase: 'returning',
        id: held.leaf.id,
        offset: held.offset.length()
      })
      travel(
        start,
        held.approach,
        (t) => flex(held, before * (1 - t)),
        () => {
          op.restoreLeaf()
          heldLeaf.current = null
          setBusyArm(null)
          setLeafState({ phase: 'restored', id: held.leaf.id, offset: 0 })
        }
      )

      return
    }

    setLeafState({ phase: 'seekingLeaf', id: '', offset: 0 })
    let baseline = start
    let search = op.clearance.leafDirections(start, owner)

    function seek() {
      if (baseline !== current.current) {
        baseline = current.current
        search = op.clearance.leafDirections(baseline, owner)
      }

      const next = search.next()

      if (!next.done) {
        animation.current = requestAnimationFrame(seek)

        return
      }

      const sweep = next.value

      if (!sweep) {
        fail()

        return
      }

      const waypoints = [...sweep.prepare, sweep.approach]

      function stageLeaf(n: number) {
        if (n < waypoints.length) {
          travel(current.current, waypoints[n], undefined, () =>
            stageLeaf(n + 1)
          )

          return
        }

        if (!sweep) {
          return
        }

        travel(
          sweep.approach,
          sweep.held,
          (t) => flex(sweep, t),
          () => {
            heldLeaf.current = sweep
            setDetail(true)
            setLeafState({
              phase: 'held',
              id: sweep.leaf.id,
              offset: sweep.offset.length()
            })
          }
        )
      }

      stageLeaf(0)
    }

    animation.current = requestAnimationFrame(seek)
  }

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

    if (inspecting && station.fixedStance) {
      fixedApproach(operation, index)

      return
    }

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

  function inspectHarvest() {
    const op = view.current

    if (!op) {
      return
    }

    clearIndication()
    setBlocked(null)
    setSequence(null)
    const start = current.current
    const search = op.clearance.rehearse(start)

    setMoving(true)
    setPlanning(true)

    function tick() {
      const next = search.next()

      if (!next.done) {
        animation.current = requestAnimationFrame(tick)

        return
      }

      setMoving(false)
      setPlanning(false)
      if (next.value.blocked) {
        setBlocked(next.value.blocked)
        const hit = next.value.collision

        if (hit) {
          op?.showApproach(hit.arm, hit.contact)
          setIndication(hit.contact)
          setDetail(true)
        }

        return
      }

      setSequence({ expected: start, remaining: next.value.stages })
    }

    animation.current = requestAnimationFrame(tick)
  }

  function operateStage() {
    if (!sequence || sequence.expected !== current.current) {
      return
    }

    const [next, ...remaining] = sequence.remaining

    if (!next) {
      return
    }

    select(
      ['stageBlade', 'sever', 'withdrawBlade'].includes(next.stage) ? 1 : 0
    )
    setMode('arm')
    play(next.path, () => {
      setSequence({
        expected: current.current,
        remaining,
        completed: next.stage
      })
      view.current?.focus(true)
      setDetail(true)
    })
  }

  function supportFruit() {
    const operation = view.current

    if (!operation) {
      return
    }

    clearIndication()
    fixedApproach(operation, index, true)
  }

  function flexFruit(mm: number | null) {
    const start = current.current
    const operation = view.current

    if (!operation || !start.fruit.supportPose) {
      return
    }

    const relative = start.fruit.bend?.tip ?? [0, 0, 0]
    const yaw = (start.fruit.supportPose.yaw * Math.PI) / 180
    const inward =
      mm === null
        ? 0
        : -relative[0] * Math.cos(yaw) + relative[2] * Math.sin(yaw) + mm / 1000
    const next = structuredClone(start)

    if (!bendSupportedFruit(next, index, inward)) {
      setBlocked('pedicel')

      return
    }

    const reason = operation.clearance.check(start, next)

    clearIndication()
    if (reason) {
      setBlocked(reason)

      return
    }

    play([next])
  }

  function releaseFruit(value: number) {
    const start = current.current

    const operation = view.current

    if (!operation) {
      return
    }

    const released = operation.clearance.toolStroke(start, index, value)

    if (
      sharedBusy &&
      (released.fruit.holder !== start.fruit.holder ||
        released.fruit.cut !== start.fruit.cut)
    ) {
      return
    }

    const reason = operation.clearance.check(start, released)

    setBlocked(reason)
    if (reason) {
      return
    }

    if (!sharedBusy) {
      clearIndication()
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
          {leafState && !part && (
            <div
              className="machine-leaf"
              role="status"
              data-phase={leafState.phase}
              data-leaf={leafState.id}
              data-offset={leafState.offset}
            >
              {t(`machine.leaf.${leafState.phase}`)}{' '}
              {leafState.id && (
                <small>
                  {leafState.id} - {(leafState.offset * 1000).toFixed(1)} mm
                </small>
              )}
              {leafState.id && <small>{t('machine.leaf.marker')}</small>}
            </div>
          )}
          {recovery && !part && (
            <div
              className="machine-recovery"
              role="status"
              data-phase={recovery.phase}
              data-arm={recovery.arm}
            >
              {t(`machine.${stations[recovery.arm]}`)} -{' '}
              {t(`machine.${recovery.phase}`)}
            </div>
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
              disabled={locked || sharedBusy || f.cut || f.holder !== null}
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
            <h2>{t(station.paired ? 'machine.paired' : stanceLabel)}</h2>
            <button
              className="bench-secondary"
              disabled={locked || sharedBusy || f.cut || f.holder !== null}
              onClick={() => runtime.setFixedStance(!station.fixedStance)}
            >
              {t(
                station.fixedStance
                  ? 'machine.mobileStation'
                  : 'machine.startFixed'
              )}
            </button>
            {!station.paired && (
              <button
                disabled={locked || sharedBusy || f.cut || f.holder !== null}
                onClick={() => runtime.setFixedStance(true, true)}
              >
                {t('machine.startPaired')}
              </button>
            )}
            {station.paired && (
              <div className="machine-harvest-stage" aria-live="polite">
                {planning && <span>{t('machine.checkingHarvest')}</span>}
                {sequence?.expected === s && sequence.completed && (
                  <span data-completed={sequence.completed}>
                    {t('machine.stageCompleted', {
                      stage: t(`machine.harvest.${sequence.completed}`)
                    })}
                  </span>
                )}
                {sequence?.expected === s && sequence.remaining.length > 0 ? (
                  <button
                    disabled={locked || sharedBusy}
                    onClick={operateStage}
                  >
                    {t(`machine.harvest.${sequence.remaining[0].stage}`)}
                  </button>
                ) : (
                  !f.cut &&
                  f.holder === null && (
                    <button
                      disabled={locked || sharedBusy}
                      onClick={inspectHarvest}
                    >
                      {t('machine.checkHarvest')}
                    </button>
                  )
                )}
              </div>
            )}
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
                armLocked || (mode === 'arm' && f.holder === index && !f.cut)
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
              {station.fixedStance && arm.tool === 'gripper' && (
                <button
                  disabled={
                    (sharedBusy &&
                      !(
                        heldLeaf.current?.arm === index &&
                        leafState?.phase === 'held'
                      )) ||
                    !!arm.stroke ||
                    f.cut ||
                    f.holder !== null ||
                    leafState?.phase === 'returning'
                  }
                  onClick={() => {
                    if (view.current) {
                      operateLeaf(view.current)
                    }
                  }}
                >
                  {t(
                    heldLeaf.current?.arm === index
                      ? 'machine.releaseLeaf'
                      : 'machine.sweepLeaf'
                  )}
                </button>
              )}
              <fieldset disabled={armLocked}>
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
                        disabled={
                          sharedBusy || !s.target || f.cut || f.holder === index
                        }
                        onClick={() => alignment(false)}
                      >
                        {t('machine.aim')}
                      </button>
                      {s.target?.pedicel &&
                        arm.tool === 'gripper' &&
                        !f.cut &&
                        f.holder === null && (
                          <button
                            disabled={sharedBusy || arm.stroke !== 0}
                            onClick={supportFruit}
                          >
                            {t('machine.supportFruit')}
                          </button>
                        )}
                      {s.target?.pedicel && f.holder === index && !f.cut && (
                        <>
                          <output>
                            {t('machine.bendDistance', {
                              mm: (
                                Math.hypot(...(f.bend?.tip ?? [0, 0, 0])) * 1000
                              ).toFixed(1)
                            })}
                          </output>
                          <button
                            disabled={sharedBusy}
                            onClick={() => flexFruit(1)}
                          >
                            {t('machine.tipIn')}
                          </button>
                          <button
                            disabled={sharedBusy}
                            onClick={() => flexFruit(-1)}
                          >
                            {t('machine.tipOut')}
                          </button>
                          <button
                            disabled={sharedBusy || !f.bend}
                            onClick={() => flexFruit(null)}
                          >
                            {t('machine.restoreStem')}
                          </button>
                        </>
                      )}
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
                setSequence(null)
                setPlanning(false)
                setBusyArm(null)
                heldLeaf.current = null
                view.current?.restoreLeaf()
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
