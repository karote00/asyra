/* global fetch, getComputedStyle */
/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const { chromium, expect } = require('@playwright/test')
const { localizationFixture } = require('./localization-runtime-fixture.cjs')
const { startServer } = require('../server.cjs')

function assertAppFailures(fault) {
  assert.equal(fault.result.code, 1, fault.result.output)
  const failures = fault.record.cases.filter((item) => item.status === 'failed')

  assert.equal(failures.length, 2, fault.result.output)
  assert.equal(
    fault.record.cases.filter((item) => item.status === 'passed').length,
    2
  )
  for (const item of failures) {
    assert.equal(item.status, 'failed', fault.result.output)
    assert.equal(item.resolution, 'mapped', JSON.stringify(fault.record.issues))
    assert.ok(item.failures.length > 0)
    assert.equal(item.locations[0].stepId, 'select-history-replay')
  }
}

async function openBoard(t, fixture) {
  const temporary = path.join(fixture.directory, 'browser')

  fs.mkdirSync(temporary)
  const previous = process.env.TMPDIR

  process.env.TMPDIR = process.env.RUNNER_TEMP || temporary
  let browser, server

  t.after(async () => {
    await browser?.close()
    await server?.close()
    fixture.restore()
    if (previous === undefined) {
      delete process.env.TMPDIR
    } else {
      process.env.TMPDIR = previous
    }
  })
  server = await startServer(fixture.repository, {
    url: process.env.FLOW_PROOF_URL,
    serviceOptions: {
      directory: path.join(fixture.repository, 'tmp/proof-runs')
    }
  })
  if (process.platform === 'linux') {
    assert.ok(
      Buffer.byteLength(
        path.join(
          process.env.TMPDIR,
          'com.google.Chrome.XXXXXX/SingletonSocket'
        )
      ) < 108,
      'Chrome socket path exceeds the Linux limit'
    )
  }

  // The proof store stays within its owning repository.
  browser = await chromium.launch({
    channel: process.env.FLOW_PROOF_BROWSER_CHANNEL || 'chrome',
    downloadsPath: temporary
  })
  const page = await browser.newPage({
    viewport: { width: 1800, height: 1200 }
  })

  return { page, server }
}

test(
  'real failed test selects the App owner and exposes matching machine evidence, history and recovery',
  { timeout: Infinity },
  async (t) => {
    const fixture = localizationFixture()
    const { page, server } = await openBoard(t, fixture)

    fixture.mutate('app')
    const fault = await fixture.run('app')

    assertAppFailures(fault)
    const errors = []

    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(server.origin + '/history-shortcut')
    const frame = page

    await expect(frame.locator('#test-result-failures button')).toHaveCount(2)
    await frame.locator('#test-result-failures button').first().click()
    await expect(
      frame.locator('[data-step-id="select-history-replay"].is-selected')
    ).toHaveCount(1)
    await expect(frame.locator('#test-result-detail')).toContainText(
      'apps/asyra-design/src/features/undo-redo/index.ts'
    )
    const machine = await (
      await fetch(server.origin + '/api/test-results/' + fault.record.id)
    ).json()

    await expect(frame.locator('#test-result-detail')).toContainText(
      machine.cases[0].failures[0]
    )
    await expect(frame.locator('.observation-failed')).toHaveCount(1)
    await page.screenshot({
      path: path.join(fixture.directory, 'failure-desktop.png'),
      fullPage: true
    })
    await page.setViewportSize({ width: 850, height: 1100 })
    await page.getByRole('button', { name: 'Close Inspector catalog' }).click()
    await frame.locator('#test-result-controls').scrollIntoViewIfNeeded()
    await expect(frame.locator('#test-result-controls')).toBeVisible()
    await expect(frame.locator('#test-result-detail')).toContainText(
      'Original failure:'
    )
    await page.screenshot({
      path: path.join(fixture.directory, 'failure-narrow.png'),
      fullPage: true
    })
    fixture.restore()
    const recovered = await fixture.run('app')

    assert.equal(recovered.result.code, 0)
    await expect(frame.locator('#test-result-failures button')).toHaveCount(0, {
      timeout: 10000
    })
    await expect(frame.locator('.observation-failed')).toHaveCount(0)
    await expect(frame.locator('#test-result-detail')).toBeEmpty()
    await frame.locator('#test-result-history').selectOption(fault.record.id)
    await expect(frame.locator('#test-result-failures button')).toHaveCount(2)
    assert.deepEqual(errors, [])
    t.diagnostic('Visual evidence: ' + fixture.directory)
  }
)

test(
  'a delayed history response cannot replace the latest selection',
  { timeout: Infinity },
  async (t) => {
    const fixture = localizationFixture()
    const { page, server } = await openBoard(t, fixture)

    fixture.mutate('app')
    const fault = await fixture.run('app')

    assertAppFailures(fault)
    fixture.restore()
    const recovered = await fixture.run('app')

    assert.equal(recovered.result.code, 0, recovered.result.output)
    let delayed
    const received = new Promise((resolve) => {
      delayed = resolve
    })
    let release
    const held = new Promise((resolve) => {
      release = resolve
    })

    await page.route(
      '**/api/test-results/' + fault.record.id,
      async (route) => {
        delayed()
        await held
        await route.continue()
      }
    )
    t.after(() => release())
    await page.goto(server.origin + '/history-shortcut')
    const frame = page

    await expect(frame.locator('#test-result-history option')).toHaveCount(3)
    await frame.locator('#test-result-history').selectOption(fault.record.id)
    await received
    const aborted = page.waitForEvent('requestfailed', (r) =>
      r.url().endsWith('/api/test-results/' + fault.record.id)
    )

    await frame.locator('#test-result-history').selectOption('')
    release()
    await aborted
    await expect(frame.locator('#test-result-history')).toHaveValue('')
    // Wait for the body and UI completion, not merely the response headers.
    await page.waitForTimeout(200)
    await expect(frame.locator('#test-result-failures button')).toHaveCount(0)
    await expect(frame.locator('.observation-failed')).toHaveCount(0)
    await page.unroute('**/api/test-results/' + fault.record.id)
    await page.reload()
    await expect(frame.locator('#test-result-history option')).toHaveCount(3)
    let requests = 0

    await page.route('**/api/test-results/' + fault.record.id, (route) => {
      if (++requests === 1) {
        return route.fulfill({ status: 503, body: 'temporary outage' })
      }

      return route.continue()
    })
    await frame.locator('#test-result-history').selectOption(fault.record.id)
    await expect(frame.locator('#test-result-failures button')).toHaveCount(2, {
      timeout: 10000
    })
    assert.ok(requests >= 2)
  }
)

