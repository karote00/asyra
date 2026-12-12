import core from '@asyra/core'
import { applyPreset, PresetDefaults, PresetProfiles } from '@asyra/preset'
import type { Size } from './types'

export function configure() {
  applyPreset(core, {
    profile: PresetProfiles.CUSTOM,
    defaults: [PresetDefaults.INPUT]
  })
  const key = 'district.revision'

  core.defineSystemProperty(key, 0, { silent: true, runtime: true })
  let version = 0

  return () => core.setSystemProperty(key, ++version)
}

export async function startSurface(
  host: HTMLElement,
  resize: (size: Size) => void,
  flat = false
) {
  const container = flat ? document.createElement('canvas') : host

  if (flat) {
    host.append(container)
  }

  const size = () => ({
    width: Math.max(host.clientWidth, 1),
    height: Math.max(host.clientHeight, 1)
  })

  let last = size()

  await core.start(container, {
    ...last,
    backgroundColor: 0x152330,
    resolution: 1
  })
  resize(last)
  const observer = new ResizeObserver(() => {
    const next = size()

    if (
      next.width <= 1 ||
      next.height <= 1 ||
      (next.width === last.width && next.height === last.height)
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
