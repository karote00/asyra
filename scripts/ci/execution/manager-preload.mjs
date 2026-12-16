import { exchange } from './node-probes.mjs'
import { preload } from './process-client.mjs'
import child from 'node:child_process'
preload((call, emit, deny) => {
  child.execFileSync = (file, args, options = {}) => {
    const response = call({ method: 'execFileSync', file, args, options })

    if (!response.event) {
      return deny()
    }

    return response.stdout
  }
}, exchange)
