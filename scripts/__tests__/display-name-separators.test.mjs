import { displaySource, separatorLines } from '../ci/naming/display.mjs'
import assert from 'node:assert/strict'
import { authoredInputs, trackedFiles } from '../ci/authored-files.mjs'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
)

test('display-name guard detects literal, JSX, template and encoded middle-dot separators', () => {
  for (const source of [
    "const label = 'Study · r1'",
    '<option>{item.name} · r{item.revision}</option>',
    '`Name · ${version}`',
    '<span>{name} ·\n {version}</span>',
    "<span>{name} ·{' '}{version}</span>",
    String.raw`'Name \u00b7 version'`,
    String.raw`'Name \xB7 version'`,
    '<title>Name &middot; Version</title>',
    '<title>Name &#183; Version</title>',
    '<title>Name &#xB7; Version</title>'
  ]) {
    assert.deepEqual(separatorLines(source), [1], source)
  }

  assert.deepEqual(separatorLines('first\nName · Version\nlast'), [2])
})

test('display-name guard rejects alternative separators in authored name/title/label literals', () => {
  for (const source of [
    "title: 'Runtime Atlas | Asyra Framework'",
    'title: `${page.title} | Asyra Docs`',
    'name: "Candidate / Study"',
    "label: 'Candidate — Study'",
    "title: 'Study – Version'"
  ]) {
    assert.deepEqual(separatorLines(source), [1], source)
  }
})

test('display-name guard allows hyphens, actual paths, runtime user text and standalone logo decoration', () => {
  for (const source of [
    '<option>{item.name} - r{item.revision}</option>',
    '<span>{savedUserName}</span>',
    '<a href="/docs/overview">Docs</a>',
    '<span>⌘Z / Ctrl+Z</span>',
    'a<span>·</span>'
  ]) {
    assert.deepEqual(separatorLines(source), [], source)
  }
})

test('project-authored display surfaces do not introduce middle-dot separators', () => {
  const files = authoredInputs() ?? trackedFiles()
  const violations = []

  for (const file of new Set(files)) {
    if (!displaySource(file)) {
      continue
    }

    const fullPath = path.join(repositoryRoot, file)

    if (!fs.existsSync(fullPath)) {
      continue
    }

    for (const line of separatorLines(fs.readFileSync(fullPath, 'utf8'))) {
      violations.push(`${file}:${line}`)
    }
  }

  assert.deepEqual(
    violations,
    [],
    'Use " - " for authored display-name/metadata separators:\n' +
      violations.join('\n')
  )
})
