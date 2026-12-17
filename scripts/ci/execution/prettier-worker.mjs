import { fileURLToPath, URL } from 'node:url'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'

export function prettierWorker([url, options], expected) {
  if (
    !(url instanceof URL) ||
    url.protocol !== 'file:' ||
    !process.env.TOOL_ROOT
  ) {
    return false
  }

  const script = path.join(
    process.env.TOOL_ROOT,
    'eslint-plugin-prettier',
    'worker.mjs'
  )

  return (
    fileURLToPath(url) === script &&
    !url.hash &&
    !url.search &&
    options?.eval === false &&
    Object.keys(options).every((key) =>
      ['eval', 'workerData', 'transferList', 'execArgv'].includes(key)
    ) &&
    !options.workerData?.pnpLoaderPath &&
    Array.isArray(options.execArgv) &&
    options.execArgv.every((value) => value === '') &&
    (!expected ||
      createHash('sha256').update(readFileSync(script)).digest('hex') ===
        expected)
  )
}
