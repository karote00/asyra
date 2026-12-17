import { URL } from 'node:url'
import { selectedBrowserFiles } from '../playwright-selection.ts'
import { readFileSync } from 'node:fs'

export function modelingFiles() {
  const { browser } = JSON.parse(
    readFileSync(
      new URL('../../../scripts/ci/test-cadence.json', import.meta.url),
      'utf8'
    )
  )
  const { daily, weekly, hardware, landmarkFile } = browser['apps/asyra-bim']

  return [...daily, ...weekly, ...hardware, landmarkFile]
}

export function exactFiles(files) {
  return selectedBrowserFiles(files).map((file) => {
    return '(?:^|/)' + RegExp.escape(file) + '$'
  })
}