test(
  'historical failure links select their retained scope and retry a transient read',
  { timeout: Infinity },
  async (t) => {
    const fixture = localizationFixture()
    const { page, server } = await openBoard(t, fixture)

    fixture.mutate('app')
    const fault = await fixture.run('app')

    assertAppFailures(fault)
    fixture.restore()
    const recovered = await fixture.run('app')

    assert.equal(recovered.result.code, 0, recovered.result.output)
    await page.goto(server.origin + '/transaction-atomicity')
    const frame = page

    await expect(frame.locator('#test-result-history option')).toHaveCount(3)
    await frame.locator('#test-result-history').selectOption(fault.record.id)
    const crossTarget = frame
      .locator('#test-result-failures a')
      .filter({ hasText: 'Open Select and await history replay' })
      .first()

    await expect(crossTarget).toBeVisible()
    const href = await crossTarget.getAttribute('href')
    let reads = 0

    await page.route(
      '**/api/test-results/' + fault.record.id,
      async (route) => {
        reads++
        if (reads === 1) {
          return route.fulfill({ status: 503, body: 'temporary outage' })
        }

        return route.continue()
      }
    )
    await page.goto(server.origin + href)
    await expect(frame.locator('#test-result-detail')).toContainText(
      fault.record.cases[0].testName,
      { timeout: 10000 }
    )
    await expect(frame.locator('#test-result-history')).toHaveValue(
      fault.record.id
    )
    await expect(frame.locator('#test-result-failures button')).toHaveCount(2)
    await expect(frame.locator('.observation-failed')).toHaveCount(1)
    assert.ok(reads >= 2)
    await frame.locator('#test-result-history').selectOption('')
    await expect(frame.locator('#test-result-detail')).toBeEmpty()
    await expect(frame.locator('#test-result-failures button')).toHaveCount(0)
  }
)

test(
  'structured assertion evidence stays distinct and inert in the Board',
  { timeout: Infinity },
  async (t) => {
    const fixture = localizationFixture()
    const { page, server } = await openBoard(t, fixture)

    fixture.addAssertionFailures()
    const fault = await fixture.run('app')

    assert.equal(fault.result.code, 1, fault.result.output)
    const machine = await (
      await fetch(server.origin + '/api/test-results/' + fault.record.id)
    ).json()
    const failures = machine.cases.filter((item) => item.status === 'failed')

    assert.equal(failures.length, 2)
    await page.goto(server.origin + '/history-shortcut')
    const frame = page
    const buttons = frame.locator('#test-result-failures button')

    await expect(buttons).toHaveCount(2)
    for (const [index, item] of failures.entries()) {
      await buttons.nth(index).click()
      const errors = frame.locator('#test-result-detail .test-result-assertion')

      await expect(errors).toHaveCount(4)
      for (const [errorIndex, error] of item.failureDetails.entries()) {
        for (const key of ['message', 'stack', 'expected', 'actual', 'diff']) {
          if (!Object.hasOwn(error, key) || key === 'diff') {
            continue
          }

          // Compare textContent exactly; assertion whitespace is evidence.
          assert.equal(
            await errors
              .nth(errorIndex)
              .locator('[data-failure-field="' + key + '"]')
              .textContent(),
            error[key]
          )
        }
      }

      const renderedDiff = await errors
        .first()
        .locator('[data-failure-field="diff"]')
        .textContent()

      assert.equal(renderedDiff.includes('\u001b'), false)
      assert.ok(renderedDiff.includes('-   ' + [9999, 8888][index]))
      assert.ok(renderedDiff.includes('+   57'))
      await expect(errors.first()).toContainText(String([9999, 8888][index]))
      await expect(errors.nth(3)).toContainText('Actual - empty string')
      await expect(errors.locator('img')).toHaveCount(0)
    }

    await page.setViewportSize({ width: 850, height: 1100 })
    await page.getByRole('button', { name: 'Close Inspector catalog' }).click()
    await frame
      .locator('.test-result-assertion [data-failure-field="diff"]')
      .first()
      .scrollIntoViewIfNeeded()
    await expect(frame.locator('.test-result-assertion').first()).toBeVisible()
    await page.screenshot({
      path: path.join(fixture.directory, 'assertion-details-narrow.png'),
      fullPage: true
    })
    await frame.locator('#test-result-history').selectOption(fault.record.id)
    await buttons.first().click()
    await expect(frame.locator('.test-result-assertion').first()).toContainText(
      '9999'
    )
    t.diagnostic('Structured evidence: ' + fixture.directory)
  }
)

test(
  'suite assertion differences remain run evidence without a product-node diagnosis',
  { timeout: Infinity },
  async (t) => {
    const fixture = localizationFixture()
    const { page, server } = await openBoard(t, fixture)

    fixture.addHookAssertionFailure()
    const fault = await fixture.run('app')

    assert.equal(fault.result.code, 1, fault.result.output)
    assert.equal(fault.record.executionFailureDetails.length, 1)
    await page.goto(server.origin + '/history-shortcut')
    const frame = page
    const execution = frame.locator('#test-result-execution-details')

    await expect(execution).toContainText(fault.record.id)
    await expect(
      execution.locator('[data-failure-field="expected"]')
    ).toContainText('9999')
    assert.equal(
      await execution.locator('[data-failure-field="actual"]').textContent(),
      fault.record.executionFailureDetails[0].actual
    )
    await expect(frame.locator('#test-result-failures button')).toHaveCount(0)
    await expect(frame.locator('.observation-failed')).toHaveCount(0)
    await frame.locator('#test-result-history').selectOption(fault.record.id)
    await expect(
      execution.locator('[data-failure-field="diff"]')
    ).toContainText('9999')
  }
)

