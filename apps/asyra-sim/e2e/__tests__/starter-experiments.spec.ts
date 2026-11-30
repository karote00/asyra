import { viewResults } from '../workflow'
import { expect, test } from '@playwright/test'

const names = [
  'Synthetic clearance study',
  'Shoulder reach study',
  'Elbow folding study',
  'Wrist orientation study',
  'Tool and table sweep',
  'Tool and table collision'
]

for (const name of names) {
  test(`${name} previews and executes through the original-part method`, async ({
    page
  }, info) => {
    test.setTimeout(45_000)
    await page.goto('/?example=robot')
    await expect(page.getByRole('status')).toHaveText('Local runtime ready')
    const history = await page.getByTestId('history-depth').textContent()

    await page.getByRole('button', { name: 'Experiments', exact: true }).click()
    const picker = page.getByLabel('Experiment', { exact: true })

    await expect(picker.locator('option')).toHaveText([
      'New draft',
      ...names.map((value) => `${value} - r1`)
    ])
    await picker.selectOption({ label: `${name} - r1` })
    await expect(
      page.getByRole('button', { name: 'Save experiment', exact: true })
    ).toHaveCount(0)
    await page.getByRole('tab', { name: 'Preview', exact: true }).click()
    await page
      .getByRole('button', { name: 'Play trajectory', exact: true })
      .click()
    await expect
      .poll(async () =>
        Number(
          await page.getByLabel('Sampled trajectory preview time').inputValue()
        )
      )
      .toBeGreaterThan(0.1)
    await page
      .getByRole('button', { name: 'Pause trajectory', exact: true })
      .click()
    await page.getByLabel('Sampled trajectory preview time').press('End')
    await expect(page.locator('.viewport-summary')).toContainText('8.0000 s')
    await expect(page.getByTestId('history-depth')).toHaveText(history ?? '')
    await page.screenshot({ path: info.outputPath('study-preview.png') })
    await page
      .getByRole('button', { name: 'Run analysis', exact: true })
      .click()
    await expect(page.getByTestId('preflight-report')).toContainText(
      'Ready for formal local analysis'
    )

    await viewResults(page)
    const result = page.getByTestId('analysis-result')

    await expect(result).toBeVisible({ timeout: 35_000 })
    await expect(
      result
        .locator('.result-grid > div')
        .filter({ has: page.getByText('Execution', { exact: true }) })
        .locator('dd')
    ).toHaveText('completed')
    await expect(result).toContainText('Original parts - 23,028 triangles')
    await expect(page.getByTestId('history-depth')).toHaveText(
      `Undo steps: ${Number(history?.match(/\d+/)?.[0]) + 1}`
    )
    await result.scrollIntoViewIfNeeded()
    await page.screenshot({ path: info.outputPath('study-result.png') })
    await info.attach('starter-study-review', {
      contentType: 'application/json',
      body: JSON.stringify({
        url: page.url(),
        study: name,
        viewport: page.viewportSize(),
        dpr: 1,
        camera: 'default',
        previewTime: 8,
        selection: null,
        overlays: 'default grid and experiment inspector',
        pipeline: 'normal Features / original-part Worker / CUSTOM renderer',
        result: await result.innerText(),
        screenshots: ['study-preview.png', 'study-result.png']
      })
    })
  })
}

