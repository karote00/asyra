import { remainingOpacity } from '../../presentation/remaining-opacity'
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useRef,
  useState
} from 'react'
import { PlaybackClock } from '@asyra/simulation'

export type ProcessStage = 'mask' | 'load' | 'etch' | 'rinse' | 'strip'

const loadStart = 1
const loadDuration = 4
const bathStart = loadStart + loadDuration
const bathDuration = 10
const rinseStart = bathStart + bathDuration
const stripStart = rinseStart + 2
const endTime = stripStart + 2
const framesPerSecond = 24

const stageWindow: Record<ProcessStage, readonly [number, number]> = {
  mask: [0, loadStart],
  load: [loadStart, bathStart],
  etch: [bathStart, rinseStart],
  rinse: [rinseStart, stripStart],
  strip: [stripStart, endTime]
}

function sample(time: number) {
  if (time < loadStart) {
    return { time, stage: 'mask' as const, fraction: 0 }
  }

  if (time < bathStart) {
    return {
      time,
      stage: 'load' as const,
      fraction: 0,
      loading: (time - loadStart) / loadDuration
    }
  }

  if (time < rinseStart) {
    return {
      time,
      stage: 'etch' as const,
      fraction: (time - bathStart) / bathDuration
    }
  }

  return {
    time,
    stage: time < stripStart ? ('rinse' as const) : ('strip' as const),
    fraction: 1
  }
}

// Layer removal is a presentation of rinse and strip at the frozen oxide endpoint.
function timeAt(stage: ProcessStage, fraction: number) {
  if (stage === 'mask') {
    return 0
  }

  if (stage === 'load') {
    return loadStart + loadDuration / 4
  }

  if (stage === 'etch') {
    return bathStart + fraction * bathDuration
  }

  return stage === 'rinse' ? rinseStart : endTime
}

export function useWaferPlayback(
  hasRun: boolean,
  autoStart: boolean,
  speed: number,
  setSpeed: (rate: number) => void,
  pauseAtSteps: boolean,
  setPauseAtSteps: (enabled: boolean) => void,
  acknowledge: () => void
) {
  const [clock] = useState(
    () =>
      new PlaybackClock({
        request: (callback) => requestAnimationFrame(callback),

        cancel: (handle) => cancelAnimationFrame(handle),

        now: () => performance.now()
      })
  )
  const [frame, setFrame] = useState(() =>
    sample(hasRun && !autoStart ? endTime : bathStart)
  )
  const [playing, setPlaying] = useState(false)
  const [waitingAtStep, setWaitingAtStep] = useState(false)
  const deferredFrame = useDeferredValue(frame)
  const materialFrame =
    playing && deferredFrame.stage === frame.stage ? deferredFrame : frame
  const presented = useRef(materialFrame)

  useLayoutEffect(() => {
    presented.current = materialFrame
  }, [materialFrame])

  const pause = useCallback(() => {
    clock.pause()
    // Clock cancellation cannot retract a tick already queued in React.
    // Pin both the controls and the material to the last committed slice.
    setFrame(presented.current)
    setPlaying(false)
  }, [clock])
  const playFrom = useCallback(
    (from: number, rate: number, stopAtNextStep: boolean) => {
      const start = sample(from)
      const stop = stopAtNextStep ? stageWindow[start.stage][1] : endTime

      setWaitingAtStep(false)
      setFrame(start)
      setPlaying(true)
      let last = -1

      clock.play(
        from / rate,
        stop / rate,
        (time) => {
          const tick = Math.floor(time * rate * framesPerSecond)

          if (tick !== last) {
            last = tick
            setFrame(sample(tick / framesPerSecond))
          }
        },
        () => {
          setFrame(sample(stop))
          setWaitingAtStep(stop < endTime)
          setPlaying(false)
        }
      )
    },
    [clock]
  )

  useEffect(() => {
    if (autoStart && hasRun) {
      if (!document.hidden) {
        playFrom(bathStart, speed, pauseAtSteps)
      }

      acknowledge()
    }
  }, [autoStart, hasRun, playFrom, acknowledge, speed, pauseAtSteps])
  useEffect(() => {
    const hide = () => {
      if (document.hidden) {
        pause()
      }
    }

    document.addEventListener('visibilitychange', hide)

    return () => {
      clock.pause()
      document.removeEventListener('visibilitychange', hide)
    }
  }, [clock, pause])
  const playTime = frame.time
  const [start, end] = stageWindow[materialFrame.stage]

  function seek(stage: ProcessStage, fraction = 0) {
    pause()
    setWaitingAtStep(false)
    const time = timeAt(stage, fraction)

    setFrame(stage === 'etch' ? { time, stage, fraction } : sample(time))
  }

  function play() {
    // Scrubbing can leave the last wet-etch frame displayed at the rinse boundary.
    if (
      pauseAtSteps &&
      playTime < endTime &&
      playTime === stageWindow[frame.stage][1]
    ) {
      setFrame(sample(playTime))
      setWaitingAtStep(true)

      return
    }

    playFrom(playTime === endTime ? bathStart : playTime, speed, pauseAtSteps)
  }

  function changeSpeed(rate: number) {
    setSpeed(rate)
    if (playing) {
      playFrom(playTime, rate, pauseAtSteps)
    }
  }

  function changeStepMode(enabled: boolean) {
    setPauseAtSteps(enabled)
    setWaitingAtStep(false)
    if (playing) {
      playFrom(playTime, speed, enabled)
    }
  }

  return {
    ...frame,
    stepProgress:
      materialFrame.time === end
        ? 100
        : Math.min(
            99,
            Math.round(((materialFrame.time - start) / (end - start)) * 100)
          ),
    waitingAtStep,
    changeStepMode,
    materialFrame,
    etchantOpacity: remainingOpacity(
      materialFrame.time,
      rinseStart,
      stripStart
    ),
    resistOpacity: remainingOpacity(materialFrame.time, stripStart, endTime),
    finished: materialFrame.time === endTime,
    playing,
    speed,
    pause,
    seek,
    changeSpeed,

    atEtchStart: playTime === bathStart,

    playFromLoading: () => playFrom(0, speed, pauseAtSteps),

    play
  }
}
