/* eslint-disable @typescript-eslint/no-require-imports */
const test = require('node:test')
const assert = require('node:assert/strict')
const { fixture } = require('./agent-fixture.cjs')

test('a fired deadline consumes the reservation even if the wall clock reports 29 of 30 ms', async (t) => {
  const { owner, request } = fixture()

  t.after(() => owner.close())
  request.scenario = 'stall'
  request.budgets.elapsedMs = 30
  const start = Date.now()

  t.mock.timers.enable({ apis: ['setTimeout'] })
  t.mock.method(Date, 'now', () => start)
  const id = owner.start(request, 'human')

  await Promise.resolve()
  t.mock.method(Date, 'now', () => start + 29)
  t.mock.timers.tick(29)
  assert.equal(owner.get(id).phase, 'running')
  t.mock.timers.tick(1)
  const result = await owner.wait(id)

  assert.equal(result.phase, 'timed-out')
  assert.equal(result.usage.elapsedMs, 30)
  await owner.stop(id, 'revoke', 'human')
  assert.throws(() => owner.resume(id, 'repair', 'human'), /revoked/)
})
