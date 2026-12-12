import core from '@asyra/core'
import { applyPreset, PresetDefaults, PresetProfiles } from '@asyra/preset'
import type { Size } from '../domain/viewport'

export const layerKey = 'exercise.frame'

export function configure(input = false) {
  applyPreset(core, {
    profile: PresetProfiles.CUSTOM,
    defaults: input ? [PresetDefaults.INPUT] : []
  })
  core.defineSystemProperty(layerKey, 0, { runtime: true, silent: true })
  let revision = 0

  return () => core.setSystemProperty(layerKey, ++revision)
}

export async function startSurface(
  host: HTMLElement,
  resize: (size: Size) => void,
  borrow = false
) {
  const size = () => ({
    width: Math.max(1, host.clientWidth),
    height: Math.max(1, host.clientHeight)
  })

  const container = borrow ? document.createElement('canvas') : host

  if (borrow) {
    host.append(container)
  }

  await core.start(container, {
    ...size(),
    backgroundColor: 0x9bb3b6,
    resolution: 1
  })
  resize(size())
  let last = size()
  const observer = new ResizeObserver(() => {
    const next = size()

    if (
      (next.width === last.width && next.height === last.height) ||
      !host.clientWidth ||
      !host.clientHeight
    ) {
      return
    }

    last = next
    core.resizeRenderer(next.width, next.height)
    resize(next)
  })

  observer.observe(host)

  return () => observer.disconnect()
}
