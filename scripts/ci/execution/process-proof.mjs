import assert from 'node:assert/strict'

export function verifyProcesses(probes, { finished, inspections }) {
  assert.equal(finished.length, probes.length)
  const children = []
  const owned = new Set()
  const deadline = probes[0].probe.startsWith('deadline-')

  for (const [i, { probe, pid }] of probes.entries()) {
    const result = finished[i]
    const launcher = probe === 'deadline-leader'
    const nested = launcher || probe === 'deadline-detached'
    const terminated =
      probe.startsWith('collaboration-') && result.signal === 'SIGTERM'
    const killed = deadline && !launcher
    const code = Number(probe === 'native-exit')
    const child = result.child

    assert.deepEqual(result, {
      pid,
      code: killed || terminated ? null : code,
      signal: killed ? 'SIGKILL' : (terminated && 'SIGTERM') || null,
      ...(child ? { child } : {})
    })
    owned.add(pid)
    if (nested || probe.startsWith('native-')) {
      assert.ok(Number.isSafeInteger(child.pid) && child.pid > 1)
      assert.deepEqual(
        child,
        nested ? { pid: child.pid } : { pid: child.pid, code, signal: null }
      )
      owned.add(child.pid)
      children.push({ runner: 'fixture-child', pid: child.pid })
    } else {
      assert.equal(child, undefined)
    }
  }

  if (deadline) {
    for (const row of inspections) {
      assert.ok(
        owned.has(Math.abs(row.pid)) ||
          (row.action === 'list' && row.pid === null)
      )
      assert.ok(Number.isSafeInteger(row.process) && row.process > 1)
      assert.ok(['identity', 'group', 'list'].includes(row.action))
      assert.ok([0, 1].includes(row.code))
      children.push({ runner: 'fixture-inspection', pid: row.process })
    }

    for (const [action, count] of [
      ['group', 6],
      ['list', 5]
    ]) {
      assert.equal(
        inspections.filter((e) => e.action === action && e.code === 0).length,
        count
      )
    }

    for (const row of inspections.filter((e) => e.action === 'group')) {
      assert.ok(
        inspections.some(
          (e) => e.pid === row.pid && e.action === 'identity' && e.code === 0
        )
      )
    }
  } else {
    assert.deepEqual(inspections, [])
  }

  return children
}
