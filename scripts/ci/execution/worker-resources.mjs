import fs from 'node:fs'

// Linux pressure is the time at least one task was stalled on the host.
// The cgroup counters have a different scope. Neither is per-process CPU.
const counters = {
  cpuPressureUs: ['/proc/pressure/cpu', /^some .*\btotal=(\d+)$/m],
  memoryPressureUs: ['/proc/pressure/memory', /^some .*\btotal=(\d+)$/m],
  ioPressureUs: ['/proc/pressure/io', /^some .*\btotal=(\d+)$/m],
  throttledUs: ['/sys/fs/cgroup/cpu.stat', /^throttled_usec (\d+)$/m],
  cgroupCpuUs: ['/sys/fs/cgroup/cpu.stat', /^usage_usec (\d+)$/m]
}

const files = new Set(Object.values(counters).map(([file]) => file))

export function validResources(values) {
  return Object.keys(counters).every((key) => {
    const value = values[key]

    return value === null || (Number.isSafeInteger(value) && value >= 0)
  })
}

export function resourceWindow(
  read = fs.readFileSync,
  platform = process.platform
) {
  function sample() {
    const data = new Map()

    if (platform === 'linux') {
      for (const file of files) {
        try {
          data.set(file, read(file, 'utf8'))
        } catch {
          // A hosted runner may hide PSI or use a different cgroup layout.
        }
      }
    }

    return Object.entries(counters).map(([key, [file, pattern]]) => [
      key,
      Number(pattern.exec(data.get(file))?.[1])
    ])
  }

  const start = new Map(sample())

  return () =>
    Object.fromEntries(
      sample().map(([key, end]) => {
        const at = start.get(key)

        return [
          key,
          Number.isSafeInteger(at) && Number.isSafeInteger(end) && end >= at
            ? end - at
            : null
        ]
      })
    )
}