test(
  'real History replay failure reaches its Factory node with machine evidence and recovery',
  { timeout: Infinity },
  async (t) => {
    const fixture = localizationFixture()
    const { page, server } = await openBoard(t, fixture)

    fixture.mutateReplay('replay-order')
    const fault = await fixture.run('history')

    assert.equal(fault.result.code, 1, fault.result.output)
    const failures = fault.record.cases.filter(
      (item) => item.status === 'failed'
    )

    assert.equal(failures.length, 8)
    assert.equal(
      failures.filter((item) => item.resolution === 'mapped').length,
      8
    )
    await page.goto(server.origin + '/history-replay')
    const frame = page
    const buttons = frame.locator('#test-result-failures button')

    await expect(buttons).toHaveCount(8)
    await buttons.first().click()
    await expect(
      frame.locator('[data-step-id="replay-history-action"].is-selected')
    ).toHaveCount(1)
    await expect(frame.locator('.observation-failed')).toHaveCount(3)
    const details = frame.locator('#test-result-detail')

    await expect(details).toContainText('packages/factory/src/data-transact.ts')
    const machine = await (
      await fetch(server.origin + '/api/test-results/' + fault.record.id)
    ).json()

    assert.deepEqual(machine, fault.record)
    assert.equal(
      await details.locator('[data-failure-field="expected"]').textContent(),
      failures[0].failureDetails[0].expected
    )
    assert.equal(
      await details.locator('[data-failure-field="actual"]').textContent(),
      failures[0].failureDetails[0].actual
    )
    await page.screenshot({
      path: path.join(fixture.directory, 'history-replay-desktop.png'),
      fullPage: true
    })
    await page.setViewportSize({ width: 850, height: 1100 })
    await page.getByRole('button', { name: 'Close Inspector catalog' }).click()
    await details
      .locator('[data-failure-field="diff"]')
      .scrollIntoViewIfNeeded()
    await page.screenshot({
      path: path.join(fixture.directory, 'history-replay-narrow.png'),
      fullPage: true
    })
    fixture.restore()
    const recovery = await fixture.run('history')

    assert.equal(recovery.result.code, 0, recovery.result.output)
    await expect(buttons).toHaveCount(0)
    await expect(frame.locator('.observation-failed')).toHaveCount(0)
    await frame.locator('#test-result-history').selectOption(fault.record.id)
    await expect(buttons).toHaveCount(8)
    await buttons.first().click()
    await expect(details).toContainText(failures[0].failures[0])
    t.diagnostic('History Board evidence: ' + fixture.directory)
  }
)

test(
  'Design execution Board selects all mapped failed owners and retains the original history',
  { timeout: Infinity },
  async (t) => {
    const fixture = localizationFixture()
    const { page, server } = await openBoard(t, fixture)

    t.diagnostic('Execution Board evidence: ' + fixture.directory)

    for (const scenario of [
      'omit-registered-tools',
      'misclassify-combined-tool',
      'ignore-canonical-evidence'
    ]) {
      fixture.mutateExecution(scenario)
    }

    const fault = await fixture.run('execution')

    assert.equal(fault.result.code, 1, fault.result.output)
    const failures = fault.record.cases.filter(
      (item) => item.status === 'failed'
    )
    const manifest = require('../../../../apps/asyra-design/flow-contracts.json')
    const selectedScenarios = [
      'omit-registered-tools',
      'misclassify-combined-tool',
      'ignore-canonical-evidence'
    ]
    const expected = [
      ...new Set(
        manifest.scenarios
          .filter((scenario) => selectedScenarios.includes(scenario.id))
          .flatMap((scenario) => scenario.expectedFailedCaseIds)
      )
    ].sort()
    const expectedOwners = [
      ...new Set(
        manifest.flows
          .flatMap((flow) => flow.cases)
          .filter((item) => expected.includes(item.id))
          .map((item) => item.stepId)
      )
    ].sort()

    assert.deepEqual(
      failures
        .flatMap((item) => item.locations.map((location) => location.caseId))
        .sort(),
      expected
    )
    await page.goto(server.origin + '/ai-execution-flow')
    const frame = page
    const buttons = frame.locator('#test-result-failures button')

    await expect(buttons).toHaveCount(expected.length)

    const failedOwners = () =>
      frame
        .locator('.observation-failed')
        .evaluateAll((nodes) =>
          nodes.map((node) => node.getAttribute('data-step-id')).sort()
        )

    try {
      await expect.poll(failedOwners).toEqual(expectedOwners)
    } finally {
      await page.screenshot({
        path: path.join(fixture.directory, 'execution-owner-status.png'),
        fullPage: true
      })
      fs.writeFileSync(
        path.join(fixture.directory, 'execution-owner-status.txt'),
        await page.locator('body').innerText()
      )
    }

    const details = frame.locator('#test-result-detail')

    for (const [index, item] of failures.entries()) {
      await buttons.nth(index).click()
      await expect(
        frame.locator(
          '[data-step-id="' + item.locations[0].stepId + '"].is-selected'
        )
      ).toHaveCount(1)
      for (const file of item.locations[0].implementationPaths) {
        await expect(details).toContainText(file)
      }

      await expect(details).toContainText(item.failures[0])
    }

    const machine = await (
      await fetch(server.origin + '/api/test-results/' + fault.record.id)
    ).json()

    assert.deepEqual(machine, fault.record)
    await page.screenshot({
      path: path.join(fixture.directory, 'execution-desktop.png'),
      fullPage: true
    })
    await page.setViewportSize({ width: 850, height: 1100 })
    await page.getByRole('button', { name: 'Close Inspector catalog' }).click()
    await details.scrollIntoViewIfNeeded()
    await page.screenshot({
      path: path.join(fixture.directory, 'execution-narrow.png'),
      fullPage: true
    })
    fixture.restore()
    const recovery = await fixture.run('execution')

    assert.equal(recovery.result.code, 0, recovery.result.output)
    await expect(buttons).toHaveCount(0)
    await expect(frame.locator('.observation-failed')).toHaveCount(0)
    await frame.locator('#test-result-history').selectOption(fault.record.id)
    await expect(buttons).toHaveCount(expected.length)
    await expect.poll(failedOwners).toEqual(expectedOwners)
    await buttons.first().click()
    await expect(details).toContainText(failures[0].failures[0])
  }
)

