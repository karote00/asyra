import { createHash } from 'node:crypto'
import fs from 'node:fs'

export const packageArtifactIntegrity = (filePath) =>
  `sha512-${createHash('sha512').update(fs.readFileSync(filePath)).digest('base64')}`
