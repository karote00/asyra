const displays = ['swiftshader', 'vulkan'] as const

// Keep the software device and render settings fixed. Only the browser's
// presentation backend varies between Linux runner images.
export function softwareOptions(display?: string) {
  if (display && !displays.some((name) => name === display)) {
    throw new Error('Unknown BIM display')
  }

  return {
    headless: !display,
    args: [
      '--enable-unsafe-webgpu',
      '--enable-features=Vulkan',
      '--use-vulkan=swiftshader',
      '--disable-vulkan-surface',
      // Headless Chrome already exempts long CPU frames from the hardware
      // watchdog. Keep that behavior in Xvfb, under the same CI job guard.
      ...(display ? ['--disable-gpu-watchdog'] : []),
      '--use-angle=' + (display || 'swiftshader'),
      '--enable-unsafe-swiftshader'
    ]
  }
}

export type Probe = (options: ReturnType<typeof softwareOptions>) => Promise<{
  read: boolean
  shown: boolean
}>

export async function verifyDisplay(probe: Probe) {
  const failures: string[] = []

  for (const name of displays) {
    try {
      const { read, shown } = await probe(softwareOptions(name))

      if (read && shown) {
        return name
      }

      failures.push(`${name} - read ${read}, shown ${shown}`)
    } catch (error) {
      failures.push(`${name} - ${String(error)}`)
    }
  }

  throw new Error('No verified WebGPU display. ' + failures.join('\n'))
}
