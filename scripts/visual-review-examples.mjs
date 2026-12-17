import assert from 'node:assert/strict'

// Parse the documented commands without consulting browser sources in PR CI.
export function visualReviewExamples(guide) {
  const commands = [...guide.matchAll(/^\s*yarn workspace (.+)$/gm)]

  assert.ok(commands.length, 'Missing visual review command')

  return commands.map(([, command]) => {
    const [workspace, script, spec] = command.trim().split(/\s+/)

    assert.match(workspace, /^@asyra\/[\w-]+$/)
    assert.equal(script, 'test:e2e')
    assert.match(spec, /^e2e\/(?:[\w-]+\/)*[\w-]+\.spec\.ts$/)

    return { workspace, script, spec }
  })
}
