import { separatorLines } from '../ci/naming/display.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'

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
