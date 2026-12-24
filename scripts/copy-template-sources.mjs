import { cpSync } from 'node:fs'
import { relative } from 'node:path'

export function copyTemplateSources(source, destination, editor) {
  cpSync(source, destination, {
    recursive: true,

    filter: (src) => {
      const relPath = relative(source, src)

      if (
        editor &&
        [
          '.local',
          'node_modules',
          'dist',
          '.turbo',
          'test-results',
          'playwright-report'
        ].includes(relPath)
      ) {
        return false
      }

      return relPath !== 'CHANGELOG.md'
    }
  })
}
