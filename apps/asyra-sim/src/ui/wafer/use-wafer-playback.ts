import { useCallback, useEffect, useState } from 'react'
import { PlaybackClock } from '@asyra/simulation'

export type ProcessStage = 'mask' | 'etch' | 'rinse' | 'strip'

const bathStart = 1
const bathDuration = 10
const rinseStart = bathStart + bathDuration
const stripTime = rinseStart + 2
const framesPerSecond = 24

function sample(time: number) {
  if (time < bathStart) {
    return { time, stage: 'mask' as const, fraction: 0 }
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

  if (stage === 'etch') {
    return bathStart + fraction * bathDuration
  }

  return stage === 'rinse' ? rinseStart : stripTime
}

export function useWaferPlayback(
  hasRun: boolean,
  autoStart: boolean,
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
  const [playing, setPlaying] = useState(false),
    [speed, setSpeed] = useState(1)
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
        playFrom(0, 1)
      }

      acknowledge()
    }
  }, [autoStart, hasRun, playFrom, acknowledge])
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

  function seek(stage: ProcessStage, fraction = 0) {
    pause()
    setFrame({
      time: timeAt(stage, fraction),
      stage,
      fraction: stage === 'etch' ? fraction : Number(stage !== 'mask')
    })
  }

  function changeSpeed(rate: number) {
    setSpeed(rate)
    if (playing) {
      playFrom(playTime, rate)
    }
  }

  return {
    ...frame,
    playing,
    speed,
    pause,
    seek,
    changeSpeed,

    play: () => playFrom(playTime === stripTime ? 0 : playTime, speed)
  }
}