test('a focused interval keeps all workcell parts, reports real findings and replays the table penetration', async ({
  page
}, info) => {
  test.setTimeout(45_000)
  await page.goto('/?example=robot')
  await expect(page.getByRole('status')).toHaveText('Local runtime ready')
  await page.getByRole('button', { name: 'Experiments', exact: true }).click()
  await page.getByLabel('Experiment', { exact: true }).selectOption({
    label: 'Tool and table collision - r1'
  })
  await page.getByLabel('Start time (s)').fill('3.8')
  await page.getByLabel('End time (s)').fill('4.2')
  await page.keyboard.press('Tab')
  await expect(
    page.getByRole('button', { name: 'Run analysis', exact: true })
  ).toBeEnabled()
  const history = await page.getByTestId('history-depth').textContent()

  await page.getByRole('button', { name: 'Run analysis', exact: true }).click()
  await expect(page.getByTestId('preflight-report')).toContainText(
    'Ready for formal local analysis'
  )

  await viewResults(page)
  const result = page.getByTestId('analysis-result')
  const heading = result.getByRole('heading', {
    name: 'Issue found',
    exact: true
  })

  await expect(heading).toBeVisible({ timeout: 35_000 })
  await expect(result.getByLabel('User verdict')).toHaveText('does not meet')

  const field = (label: string) =>
    result
      .locator('.result-grid > div')
      .filter({ has: page.getByText(label, { exact: true }) })
      .locator('dd')

  await expect(field('Execution')).toHaveText('completed')
  await expect(field('Coverage')).toHaveText('complete')
  await expect(field('Finding / unresolved pairs')).toHaveText('2 / 0')
  await expect(field('Witness upper bound')).toHaveText('0.000 mm')
  await heading.scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath('collision-result.png') })
  await expect(field('Pairs with evidence')).toHaveText('46/46')
  // The retained-evidence section starts expanded; navigate its ordinary pages.
  const summaries: string[] = []

  const allPairs = result.getByRole('button', {
    name: 'Show all pairs',
    exact: true
  })

  if (await allPairs.count()) {
    await allPairs.click()
  }

  for (let pageIndex = 0; pageIndex < 3; pageIndex += 1) {
    summaries.push(
      ...(await result.locator('.evidence-pair > summary').allTextContents())
    )

    if (pageIndex < 2) {
      await result.getByRole('button', { name: 'Next pairs' }).click()
    }
  }

  expect(summaries).toHaveLength(46)
  expect(
    summaries.filter((text) =>
      /^(gripper|workpiece) - fixture table/.test(text)
    )
  ).toEqual([
    'gripper - fixture tablecomplete',
    'workpiece - fixture tablecomplete'
  ])
  await result
    .getByRole('button', {
      name: 'Show finding and unresolved pairs',
      exact: true
    })
    .click()
  const pair = result.locator('.evidence-pair').filter({
    has: page.locator('summary').filter({ hasText: /^gripper - fixture table/ })
  })

  await pair.locator('summary').click()
  await expect(pair.locator('.interval-evidence').first()).toContainText(
    'Collision - established penetration'
  )
  await pair.getByRole('button', { name: 'Replay pair', exact: true }).click()
  await expect(page.locator('.viewport-summary')).toContainText(
    'Historical run replay - 3.8000 s'
  )
  await expect(page.getByTestId('history-depth')).toHaveText(
    `Undo steps: ${Number(history?.match(/\d+/)?.[0]) + 1}`
  )
  await page.screenshot({ path: info.outputPath('collision-replay.png') })
  const recorded = await result.innerText()
  const canvas = page.getByTestId('workcell-canvas').locator('canvas')

  await canvas.hover()
  await page.mouse.wheel(0, -700)
  await expect(page.locator('.viewport-summary')).toContainText(
    'Historical run replay - 3.8000 s'
  )
  expect(await result.innerText()).toBe(recorded)
  await expect(page.getByTestId('history-depth')).toHaveText(
    `Undo steps: ${Number(history?.match(/\d+/)?.[0]) + 1}`
  )
  await page.screenshot({
    path: info.outputPath('collision-replay-closeup.png')
  })
  await pair.screenshot({
    path: info.outputPath('collision-evidence-detail.png')
  })
  await info.attach('collision-review', {
    contentType: 'application/json',
    body: JSON.stringify({
      url: page.url(),
      scope: 'files:e2e/__tests__/starter-experiments.spec.ts',
      study: 'Tool and table collision',
      viewport: page.viewportSize(),
      dpr: 1,
      camera: 'default',
      interval: [3.8, 4.2],
      replayTime: 3.8,
      highlightedBodies: ['gripper', 'fixture table'],
      overlays: 'default grid and historical pair highlights',
      result: await result.innerText(),
      pipeline: 'normal Features / original-part Worker / CUSTOM renderer',
      screenshots: [
        'collision-result.png',
        'collision-replay.png',
        'collision-replay-closeup.png',
        'collision-evidence-detail.png'
      ],
      closeup: 'Camera-only wheel deltaY -700 from default replay view'
    })
  })
})
