import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import test from 'node:test'

const siteRoot = path.resolve(import.meta.dirname, '..')
const repositoryRoot = path.resolve(siteRoot, '../..')
const emDash = String.fromCodePoint(0x2014)

test('website components and pages use spaced ASCII hyphens', async () => {
  const candidateFiles = []

  for (const folder of ['app', 'components']) {
    const directory = path.join(siteRoot, folder)
    const entries = await readdir(directory, {
      recursive: true,
      withFileTypes: true
    })
    const files = entries.filter(
      (entry) => entry.isFile() && /\.(?:ts|tsx|md)$/.test(entry.name)
    )

    assert.ok(files.length, 'No website copy in ' + folder)
    for (const file of files) {
      candidateFiles.push(
        path.relative(repositoryRoot, path.join(file.parentPath, file.name))
      )
    }
  }

  const violations = []

  for (const file of candidateFiles) {
    const source = await readFile(path.join(repositoryRoot, file), 'utf8')

    if (!source.includes(emDash)) {
      continue
    }

    const lines = source.split('\n')

    lines.forEach((line, index) => {
      if (line.includes(emDash)) {
        violations.push(`${file}:${index + 1}`)
      }
    })
  }

  assert.deepEqual(
    violations,
    [],
    `Replace em dashes with a spaced ASCII hyphen in:\n${violations.join('\n')}`
  )
})
