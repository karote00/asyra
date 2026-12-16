import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'

export function readPayload(directory, reference) {
  if (!reference) {
    return null
  }

  const filename = path.resolve(directory, reference.path)

  if (!filename.startsWith(path.resolve(directory) + path.sep)) {
    throw new Error('Payload escapes evidence directory')
  }

  const bytes = fs.readFileSync(filename)

  if (createHash('sha256').update(bytes).digest('hex') !== reference.sha256) {
    throw new Error('Payload digest mismatch')
  }

  return JSON.parse(bytes)
}
