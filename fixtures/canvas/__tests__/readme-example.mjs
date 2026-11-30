import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

export async function readExample(cwd, heading, language) {
  const readme = await readFile(
    path.join(cwd, 'node_modules/@asyra/design/README.md'),
    'utf8'
  )
  const section = readme
    .split(/^## /m)
    .find((text) => text.startsWith(heading + '\n'))
  const example = section?.match(
    new RegExp('^`{3}' + language + '\n([\\s\\S]*?)^`{3}$', 'm')
  )

  assert.ok(example, 'Missing ' + language + ' example under ' + heading)

  return example[1]
}

export function prepareReactExample(heading) {
  return async (cwd) => {
    const example = await readExample(cwd, heading, 'tsx')

    await writeFile(path.join(cwd, 'examples/ReadmeExample.tsx'), example)
    await writeFile(
      path.join(cwd, 'examples/DesignBoard.tsx'),
      "export { default as SavedBoard } from './ReadmeExample'\n"
    )
  }
}
