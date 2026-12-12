import { createPortal } from 'react-dom'
import type { HarvestContact } from '../engine/harvester-contact'
import type { MessageKey } from './i18n/messages'
import type { FarmRuntime } from '../runtime/bootstrap'
import {
  harvestStages,
  type HarvestMotion,
  type HarvestStage
} from '../engine/harvester-rehearsal'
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
import {
  interpolateHarvestPose,
  sampleHarvestPath
} from '../engine/harvester-clearance'
import { inspectPart, type ReviewPart } from '../engine/harvester-view'
import { Dial } from './arm-bench'
import { useTranslation } from './i18n/locale'
import './arm-bench.css'
import { RunStart, RunPanel } from './continuous-harvest'
import { movingParts, cropParts } from './harvest-labels'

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

function fruitState(fruit: Session['fruit']) {
  if (fruit.settling) {
    return 'settling'
  }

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

export function Harvester({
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
    running?: HarvestStage
    completed?: HarvestStage
  } | null>(null)
  const [planning, setPlanning] = useState<HarvestStage | 'starting' | null>(
    null
  )
  const stopVerification = useRef<(() => void) | null>(null)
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
      stopVerification.current?.()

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
    setBlocked(null)
    if (!path.length) {
      setMoving(false)
      arrived?.()

      return
    }

    setMoving(true)
    const start = current.current
    const beginning = performance.now()

    const tick = (now: number) => {
      const { pose, done } = sampleHarvestPath(start, path, now - beginning)

      commit(pose)
      if (done) {
        setMoving(false)
        arrived?.()
      } else {
        animation.current = requestAnimationFrame(tick)
      }
    }

    animation.current = requestAnimationFrame(tick)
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
          if (!station.paired) {
            op.focus(true)
          }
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
      if (tray && !station.paired) {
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

    if (!op || stopVerification.current) {
      return
    }

    clearIndication()
    setBlocked(null)
    setSequence(null)
    const start = current.current
    const search = op.clearance.rehearse(start)
    const work = new MessageChannel()
    let frame: number

    function stop() {
      cancelAnimationFrame(frame)
      work.port1.onmessage = null
      work.port1.close()
      work.port2.close()
      stopVerification.current = null
    }

    stopVerification.current = stop
    setMoving(true)
    setPlanning('starting')

    function tick() {
      const next = search.next()

      if (!next.done) {
        setPlanning(next.value)
        work.port2.postMessage(null)

        return
      }

      setMoving(false)
      stop()
      setPlanning(null)
      if (next.value.blocked) {
        setBlocked(next.value.blocked)
        const hit = next.value.collision

        if (hit) {
          op?.showApproach(hit.arm, hit.contact)
          setIndication(hit.contact)
        }

        return
      }

      setSequence({ expected: start, remaining: next.value.stages })
    }

    // Paint feedback first. Subsequent bounded slices yield to input without waiting
    // for the software renderer to produce another greenhouse frame.
    work.port1.onmessage = tick
    frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(tick)
    })
  }

  function cancelVerification() {
    stopVerification.current?.()
    setPlanning(null)
    setMoving(false)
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
    setSequence({ ...sequence, running: next.stage })
    play(next.path, () => {
      setSequence({
        expected: current.current,
        remaining,
        completed: next.stage
      })
    })
  }

  function supportFruit(owner: number) {
    const operation = view.current

    if (!operation) {
      return
    }

    clearIndication()
    fixedApproach(operation, owner, true)
  }

  function flexFruit(mm: number | null, owner: number) {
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

    if (!bendSupportedFruit(next, owner, inward)) {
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

  function releaseFruit(value: number, owner = index) {
    const start = current.current

    const operation = view.current

    if (!operation) {
      return
    }

    const released = operation.clearance.toolStroke(start, owner, value)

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

    if (start.fruit.holder === owner && released.fruit.placed) {
      const retreat = operation.clearance.park(released, owner)

      operation.update(start)
      play([released, ...(retreat ?? [])])
      if (!retreat) {
        setBlocked('withdraw')
      }

      return
    }

    commit(released)
  }

  function resetSession() {
    clearIndication()
    cancelAnimationFrame(animation.current)
    setMoving(false)
    setSequence(null)
    cancelVerification()
    setBusyArm(null)
    heldLeaf.current = null
    view.current?.restoreLeaf()
    setPart(null)
    drive(0)
    setOut(false)
    setBlocked(null)
    commit(initialSession(view.current?.getTarget().target ?? station.target))
    setDetail(false)
    if (!station.paired) {
      view.current?.focus(false)
    }
  }

  const bendGuide = station.fixedStance && !station.paired
  const gripper =
    f.holder ?? s.arms.findIndex((mounted) => mounted.tool === 'gripper')
  const stationLocked =
    !!part || locked || sharedBusy || f.cut || f.holder !== null
  const nextMotion =
    sequence?.expected === s ? sequence.remaining[0] : undefined
  const guideTitle = bendGuide ? 'machine.bendTitle' : 'machine.titleGuide'
  const restart =
    !sequence?.running && !nextMotion && (f.cut || f.holder !== null)
  const motionStage = nextMotion?.stage ?? sequence?.running

  function harvestInstruction() {
    if (planning) {
      return t('machine.checkingHarvest')
    }

    if (sequence?.running) {
      return t('machine.acting', {
        stage: t(`machine.harvest.${sequence.running}`)
      })
    }

    if (f.placed) {
      return t('machine.finish')
    }

    if (nextMotion) {
      return t('machine.stepNumber', {
        step: harvestStages.indexOf(nextMotion.stage) + 1,
        total: harvestStages.length
      })
    }

    if (restart) {
      return t('machine.manualChanged')
    }

    if (blocked) {
      return t('machine.blockedHint')
    }

    return t(selected ? 'machine.routeHint' : 'machine.noFruit')
  }

  function bendInstruction() {
    if (!selected) {
      return t('machine.noFruit')
    }

    if (f.cut) {
      return t('machine.manualChanged')
    }

    if (f.holder !== null) {
      return t('machine.bendHeld')
    }

    if (gripper < 0 || s.arms[gripper].stroke !== 0) {
      return t('machine.noSupport')
    }

    if (sharedBusy) {
      return t('machine.workingSupport')
    }

    return t(blocked ? 'machine.blockedHint' : 'machine.bendHint')
  }

  const targetControl = (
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
            setSequence(null)
            commit(next)
            setBlocked(null)
            setOut(false)
            if (detail && !station.paired) {
              view.current?.focus(true)
            }
          }
        }}
      >
        {view.current?.candidates.map((candidate, i) => (
          <option key={candidate.selected.id} value={candidate.selected.id}>
            {t('machine.fruitNumber', { n: i + 1 })}
          </option>
        ))}
      </select>
    </label>
  )

  function stemControls(owner: number) {
    if (owner < 0 || !s.target?.pedicel || f.cut) {
      return null
    }

    if (f.holder === null) {
      return (
        <button
          disabled={locked || sharedBusy || s.arms[owner].stroke !== 0}
          onClick={() => supportFruit(owner)}
        >
          {t('machine.supportFruit')}
        </button>
      )
    }

    if (f.holder !== owner) {
      return null
    }

    return (
      <>
        <output>
          {t('machine.bendDistance', {
            mm: (Math.hypot(...(f.bend?.tip ?? [0, 0, 0])) * 1000).toFixed(1)
          })}
        </output>
        <div className="bench-actions">
          <button
            disabled={locked || sharedBusy}
            onClick={() => flexFruit(1, owner)}
          >
            {t('machine.tipIn')}
          </button>
          <button
            disabled={locked || sharedBusy}
            onClick={() => flexFruit(-1, owner)}
          >
            {t('machine.tipOut')}
          </button>
        </div>
        <button
          className="bench-secondary"
          disabled={locked || sharedBusy || !f.bend}
          onClick={() => flexFruit(null, owner)}
        >
          {t('machine.restoreStem')}
        </button>
        {bendGuide && (
          <button
            className="bench-secondary"
            disabled={locked || sharedBusy || !!f.bend}
            onClick={() => releaseFruit(0, owner)}
          >
            {t('machine.openSupport')}
          </button>
        )}
      </>
    )
  }

  const operation = view.current

  if (status === 'ready' && operation?.run) {
    return (
      <RunPanel
        run={operation.run}
        operation={operation}
        runtime={runtime}
        stage={stage}
      />
    )
  }

  return (
    <>
      {createPortal(
        <>
          {part && <div className="machine-specimen" ref={host} />}
          {station.paired ? (
            <div
              className="machine-camera-views"
              role="group"
              aria-label={t('machine.cameraControls')}
            >
              <button
                disabled={status !== 'ready'}
                onClick={() => {
                  setPart(null)
                  view.current?.focus(false)
                }}
              >
                {t('machine.fullView')}
              </button>
              <button
                disabled={status !== 'ready'}
                onClick={() => {
                  setPart(null)
                  view.current?.focusArms()
                }}
              >
                {t('machine.viewArms')}
              </button>
              <button
                disabled={status !== 'ready'}
                onClick={() => {
                  setPart(null)
                  view.current?.focus(true)
                }}
              >
                {t('machine.viewFruit')}
              </button>
            </div>
          ) : (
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
          )}
          {planning && (
            <div className="machine-verification" role="status">
              <span className="machine-spinner" aria-hidden="true" />
              <div>
                <strong>{t('machine.verifying')}</strong>
                <p>
                  {planning === 'starting'
                    ? t('machine.checkingHarvest')
                    : t('machine.checkStage', {
                        stage: t(`machine.harvest.${planning}`)
                      })}
                </p>
              </div>
            </div>
          )}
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
              {station.paired && indication !== 'reached' && (
                <button onClick={() => view.current?.focusContact(indication)}>
                  {t('machine.viewContact')}
                </button>
              )}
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

        <section className="machine-guide">
          <h2>{t(station.paired ? 'machine.paired' : guideTitle)}</h2>
          <fieldset disabled={!!part} className="machine-guide-content">
            {!station.fixedStance ? (
              <>
                <RunStart
                  runtime={runtime}
                  disabled={stationLocked || !station.target}
                />
                <p>{t('machine.introGuide')}</p>
                <button
                  className="bench-secondary"
                  disabled={stationLocked}
                  onClick={() => runtime.setFixedStance(true, true)}
                >
                  {t('machine.startPaired')}
                </button>
                <button
                  className="bench-secondary"
                  disabled={stationLocked}
                  onClick={() => runtime.setFixedStance(true)}
                >
                  {t('machine.startFixed')}
                </button>
              </>
            ) : (
              <>
                {targetControl}
                {station.paired ? (
                  <div className="machine-harvest-stage" aria-live="polite">
                    <p>{harvestInstruction()}</p>
                    {planning && (
                      <progress
                        aria-label={t('machine.verification')}
                        max={harvestStages.length}
                        value={
                          planning === 'starting'
                            ? 0
                            : harvestStages.indexOf(planning)
                        }
                      />
                    )}
                    {sequence?.expected === s && sequence.completed && (
                      <small data-completed={sequence.completed}>
                        {t('machine.stageCompleted', {
                          stage: t(`machine.harvest.${sequence.completed}`)
                        })}
                      </small>
                    )}
                    {restart ? (
                      <button
                        disabled={locked || sharedBusy}
                        onClick={resetSession}
                      >
                        {t('machine.restartGuide')}
                      </button>
                    ) : (
                      <button
                        disabled={locked || sharedBusy || !selected}
                        onClick={motionStage ? operateStage : inspectHarvest}
                      >
                        {planning
                          ? t('machine.verifying')
                          : t(
                              motionStage
                                ? `machine.harvest.${motionStage}`
                                : 'machine.checkHarvest'
                            )}
                      </button>
                    )}
                    {planning && (
                      <button
                        className="bench-secondary"
                        onClick={cancelVerification}
                      >
                        {t('machine.cancelCheck')}
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    <p aria-live="polite">{bendInstruction()}</p>
                    {f.cut && (
                      <button
                        disabled={locked || sharedBusy}
                        onClick={resetSession}
                      >
                        {t('machine.restartGuide')}
                      </button>
                    )}
                    {stemControls(gripper)}
                  </>
                )}
                <button
                  className="machine-back"
                  disabled={
                    locked || sharedBusy || (stationLocked && !f.placed)
                  }
                  onClick={() => {
                    if (f.placed) {
                      resetSession()
                    }

                    runtime.setFixedStance(false)
                  }}
                >
                  {t('machine.mobileStation')}
                </button>
              </>
            )}
          </fieldset>
        </section>
        <details
          className="machine-manual"
          onToggle={(event) => {
            if (!event.currentTarget.open) {
              drive(0)
              if (part) {
                setPart(null)
                setDetail(false)
                view.current?.focus(false)
              }
            }
          }}
        >
          <summary>
            <span>{t('machine.manual')}</span>
            <small>{t('machine.manualHint')}</small>
          </summary>
          <fieldset disabled={!!planning}>
            {!station.fixedStance && <section>{targetControl}</section>}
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
                <h2>{t(stanceLabel)}</h2>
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
                    armLocked ||
                    (mode === 'arm' && f.holder === index && !f.cut)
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
                              sharedBusy ||
                              !s.target ||
                              f.cut ||
                              f.holder === index
                            }
                            onClick={() => alignment(false)}
                          >
                            {t('machine.aim')}
                          </button>
                          {!bendGuide &&
                            arm.tool === 'gripper' &&
                            stemControls(index)}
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
                            onClick={() =>
                              update((n) => equip(n, index, 'empty'))
                            }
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
                <button className="bench-secondary" onClick={resetSession}>
                  {t('machine.reset')}
                </button>
              </section>
            </fieldset>
          </fieldset>
        </details>
      </fieldset>
    </>
  )
}
