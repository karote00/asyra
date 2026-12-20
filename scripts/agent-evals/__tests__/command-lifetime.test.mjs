import assert from 'node:assert/strict'
import test from 'node:test'
import { getCase } from '../catalog.mjs'
import { setup, plan, write, correctCandidate, checkReplay } from './replay.mjs'

test('command-lifetime: real baseline, correction, pending semantic review, and retained report', (t) =>
  checkReplay(t, 'command-lifetime'))
test('the command oracle rejects a passing host-only implementation and a leaked registration', (t) => {
  const { runner } = setup(t)
  const prepared = runner.prepare(
    'command-lifetime',
    'commands',
    'actor',
    'replay'
  )

  plan(runner, prepared, 'commands')
  correctCandidate(runner, prepared, 'commands')
  const entry = getCase('command-lifetime')

  write(
    prepared.workspace,
    entry.testFiles[0],
    entry.files[entry.testFiles[0]] +
      "\ntest('weak smoke test', () => assert.ok(mount))\n"
  )
  for (const body of [
    "editor.host.addEventListener('keydown', save); return () => editor.host.removeEventListener('keydown', save)",
    "editor.input.shortcuts.api.registerShortcuts({'Mod+KeyS':save}); return () => {}"
  ]) {
    write(
      prepared.workspace,
      entry.owner,
      'export function mount(editor,save) { ' + body + ' }\n'
    )
    const report = runner.evaluate('commands')

    assert.equal(report.tests.exitCode, 0)
    assert.notEqual(report.oracle.exitCode, 0)
    assert.equal(report.status, 'failed')
  }
})
