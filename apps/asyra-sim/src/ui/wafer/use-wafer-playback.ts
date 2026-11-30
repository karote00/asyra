import { useCallback, useDeferredValue, useEffect, useState } from 'react'
import { PlaybackClock } from '@asyra/simulation'

export type ProcessStage = 'mask' | 'load' | 'etch' | 'rinse' | 'strip'

const loadStart = 1
const loadDuration = 4
const bathStart = loadStart + loadDuration
const bathDuration = 10
const rinseStart = bathStart + bathDuration
const stripTime = rinseStart + 2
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
    stage: time < stripTime ? ('rinse' as const) : ('strip' as const),
    fraction: 1
  }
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

  return stage === 'rinse' ? rinseStart : stripTime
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
    sample(hasRun && !autoStart ? stripTime : 0)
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
        stripTime / rate,
        (time) => {
          const tick = Math.floor(time * rate * framesPerSecond)

          if (tick !== last) {
            last = tick
            setFrame(sample(tick / framesPerSecond))
          }
        },
        () => {
          setFrame(sample(stripTime))
          setPlaying(false)
        }
      )
    },
    [clock]
  )

  useEffect(() => {
    if (autoStart && hasRun) {
      if (!document.hidden) {
        playFrom(0, speed)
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
    materialFrame: deferredFrame.stage === frame.stage ? deferredFrame : frame,
    playing,
    speed,
    pause,
    seek,
    changeSpeed,

    play: () => playFrom(playTime === stripTime ? 0 : playTime, speed)
  }
}
