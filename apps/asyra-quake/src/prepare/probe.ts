import core from '@asyra/core'
import { useSyncExternalStore } from 'react'
import { type Mode, type Axis, limit, floors } from './samples'

const key = 'preparedness.probe'
const defaults = {
  mode: 'static' as Mode,
  axis: '+X' as Axis,
  index: 12,
  floor: 3,
  angle: 32,
  gain: 20,
  speed: 1,
  paired: true,
  independent: false,
  other: 4,
  twist: false,
  cut: false,
  staticView: false,
  playing: false
}

export type Probe = typeof defaults
core.defineUIProperty(key, { defaultValue: defaults })

const read = () => core.getUIProperty<Probe>(key) ?? defaults

const subscribe = (fn: () => void) => core.onUIPropertyChange(key, fn)

export const useProbe = () => useSyncExternalStore(subscribe, read)

export function useSetting<K extends keyof Probe>(name: K) {
  return useSyncExternalStore(subscribe, () => read()[name])
}

function select(patch: Partial<Probe>) {
  const current = read()

  if (
    patch.index !== undefined &&
    patch.index === current.index &&
    Object.keys(patch).length === 1
  ) {
    return
  }

  const next = { ...current, ...patch }

  if (current.mode !== next.mode) {
    next.index = 0
    next.other = 0
    next.twist = false
    next.playing = false
  }

  if (next.staticView) {
    next.playing = false
  }

  const end = limit[next.mode]

  if (
    !Number.isFinite(next.index) ||
    (next.mode !== 'history' && !Number.isInteger(next.index)) ||
    next.index < 0 ||
    next.index > end ||
    !Number.isInteger(next.other) ||
    next.other < 0 ||
    next.other > end ||
    next.floor < 1 ||
    next.floor > floors
  ) {
    return
  }

  core.setUIProperty(key, next)
}

export const probe = core.defineFeature('preparedness.inspect', undefined, {
  priority: 25,
  exclusive: true,
  api: { select }
}).api