test(
  'Render viewport Board selects the failed adapter with matching evidence and historical recovery',
  { timeout: Infinity },
  async (t) => {
    const fixture = localizationFixture()
    const { page, server } = await openBoard(t, fixture)

    fixture.mutateViewport()
    const fault = await fixture.run('viewport')

    assert.equal(fault.result.code, 1, fault.result.output)
    const failures = fault.record.cases.filter(
      (item) => item.status === 'failed'
    )

    assert.equal(failures.length, 1)
    await page.goto(server.origin + '/render-engine-boundary')
    const frame = page
    const buttons = frame.locator('#test-result-failures button')

    await expect(buttons).toHaveCount(1)
    await buttons.first().click()
    await expect(
      frame.locator('[data-step-id="orchestrate-render-adapter"].is-selected')
    ).toHaveCount(1)
    await expect(frame.locator('.observation-failed')).toHaveCount(1)
    const details = frame.locator('#test-result-detail')

    for (const file of failures[0].locations[0].implementationPaths) {
      await expect(details).toContainText(file)
    }

    await expect(details).toContainText(failures[0].failures[0])
    await expect(details).toContainText(
      'Contract: docs/ai/framework/plans/completed/render-engine-boundary-plan.md'
    )
    await expect(details).toContainText('#state-to-render-surface')
    const machine = await (
      await fetch(server.origin + '/api/test-results/' + fault.record.id)
    ).json()

    assert.deepEqual(machine, fault.record)
    for (const field of ['expected', 'actual']) {
      assert.equal(
        await details
          .locator('[data-failure-field="' + field + '"]')
          .textContent(),
        failures[0].failureDetails[0][field]
      )
    }

    await page.screenshot({
      path: path.join(fixture.directory, 'viewport-desktop.png'),
      fullPage: true
    })
    await page.setViewportSize({ width: 850, height: 1100 })
    await page.getByRole('button', { name: 'Close Inspector catalog' }).click()
    await details.scrollIntoViewIfNeeded()
    await page.screenshot({
      path: path.join(fixture.directory, 'viewport-narrow.png'),
      fullPage: true
    })
    fixture.restore()
    const recovery = await fixture.run('viewport')

    assert.equal(recovery.result.code, 0, recovery.result.output)
    await expect(buttons).toHaveCount(0)
    await expect(frame.locator('.observation-failed')).toHaveCount(0)
    await frame.locator('#test-result-history').selectOption(fault.record.id)
    await expect(buttons).toHaveCount(1)
    await buttons.first().click()
    await expect(details).toContainText(failures[0].failures[0])
    t.diagnostic('Viewport Board evidence: ' + fixture.directory)
  }
)

test(
  'Reusable composition Board selects four failed owners and retains the original history',
  { timeout: Infinity },
  async (t) => {
    const fixture = localizationFixture()
    const { page, server } = await openBoard(t, fixture)

    for (const scenario of [
      'allow-control-plane',
      'copy-registration-receipt',
      'omit-invocation-calls',
      'omit-reload-name'
    ]) {
      fixture.mutateRecipe(scenario)
    }

    const fault = await fixture.run('recipe')

    assert.equal(fault.result.code, 1, fault.result.output)
    const failures = fault.record.cases.filter(
      (item) => item.status === 'failed'
    )
    const manifest = require('../../../../packages/ai-agent-runtime/flow-contracts.json')
    const selectedScenarios = [
      'allow-control-plane',
      'copy-registration-receipt',
      'omit-invocation-calls',
      'omit-reload-name'
    ]
    const expected = [
      ...new Set(
        manifest.scenarios
          .filter((scenario) => selectedScenarios.includes(scenario.id))
          .flatMap((scenario) => scenario.expectedFailedCaseIds)
      )
    ].sort()

    assert.deepEqual(
      failures
        .flatMap((item) => item.locations.map((location) => location.caseId))
        .sort(),
      expected
    )
    await page.goto(server.origin + '/reusable-tool-composition')
    const frame = page
    const buttons = frame.locator('#test-result-failures button')

    await expect(buttons).toHaveCount(expected.length)
    await expect(frame.locator('.observation-failed')).toHaveCount(4)
    const details = frame.locator('#test-result-detail')

    for (const [index, item] of failures.entries()) {
      await buttons.nth(index).click()
      await expect(
        frame.locator(
          '[data-step-id="' + item.locations[0].stepId + '"].is-selected'
        )
      ).toHaveCount(1)
      for (const file of item.locations[0].implementationPaths) {
        await expect(details).toContainText(file)
      }

      await expect(details).toContainText(item.failures[0])
      await expect(details).toContainText(item.locations[0].specPath)
      for (const ref of item.locations[0].specRefs) {
        await expect(details).toContainText(ref)
      }
    }

    const machine = await (
      await fetch(server.origin + '/api/test-results/' + fault.record.id)
    ).json()

    assert.deepEqual(machine, fault.record)
    await page.screenshot({
      path: path.join(fixture.directory, 'recipe-desktop.png'),
      fullPage: true
    })
    await page.setViewportSize({ width: 850, height: 1100 })
    await page.getByRole('button', { name: 'Close Inspector catalog' }).click()
    await details.scrollIntoViewIfNeeded()
    await page.screenshot({
      path: path.join(fixture.directory, 'recipe-narrow.png'),
      fullPage: true
    })
    fixture.restore()
    const recovery = await fixture.run('recipe')

    assert.equal(recovery.result.code, 0, recovery.result.output)
    await expect(buttons).toHaveCount(0)
    await expect(frame.locator('.observation-failed')).toHaveCount(0)
    await frame.locator('#test-result-history').selectOption(fault.record.id)
    await expect(buttons).toHaveCount(expected.length)
    await buttons.first().click()
    await expect(details).toContainText(failures[0].failures[0])
    t.diagnostic('Recipe Board evidence: ' + fixture.directory)
  }
)

