// @vitest-environment jsdom
import { act, createElement, startTransition, useLayoutEffect } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { useWaferPlayback } from '../use-wafer-playback'

it.each(['deferred material', 'pending clock tick'])(
  'holds the presented slice across pause and resume with %s',
  async (pending) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.useFakeTimers({
      toFake: ['performance', 'requestAnimationFrame', 'cancelAnimationFrame']
    })
    const root = createRoot(document.createElement('div'))
    const paused: number[][] = []
    const unused = vi.fn()
    let playback!: ReturnType<typeof useWaferPlayback>

    function Probe() {
      const state = useWaferPlayback(
        false,
        false,
        1,
        unused,
        false,
        unused,
        unused
      )

      useLayoutEffect(() => {
        playback = state
        if (!state.playing) {
          paused.push([state.time, state.materialFrame.time])
        }
      })

      return null
    }

    try {
      await act(() => root.render(createElement(Probe)))
      await act(() => playback.play())
      await act(() => {
        vi.advanceTimersByTime(256)
      })
      const shown = playback.materialFrame.time

      expect(shown).toBeGreaterThan(5)
      paused.length = 0
      await act(() => {
        const tick = () => {
          vi.advanceTimersByTime(240)
        }

        if (pending === 'deferred material') {
          flushSync(tick)
          expect(playback.time).toBeGreaterThan(shown)
        } else {
          startTransition(tick)
          expect(playback.time).toBe(shown)
        }

        expect(playback.materialFrame.time).toBe(shown)
        flushSync(() => playback.pause())
      })
      expect(vi.getTimerCount()).toBe(0)
      expect(paused.length).toBeGreaterThan(0)
      for (const pair of paused) {
        expect(pair).toEqual([shown, shown])
      }

      await act(() => playback.play())
      expect(playback.time).toBe(shown)
      await act(() => {
        vi.advanceTimersByTime(128)
      })
      expect(playback.materialFrame.time).toBeGreaterThan(shown)
      await act(() => playback.seek('etch', 0.5))
      expect(playback).toMatchObject({
        playing: false,
        fraction: 0.5,
        materialFrame: { stage: 'etch', fraction: 0.5 }
      })
      expect(vi.getTimerCount()).toBe(0)
      expect(unused).not.toHaveBeenCalled()
    } finally {
      await act(() => root.unmount())
      vi.useRealTimers()
      vi.unstubAllGlobals()
    }
  }
)
