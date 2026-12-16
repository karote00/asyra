import { realpathSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'

/** Deny ancestor dependency reads without hiding or moving the developer's files. */
export function isolatedConsumerCommand(directory, command, args) {
  if (process.platform !== 'darwin') {
    throw new Error(
      'Independent consumer isolation is currently verified only on macOS.'
    )
  }

  const profile = consumerSandboxProfile(realpathSync(directory))

  return {
    command: '/usr/bin/sandbox-exec',
    args: ['-p', profile, command, ...args]
  }
}

export function consumerSandboxProfile(directory) {
  const denied = []
  let ancestor = path.dirname(directory)

  while (true) {
    denied.push(path.join(ancestor, 'node_modules'))
    const parent = path.dirname(ancestor)

    if (parent === ancestor) {
      break
    }

    ancestor = parent
  }

  return [
    '(version 1)',
    '(allow default)',
    ...denied.map(
      (directory) => `(deny file-read* (subpath ${JSON.stringify(directory)}))`
    )
  ].join('\n')
}