test(
  'Pixi and adapter failures select distinct owners on the shared Board and recover only their rerun scope',
  { timeout: Infinity },
  async (t) => {
    const fixture = localizationFixture()
    const { page, server } = await openBoard(t, fixture)

    fixture.mutatePixi()
    fixture.mutateViewport()
    const engine = await fixture.run('pixi')
    const adapter = await fixture.run('viewport')

    for (const fault of [engine, adapter]) {
      assert.equal(fault.result.code, 1, fault.result.output)
    }

    await page.goto(server.origin + '/render-engine-boundary')
    const frame = page
    const buttons = frame.locator('#test-result-failures button')
    const details = frame.locator('#test-result-detail')

    await expect(buttons).toHaveCount(2)
    await expect(frame.locator('.observation-failed')).toHaveCount(2)
    for (const fault of [engine, adapter]) {
      const failed = fault.record.cases.filter(
        (item) => item.status === 'failed'
      )

      assert.equal(failed.length, 1)
      const item = failed[0]

      await buttons.filter({ hasText: item.testName }).click()
      await expect(
        frame.locator(
          '[data-step-id="' + item.locations[0].stepId + '"].is-selected'
        )
      ).toHaveCount(1)
      for (const file of item.locations[0].implementationPaths) {
        await expect(details).toContainText(file)
      }

      await expect(details).toContainText(item.locations[0].specPath)
      for (const ref of item.locations[0].specRefs) {
        await expect(details).toContainText(ref)
      }

      await expect(details).toContainText(item.failures[0])
      const machine = await (
        await fetch(server.origin + '/api/test-results/' + fault.record.id)
      ).json()

      assert.deepEqual(machine, fault.record)
    }

    await buttons
      .filter({
        hasText: engine.record.cases.find((item) => item.status === 'failed')
          .testName
      })
      .click()
    await page.screenshot({
      path: path.join(fixture.directory, 'pixi-desktop.png'),
      fullPage: true
    })
    await page.setViewportSize({ width: 850, height: 1100 })
    await page.getByRole('button', { name: 'Close Inspector catalog' }).click()
    await details.scrollIntoViewIfNeeded()
    await page.screenshot({
      path: path.join(fixture.directory, 'pixi-narrow.png'),
      fullPage: true
    })
    fixture.restorePixi()
    const partial = await fixture.run('pixi')

    assert.equal(partial.result.code, 0, partial.result.output)
    await expect(buttons).toHaveCount(1)
    await expect(
      frame.locator('[data-step-id="execute-render-engine"].observation-failed')
    ).toHaveCount(0)
    await expect(
      frame.locator(
        '[data-step-id="orchestrate-render-adapter"].observation-failed'
      )
    ).toHaveCount(1)
    fixture.restore()
    const recovery = await fixture.run('viewport')

    assert.equal(recovery.result.code, 0, recovery.result.output)
    await expect(buttons).toHaveCount(0)
    await expect(frame.locator('.observation-failed')).toHaveCount(0)
    await frame.locator('#test-result-history').selectOption(engine.record.id)
    await expect(buttons).toHaveCount(1)
    await buttons.first().click()
    await expect(
      frame.locator('[data-step-id="execute-render-engine"].is-selected')
    ).toHaveCount(1)
    await expect(details).toContainText(
      engine.record.cases.find((item) => item.status === 'failed').failures[0]
    )
    t.diagnostic('Pixi Board evidence: ' + fixture.directory)
  }
)

test(
  'Preset vector Board retains the failed evaluator through sibling reruns and historical recovery',
  { timeout: Infinity },
  async (t) => {
    const fixture = localizationFixture()
    const { page, server } = await openBoard(t, fixture)

    fixture.mutateVector()
    const fault = await fixture.run('vector')

    assert.equal(fault.result.code, 1, fault.result.output)
    const failures = fault.record.cases.filter(
      (item) => item.status === 'failed'
    )

    assert.equal(failures.length, 1)
    await page.goto(server.origin + '/render-delta-update')
    const frame = page
    const buttons = frame.locator('#test-result-failures button')

    await expect(buttons).toHaveCount(1)
    await buttons.first().click()
    await expect(
      frame.locator('[data-step-id="evaluate-vector-material"].is-selected')
    ).toHaveCount(1)
    await expect(frame.locator('.observation-failed')).toHaveCount(1)
    const details = frame.locator('#test-result-detail')

    for (const file of failures[0].locations[0].implementationPaths) {
      await expect(details).toContainText(file)
    }

    await expect(details).toContainText(failures[0].failures[0])
    await expect(details).toContainText(
      'Contract: docs/ai/framework/packages/preset.md'
    )
    const machine = await (
      await fetch(server.origin + '/api/test-results/' + fault.record.id)
    ).json()

    assert.deepEqual(machine, fault.record)
    for (const field of ['expected', 'actual']) {
      assert.equal(
        await details
          .locator('[data-failure-field="' + field + '"]')
          .textContent(),
        failures[0].failureDetails[0][field]
      )
    }

    await page.screenshot({
      path: path.join(fixture.directory, 'vector-desktop.png'),
      fullPage: true
    })
    await page.setViewportSize({ width: 850, height: 1100 })
    await page.getByRole('button', { name: 'Close Inspector catalog' }).click()
    await details.scrollIntoViewIfNeeded()
    await page.screenshot({
      path: path.join(fixture.directory, 'vector-narrow.png'),
      fullPage: true
    })
    const sibling = await fixture.run('vector', [
      '--testNamePattern',
      'keeps radial gradients'
    ])

    assert.equal(sibling.result.code, 0, sibling.result.output)
    await expect(buttons).toHaveCount(1)
    await expect(frame.locator('.observation-failed')).toHaveCount(1)
    await buttons.first().click()
    await expect(details).toContainText(failures[0].failures[0])
    fixture.restore()
    const recovery = await fixture.run('vector')

    assert.equal(recovery.result.code, 0, recovery.result.output)
    await expect(buttons).toHaveCount(0)
    await expect(frame.locator('.observation-failed')).toHaveCount(0)
    await expect(
      frame.getByRole('button', { name: 'Hide details', exact: true })
    ).toBeVisible()
    await frame.locator('#test-result-history').selectOption(fault.record.id)
    await expect(buttons).toHaveCount(1)
    await buttons.first().click()
    await expect(details).toContainText(failures[0].failures[0])
    t.diagnostic('Vector Board evidence: ' + fixture.directory)
  }
)

