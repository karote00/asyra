import assert from 'node:assert/strict'

export function verifyCancellation(workflowPath, current) {
  for (const [name, job] of Object.entries(current.jobs)) {
    const condition = job.if ?? ''

    // Without an explicit status function GitHub applies success(), which
    // becomes false on cancellation. Explicit status gates must opt out too.
    if (/\b(?:always|success|failure|cancelled)\(/u.test(condition)) {
      assert.doesNotMatch(condition, /\balways\(/u, `${workflowPath}: ${name}`)
      assert.match(condition, /!cancelled\(\)/u, `${workflowPath}: ${name}`)
    }
  }
}
