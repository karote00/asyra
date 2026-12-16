import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { namingOperations } from '../operations/naming-operations.mjs'
import { checkName } from '../operations/check-name.mjs'

export function validateNaming(selection) {
  if (selection !== null && !Array.isArray(selection)) {
    throw new Error('Expected an explicit naming selection')
  }

  const files = execFileSync(
    'git',
    ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
    { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }
  )
    .split('\0')
    .filter((file) => file && fs.existsSync(file))

  const read = (file) => fs.readFileSync(file)

  const pending = selection === null ? null : new Set(selection)

  if (pending && (!pending.size || pending.size !== selection.length)) {
    throw new Error('Expected distinct naming subjects')
  }

  let count = 0

  for (const op of namingOperations({ files, read })) {
    if (pending && !pending.delete(op.args[0])) {
      continue
    }

    checkName(op, read)
    count++
  }

  if (pending?.size || !count) {
    throw new Error(
      'Unverified naming subjects - ' + [...(pending ?? [])].join(', ')
    )
  }

  return count
}

if (import.meta.main) {
  if (process.argv.length !== 2) {
    throw new Error('Run the local naming check without routing arguments')
  }

  console.log(validateNaming(null), 'file naming and delivery checks')
}