test(
  'Compound coverage Board preserves independent failures on the shared material node',
  { timeout: Infinity },
  async (t) => {
    const fixture = localizationFixture()
    const { page, server } = await openBoard(t, fixture)

    fixture.mutateVector()
    const material = await fixture.run('vector')

    assert.equal(material.result.code, 1, material.result.output)
    fixture.restore()
    fixture.mutateCoverage()
    const fault = await fixture.run('coverage')

    assert.equal(fault.result.code, 1, fault.result.output)
    const failures = fault.record.cases.filter(
      (item) => item.status === 'failed'
    )

    assert.equal(failures.length, 3)
    await page.goto(server.origin + '/render-delta-update')
    const frame = page
    const buttons = frame.locator('#test-result-failures button')

    await expect(buttons).toHaveCount(4)
    await expect(frame.locator('.observation-failed')).toHaveCount(1)
    const details = frame.locator('#test-result-detail')

    for (const item of failures) {
      await frame
        .getByRole('button', { name: item.testName + ' - mapped', exact: true })
        .click()
      await expect(
        frame.locator('[data-step-id="evaluate-vector-material"].is-selected')
      ).toHaveCount(1)
      await expect(details).toContainText(
        'Contract: docs/ai/framework/packages/preset.md'
      )
      await expect(details).toContainText(
        'packages/preset/src/components/vector-compound-fill.ts'
      )
      await expect(details).toContainText(item.failures[0])
      for (const field of ['expected', 'actual']) {
        assert.equal(
          await details
            .locator('[data-failure-field="' + field + '"]')
            .textContent(),
          item.failureDetails[0][field]
        )
      }
    }

    assert.deepEqual(
      await (
        await fetch(server.origin + '/api/test-results/' + fault.record.id)
      ).json(),
      fault.record
    )
    await page.screenshot({
      path: path.join(fixture.directory, 'coverage-desktop.png'),
      fullPage: true
    })
    await page.setViewportSize({ width: 850, height: 1100 })
    await page.getByRole('button', { name: 'Close Inspector catalog' }).click()
    await details.scrollIntoViewIfNeeded()
    await page.screenshot({
      path: path.join(fixture.directory, 'coverage-narrow.png'),
      fullPage: true
    })
    const partial = await fixture.run('coverage', [
      '--testNamePattern',
      'preserves declared nonzero coverage'
    ])

    assert.equal(partial.result.code, 0, partial.result.output)
    await expect(buttons).toHaveCount(4)
    fixture.restore()
    const coverage = await fixture.run('coverage')

    assert.equal(coverage.result.code, 0, coverage.result.output)
    await expect(buttons).toHaveCount(1)
    await expect(buttons.first()).toContainText(
      material.record.cases.find((item) => item.status === 'failed').testName
    )
    await expect(frame.locator('.observation-failed')).toHaveCount(1)
    const complete = await fixture.run('vector')

    assert.equal(complete.result.code, 0, complete.result.output)
    await expect(buttons).toHaveCount(0)
    await expect(frame.locator('.observation-failed')).toHaveCount(0)
    await frame.locator('#test-result-history').selectOption(fault.record.id)
    await expect(buttons).toHaveCount(3)
    await buttons.first().click()
    await expect(frame.locator('.observation-failed')).toHaveCount(1)
    await expect(details).toContainText(failures[0].failures[0])
    t.diagnostic('Coverage Board evidence: ' + fixture.directory)
  }
)

