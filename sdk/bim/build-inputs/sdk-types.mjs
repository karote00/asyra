import path from 'node:path'

// The App already exports a complete declaration entry for the embedded model.
export function prepare(temporary) {
  return path.join(temporary, 'workspace/types.d.ts')
}
