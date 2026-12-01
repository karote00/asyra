import { useCallback, useDeferredValue, useEffect, useState } from 'react'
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
function remainingOpacity(time: number, start: number, end: number) {
  const t = Math.max(0, Math.min(1, (time - start) / (end - start)))

  return 1 - t * t * (3 - 2 * t)
}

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
  const pause = useCallback(() => {
    clock.pause()
    setPlaying(false)
  }, [clock])
  const playFrom = useCallback(
    (from: number, rate: number) => {
      setFrame(sample(from))
      setPlaying(true)
      let last = -1

      clock.play(
        from / rate,
        endTime / rate,
        (time) => {
          const tick = Math.floor(time * rate * framesPerSecond)

          if (tick !== last) {
            last = tick
            setFrame(sample(tick / framesPerSecond))
          }
        },
        () => {
          setFrame(sample(endTime))
          setPlaying(false)
        }
      )
    },
    [clock]
  )

  useEffect(() => {
    if (autoStart && hasRun) {
      if (!document.hidden) {
        playFrom(bathStart, speed)
      }

      acknowledge()
    }
  }, [autoStart, hasRun, playFrom, acknowledge, speed])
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
  const deferredFrame = useDeferredValue(frame)
  const materialFrame =
    deferredFrame.stage === frame.stage ? deferredFrame : frame
  const playTime = frame.time

  function seek(stage: ProcessStage, fraction = 0) {
    pause()
    const time = timeAt(stage, fraction)

    setFrame(stage === 'etch' ? { time, stage, fraction } : sample(time))
  }

  function changeSpeed(rate: number) {
    setSpeed(rate)
    if (playing) {
      playFrom(playTime, rate)
    }
  }

  return {
    ...frame,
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

    playFromLoading: () => playFrom(0, speed),

    play: () => playFrom(playTime === endTime ? bathStart : playTime, speed)
  }
}