for (const { caseId, targetId, stepId, secondCaseId } of [
  {
    caseId: 'design.delete',
    targetId: 'design-deletion',
    stepId: 'delete-selected-element'
  },
  {
    caseId: 'design.backspace',
    targetId: 'design-deletion',
    stepId: 'delete-selected-element'
  },
  {
    caseId: 'functional.selection.5b2869cee128',
    targetId: 'design-functional',
    stepId: 'move-elements',
    secondCaseId: 'functional.properties.ee7ea52ee1d0'
  }
]) {
  test(
    'original Design Playwright failure exposes identical source, attempts and retained artifacts on the Board - ' +
      caseId,
    { timeout: Infinity },
    async (t) => {
      const { playwrightFixture } = require('./playwright-results-fixture.cjs')
      const { observationDirectory } = require('../localization.cjs')
      const fixture = await playwrightFixture(t)

      if (secondCaseId) {
        fixture.faultOperation(
          caseId,
          'apps/asyra-design/src/features/move-elements/feature.ts',
          'moveElementsSession.onUpdate'
        )
        fixture.faultOperation(
          secondCaseId,
          'apps/asyra-design/src/common-apis/fills.ts',
          'fillApis.addFills'
        )
      } else {
        fixture.fault()
      }

      const fault = await fixture.run([caseId])

      assert.equal(fault.result.code, 1, fault.result.output)
      assert.equal(fault.record.cases[0].resolution, 'mapped')
      assert.equal(fault.record.cases[0].locations[0].caseId, caseId)
      if (secondCaseId) {
        const independent = await fixture.run([secondCaseId])

        assert.equal(independent.result.code, 1, independent.result.output)
        assert.equal(
          independent.record.cases[0].locations[0].stepId,
          'edit-fills'
        )
      }

      const previous = process.env.TMPDIR

      process.env.TMPDIR =
        process.env.RUNNER_TEMP || path.join(fixture.repository, 'browser')
      let server, browser

      t.after(async () => {
        await browser?.close()
        await server?.close()
        if (previous === undefined) {
          delete process.env.TMPDIR
        } else {
          process.env.TMPDIR = previous
        }
      })
      server = await startServer(path.resolve(__dirname, '../../../..'), {
        url: process.env.FLOW_PROOF_URL,
        serviceOptions: {
          directory: path.join(fixture.repository, 'proof-runs'),
          observationPath: observationDirectory(fixture.repository)
        }
      })
      browser = await chromium.launch({
        channel: process.env.FLOW_PROOF_BROWSER_CHANNEL || 'chrome',
        downloadsPath: path.join(fixture.repository, 'browser')
      })
      const page = await browser.newPage({
        viewport: { width: 1800, height: 1200 }
      })
      const errors = []

      page.on('pageerror', (error) => errors.push(error.message))
      await page.goto(server.origin + '/' + targetId)
      const frame = page

      await expect(frame.locator('#test-result-failures button')).toHaveCount(
        secondCaseId ? 2 : 1
      )
      await frame
        .locator('#test-result-failures button')
        .filter({ hasText: fault.record.cases[0].testName })
        .click()
      await expect(
        frame.locator(
          '[data-step-id="' + stepId + '"].is-selected.observation-failed'
        )
      ).toHaveCount(1)
      const machine = await (
        await fetch(server.origin + '/api/test-results/' + fault.record.id)
      ).json()

      assert.deepEqual(machine, fault.record)
      const { main } = require('../cli.cjs')
      const cliOutput = []

      assert.equal(
        await main(['--url', server.origin, 'test-results', fault.record.id], {
          write: (value) => cliOutput.push(value)
        }),
        0
      )
      assert.deepEqual(JSON.parse(cliOutput.join('')), machine)
      await expect(frame.locator('#test-result-detail')).toContainText(
        // eslint-disable-next-line no-control-regex
        machine.cases[0].failures[0].replace(/\x1b\[[0-9;]*m/g, '')
      )
      await expect(frame.locator('#test-result-detail')).toContainText(
        'Playwright attempts and original runner context'
      )
      await expect(frame.locator('#test-result-detail')).toContainText(
        machine.cases[0].runnerDetails
      )
      await expect(frame.locator('#test-result-detail')).toContainText(
        machine.retainedArtifacts[0].retainedPath
      )
      await page.screenshot({
        path: path.join(fixture.repository, 'board-desktop.png'),
        fullPage: true
      })
      const attempts = frame.locator('#test-result-detail details')

      await attempts.locator('summary').click()
      await attempts.scrollIntoViewIfNeeded()
      await expect(attempts.locator('pre')).toBeVisible()
      await page.screenshot({
        path: path.join(fixture.repository, 'board-attempts.png'),
        fullPage: true
      })
      await page.setViewportSize({ width: 850, height: 1100 })
      await page
        .getByRole('button', { name: 'Close Inspector catalog' })
        .click()
      await frame.locator('#test-result-controls').scrollIntoViewIfNeeded()
      await expect(frame.locator('#test-result-detail')).toBeVisible()
      await page.screenshot({
        path: path.join(fixture.repository, 'board-narrow.png'),
        fullPage: true
      })
      fixture.restore()
      const recovery = await fixture.run([caseId])

      assert.equal(recovery.result.code, 0, recovery.result.output)
      if (secondCaseId) {
        await expect(frame.locator('#test-result-failures button')).toHaveCount(
          1
        )
        await expect(
          frame.locator('[data-step-id="edit-fills"].observation-failed')
        ).toHaveCount(1)
        await expect(
          frame.locator('[data-step-id="move-elements"].observation-failed')
        ).toHaveCount(0)
        const remaining = await fixture.run([secondCaseId])

        assert.equal(remaining.result.code, 0, remaining.result.output)
      }

      await expect(frame.locator('#test-result-failures button')).toHaveCount(0)
      await expect(frame.locator('.observation-failed')).toHaveCount(0)
      await frame.locator('#test-result-history').selectOption(fault.record.id)
      await expect(frame.locator('#test-result-failures button')).toHaveCount(1)
      await frame.locator('#test-result-failures button').click()
      await expect(frame.locator('#test-result-detail')).toContainText(
        machine.cases[0].runnerDetails
      )
      assert.deepEqual(errors, [])
      t.diagnostic('Playwright Board evidence: ' + fixture.repository)
    }
  )
}

test(
  'node interactions preserve drafts, literal notes and original evidence across API, CLI and Board rerun',
  { timeout: Infinity },
  async (t) => {
    const { main } = require('../cli.cjs')
    const fixture = localizationFixture()
    const { page, server } = await openBoard(t, fixture)

    fixture.mutate('factory')
    const fault = await fixture.run('factory')
    const failed = fault.record.cases.find((item) => item.status === 'failed')

    assert.ok(failed)
    const errors = []

    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(
      server.origin +
        '/transaction-atomicity?observation=' +
        encodeURIComponent(failed.id)
    )
    const frame = page
    const panel = frame.locator('#node-interactions')

    await expect(panel).toBeVisible()
    const input = panel.getByLabel('Add investigation note')
    const note =
      '<img src=x onerror="window.noteExecuted=true"> Owner investigation'

    await input.fill(note)
    await page.waitForTimeout(1800)
    await expect(input).toHaveValue(note)
    await panel.getByRole('button', { name: 'Save note', exact: true }).click()
    await expect(input).toHaveValue('')
    await expect(panel.locator('article')).toContainText(note)
    assert.equal(await panel.locator('img').count(), 0)
    const messages = []

    assert.equal(
      await main(
        ['--url', server.origin, 'node-context', fault.record.id, failed.id],
        { write: (value) => messages.push(value) }
      ),
      0
    )
    const context = JSON.parse(messages[0])

    assert.equal(context.comments[0].text, note)
    assert.equal(context.comments[0].actor, 'local-developer')
    fixture.restore()
    await panel
      .getByRole('button', { name: 'Preview selected test rerun' })
      .click()
    await expect(
      panel.getByRole('button', { name: 'Confirm selected test rerun' })
    ).toBeVisible()
    await expect(panel).toContainText(failed.testName)
    await page.screenshot({
      path: path.join(fixture.directory, 'node-interactions-desktop.png'),
      fullPage: true
    })
    await panel
      .getByRole('button', { name: 'Confirm selected test rerun' })
      .click()
    await expect(panel).toContainText('Rerun - completed - passed - mapped', {
      timeout: 15000
    })
    await expect(
      panel.getByRole('link', { name: 'Open rerun report' })
    ).toHaveAttribute('target', '_blank')
    await page.setViewportSize({ width: 850, height: 1100 })
    await page.getByRole('button', { name: 'Close Inspector catalog' }).click()
    await panel.scrollIntoViewIfNeeded()
    await page.screenshot({
      path: path.join(fixture.directory, 'node-interactions-narrow.png'),
      fullPage: true
    })
    await expect(panel).toContainText(note)
    const original = await (
      await fetch(server.origin + '/api/test-results/' + fault.record.id)
    ).json()

    assert.equal(
      original.cases.find((item) => item.id === failed.id).status,
      'failed'
    )
    await page.reload()
    await expect(frame.locator('#node-interactions')).toContainText(note)
    assert.deepEqual(errors, [])
    process.stdout.write(
      'Node interaction screenshots: ' + fixture.directory + '\n'
    )
  }
)

test(
  'node context ignores a delayed poll after a newer saved note is displayed',
  { timeout: Infinity },
  async (t) => {
    const fixture = localizationFixture()
    const { page, server } = await openBoard(t, fixture)

    fixture.mutate('factory')
    const fault = await fixture.run('factory')
    const failed = fault.record.cases.find((item) => item.status === 'failed')

    await page.goto(
      server.origin + '/transaction-atomicity?observation=' + failed.id
    )
    const panel = page.locator('#node-interactions')

    await expect(panel).toContainText('Reference: available')
    let releaseOld,
      readCount = 0
    let resolveOld
    const oldRead = new Promise((resolve) => {
      resolveOld = resolve
    })

    await page.route('**/api/node-context/**', async (route) => {
      readCount++
      if (readCount === 1) {
        const response = await route.fetch()

        releaseOld = () => route.fulfill({ response })
        resolveOld()
      } else if (readCount === 2) {
        await route.continue()
      } else {
        // Keep subsequent polling from hiding the stale-response regression.
        await route.abort()
      }
    })
    await oldRead
    const note = 'Latest saved investigation note'

    await panel.getByLabel('Add investigation note').fill(note)
    await panel.getByRole('button', { name: 'Save note', exact: true }).click()
    await expect(panel.locator('article')).toContainText(note)
    await releaseOld()
    await page.waitForTimeout(200)
    assert.ok(
      (await panel.textContent()).includes(note),
      'Late polling must not erase a saved note'
    )
  }
)

test('node status uses one border through selection, hover and keyboard focus', async (t) => {
  const fixture = localizationFixture()
  const { page, server } = await openBoard(t, fixture)

  await page.goto(server.origin + '/history-shortcut')
  const card = page.locator('.step-card').first()

  await expect(card).toBeVisible()
  for (const [status, color] of [
    ['observation-failed', 'rgb(248, 113, 113)'],
    ['proof-failed', 'rgb(248, 113, 113)'],
    ['observation-failed proof-failed', 'rgb(248, 113, 113)']
  ]) {
    for (const selected of [false, true]) {
      await card.evaluate(
        (node, { status, selected }) => {
          node.className =
            'step-card ' + status + (selected ? ' is-selected selected' : '')
        },
        { status, selected }
      )
      await card.hover()
      await page.keyboard.press('Tab')
      await card.focus()
      const style = await card.evaluate((node) => {
        const style = getComputedStyle(node)

        return {
          color: style.borderTopColor,
          outline: style.outlineStyle,
          shadow: style.boxShadow
        }
      })

      assert.deepEqual(
        style,
        { color, outline: 'none', shadow: 'none' },
        status
      )
    }
  }

  await card.evaluate((node) => {
    node.className = 'step-card is-selected'
  })
  assert.equal(
    await card.evaluate((node) => getComputedStyle(node).borderTopColor),
    'rgb(89, 183, 255)'
  )
})

test('Board separates current evidence problems from historical warnings and links compact investigation context', async (t) => {
  const fixture = localizationFixture()
  const { page, server } = await openBoard(t, fixture)
  const { loadContract } = require('../contracts.cjs')
  const {
    beginObservation,
    completeObservation
  } = require('../localization.cjs')
  const contract = loadContract(
    fixture.repository,
    undefined,
    'apps/asyra-design/undo-redo-flow-contracts.json'
  )
  const command = { cwd: '.', argv: ['yarn', 'test'] }

  const observe = (status, errors = []) => {
    const context = beginObservation(fixture.repository, {
      manifestPaths: [contract.manifestPath],
      command
    })

    return completeObservation(
      fixture.repository,
      context,
      {
        success: status === 'passed',
        testResults: [
          {
            name: path.join(fixture.repository, contract.testFile),
            assertionResults: [
              {
                fullName: contract.cases[0].testName,
                status,
                failureMessages: status === 'failed' ? ['original failure'] : []
              }
            ]
          }
        ]
      },
      { errors }
    )
  }

  const failed = observe('failed', ['old warning <script>'])

  await page.goto(server.origin + '/history-shortcut')
  const frame = page

  await expect(frame.locator('#test-result-current-problems')).toContainText(
    'old warning <script>'
  )
  const link = frame.getByRole('link', {
    name: 'Open investigation summary',
    exact: true
  })

  await expect(link).toHaveAttribute(
    'href',
    '/api/node-context/' + failed.id + '/0/summary'
  )
  const summary = await (
    await fetch(server.origin + (await link.getAttribute('href')))
  ).json()

  assert.equal(summary.errors[0].message, 'original failure')
  assert.equal(summary.node.stepId, 'select-history-replay')
  await frame.locator('#test-result-failures button').click()
  await expect(frame.locator('.observation-failed')).toHaveCount(1)
  const recovered = observe('passed')

  await expect(frame.locator('#test-result-notice')).toContainText(
    '0 failed tests',
    { timeout: 10000 }
  )
  await expect(frame.locator('#test-result-current-problems')).toContainText(
    'No current evidence problems'
  )
  await expect(frame.locator('#test-result-detail')).toBeEmpty()
  await expect(frame.locator('.observation-failed')).toHaveCount(0)
  const history = frame.locator('#test-result-historical-warnings')

  await expect(history).not.toHaveAttribute('open', '')
  await history.locator('summary').click()
  await expect(history).toContainText('old warning <script>')
  await expect(history).toContainText(
    'Later complete invocation covered the same scope'
  )
  const recoverySummary = await (
    await fetch(
      server.origin + '/api/node-context/' + recovered.id + '/0/summary'
    )
  ).json()

  assert.equal(recoverySummary.warnings.items[0].status, 'history')
  assert.equal(recoverySummary.warnings.items[0].supersededBy, recovered.id)
  assert.equal(await history.locator('script').count(), 0)
  await page.screenshot({
    path: path.join(fixture.directory, 'current-and-history-desktop.png'),
    fullPage: true
  })
  await page.setViewportSize({ width: 850, height: 1100 })
  await page.getByRole('button', { name: 'Close Inspector catalog' }).click()
  await page.screenshot({
    path: path.join(fixture.directory, 'current-and-history-narrow.png'),
    fullPage: true
  })
  await frame.locator('#test-result-history').selectOption(failed.id)
  await expect(frame.locator('#test-result-notice')).toContainText(
    'Historical observation'
  )
  await expect(frame.locator('#test-result-notice')).toContainText(
    '1 failed tests'
  )
  await expect(frame.locator('#test-result-execution-details')).toContainText(
    'old warning <script>'
  )
  const corruptName = require('node:crypto').randomUUID() + '.json'

  fs.writeFileSync(
    path.join(
      fixture.repository,
      'tmp/flow-inspector/test-results',
      corruptName
    ),
    'broken'
  )
  const storageProblems = frame.getByRole('region', {
    name: 'Current observation storage problems',
    exact: true
  })

  await expect(storageProblems).toContainText(corruptName, { timeout: 10000 })
  await expect(
    frame.locator('#test-result-current-problems')
  ).not.toContainText(corruptName)
  await frame.locator('#test-result-history').selectOption(recovered.id)
  await expect(frame.locator('#test-result-current-problems')).toContainText(
    'No evidence problems in this observation.'
  )
  await expect(storageProblems).toContainText(corruptName)
  await frame.locator('#test-result-history').selectOption('')
  await expect(frame.locator('#test-result-current-problems')).toContainText(
    'No current evidence problems.'
  )
  await expect(storageProblems).toContainText(corruptName)
  await page.screenshot({
    path: path.join(fixture.directory, 'current-storage-problems.png'),
    fullPage: true
  })
  assert.equal(server.service.testResult(failed.id).cases[0].status, 'failed')
  assert.equal(
    server.service.testResult(recovered.id).cases[0].status,
    'passed'
  )
})
