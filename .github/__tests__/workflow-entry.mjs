import assert from 'node:assert/strict'

// A trigger is independent of the parameters passed to the called job.
// Descriptions are free text. A manual default matters even for a
// workflow that is usually invoked by another workflow.
export function checkEntry(workflow, rule, file) {
  const events = workflow.on

  assert.deepEqual(
    workflow.concurrency,
    rule.concurrency,
    file + ' - workflow lock'
  )
  if (rule.interval) {
    assert.deepEqual(
      events.schedule,
      [{ cron: rule.interval }],
      file + ' - interval'
    )
  }

  if (rule.trigger) {
    const [event, configuration] = rule.trigger

    assert.deepEqual(events[event], configuration, file + ' - trigger')
  }

  if (rule.on.includes('workflow_dispatch')) {
    const { inputs = {}, ...options } = events.workflow_dispatch ?? {}

    assert.deepEqual(options, {}, file)
    assert.deepEqual(
      Object.keys(inputs).sort(),
      Object.keys(rule.manual ?? {}).sort(),
      file + ' - manual inputs'
    )
    for (const [key, value] of Object.entries(inputs)) {
      const { required = false, ...settings } = value

      delete settings.description
      assert.deepEqual(
        { required, ...settings },
        rule.manual[key],
        file + ' - ' + key
      )
    }
  }

  // Only names addressed by the API carry semantics. Reusable calls
  // prepend their display name to a child. Matrix expansion appends
  // the group ID to the default job name.
  for (const [key, role] of Object.entries(rule.jobs)) {
    if (!role.lookup) {
      continue
    }

    const job = workflow.jobs[key]
    const name = role.lookup === true ? key : role.lookup

    if (role.matrixName) {
      assert.ok(
        job.name === undefined || job.name === role.matrixName,
        file + ' - matrix job name'
      )
    } else {
      assert.equal(job.name ?? key, name, file + ' - API lookup ' + key)
    }

    for (const [id, other] of Object.entries(workflow.jobs)) {
      if (id === key) {
        continue
      }

      const label = other.name ?? id

      assert.ok(
        label !== name &&
          !label.startsWith(name + ' / ') &&
          !label.endsWith(' / ' + name),
        file + ' - ambiguous job lookup'
      )
    }
  }
}

export function lock(group, cancel = false) {
  return { group, 'cancel-in-progress': cancel }
}
