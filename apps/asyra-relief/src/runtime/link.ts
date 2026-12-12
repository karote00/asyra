import type { Monitor, MonitorOptions, MonitorName } from './monitor-contract'

export async function connectMonitor(
  host: HTMLElement,
  name: MonitorName,
  options: MonitorOptions
): Promise<Monitor> {
  const panel = document.createElement('iframe')

  panel.title = name === 'flight' ? 'Aerial perspective' : 'Exercise timeline'
  panel.src = './monitor.html'
  panel.className = 'block size-full border-none'
  const ready = new Promise<void>((resolve, reject) => {
    panel.onload = () => resolve()
    panel.onerror = () => reject(new Error('Cannot load ' + name))
  })

  host.replaceChildren(panel)
  try {
    await ready
    const mount = panel.contentWindow?.startMonitor

    if (!mount) {
      throw new Error('Monitor did not initialize - ' + name)
    }

    const monitor = await mount(name, options)

    return {
      show: monitor.show,

      async dispose() {
        try {
          await monitor.dispose()
        } finally {
          panel.remove()
        }
      }
    }
  } catch (error) {
    panel.remove()
    throw error
  }
}
