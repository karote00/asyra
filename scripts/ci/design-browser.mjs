import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { scheduledDesign, selectedDesign } from './design-admission.mjs'
import { discoverBrowserCases } from './discover-browser-cases.mjs'
import { verifyBrowserCases } from './browser-evidence.mjs'
import { scheduleIdentity } from './e2e/schedule.mjs'

const owner = 'apps/asyra-design'
const identity = scheduleIdentity(process.env)
const suite = process.env.E2E_SUITE
const action = process.argv[2]

if (action === 'admit') {
  assert.ok(['schedule', 'workflow_dispatch'].includes(identity.event))
  const suites = selectedDesign(process.env.DESIGN_SUITES)

  fs.appendFileSync(
    process.env.GITHUB_OUTPUT,
    'suites=' + JSON.stringify(suites) + '\n'
  )
} else {
  const report = process.env.E2E_REPORT

  assert.ok(report)
  const target = report + '.plan.json'
  const { journeys, ...selection } = scheduledDesign(suite, identity.event)

  if (action === 'plan') {
    const cases = discoverBrowserCases(owner, selection.files, {
      config: selection.config,
      cases: journeys,
      options: selection.options,
      env: suite === 'functional' ? { E2E_SKIP_PERFORMANCE: 'true' } : {}
    })

    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(
      target,
      JSON.stringify({ identity, suite, selection, cases }),
      { flag: 'wx' }
    )
    process.stdout.write(
      [selection.mode, ...selection.options, ...selection.files].join('\n')
    )
  } else {
    assert.equal(action, 'verify')
    const plan = JSON.parse(fs.readFileSync(target, 'utf8'))

    assert.deepEqual(plan.identity, identity)
    assert.equal(plan.suite, suite)
    assert.deepEqual(plan.selection, selection)
    const observed = verifyBrowserCases(
      owner,
      selection.files,
      plan.cases,
      JSON.parse(fs.readFileSync(report, 'utf8'))
    )

    console.log(JSON.stringify({ suite, ...observed }))
  }
}
