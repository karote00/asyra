import { expect, test } from '@playwright/test'
test('commits and undoes one head gesture within the supported optical plane', async ({
  page
}) => {
  await page.goto('/?example=lithography')
  await page.getByText('Projection heads and scan', { exact: true }).click()
  const input = page.getByLabel('Head x (µm)'),
    head = page.getByRole('button', { name: 'Move head 1' })

  await expect(input).toHaveValue('-0.48')
  const rect = await head.locator('text').boundingBox()

  if (!rect) {
    throw Error('Head grip is unavailable')
  }

  const x = rect.x + rect.width / 2,
    y = rect.y + rect.height / 2

  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x - 48, y - 12, { steps: 10 })
  await page.mouse.up()
  await expect(input).not.toHaveValue('-0.48')
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(input).toHaveValue('-0.48')
  await expect(page.getByLabel('Head height (µm)')).toHaveValue('8.00')
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 26, y + 10)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(input).toHaveValue('-0.48')
  await expect(
    page.getByRole('button', { name: 'Undo', exact: true })
  ).toBeDisabled()
})

test('aims each projection head along its rendered ray and keeps the labels level', async ({
  page
}, info) => {
  await page.goto('/?example=lithography')
  const scene = page.getByLabel('Light projection and resist cross-section')

  const head = (index: number) =>
    scene.getByRole('button', { name: 'Move head ' + index })

  async function checkAim(index: number, sign: number) {
    const geometry = await head(index).evaluate((group) => {
      const body = Array.from(group.querySelectorAll('rect')).at(-1)
      const ray = group.parentElement?.querySelector('line')
      const label = group.querySelector('text')?.getScreenCTM()
      const pose = body?.getScreenCTM()

      if (!ray || !body || !pose || !label) {
        throw Error('Missing optical head geometry')
      }

      const rayPose = ray.getScreenCTM()

      if (!rayPose) {
        throw Error('Missing beam transform')
      }

      const origin = new DOMPoint(
        ray.x1.baseVal.value,
        ray.y1.baseVal.value
      ).matrixTransform(rayPose)
      const end = new DOMPoint(
        ray.x2.baseVal.value,
        ray.y2.baseVal.value
      ).matrixTransform(rayPose)
      const bounds = body.getBBox()
      const face = new DOMPoint(
        bounds.x + bounds.width / 2,
        bounds.y + bounds.height
      ).matrixTransform(pose)

      return {
        bodyAngle: Math.atan2(pose.c, pose.d),
        rayAngle: Math.atan2(end.x - origin.x, end.y - origin.y),
        gap: Math.hypot(face.x - origin.x, face.y - origin.y),
        labelAngle: Math.atan2(label.b, label.a)
      }
    })

    expect(Math.sign(geometry.rayAngle)).toBe(sign)
    expect(geometry.bodyAngle).toBeCloseTo(geometry.rayAngle, 4)
    expect(geometry.gap).toBeLessThan(0.02)
    expect(geometry.labelAngle).toBeCloseTo(0, 5)

    return geometry.bodyAngle
  }

  await checkAim(1, 1)
  await checkAim(2, -1)
  await scene.screenshot({ path: info.outputPath('aligned-heads.png') })
  await page.setViewportSize({ width: 390, height: 844 })
  await checkAim(1, 1)
  await checkAim(2, -1)
  await scene.screenshot({ path: info.outputPath('narrow-heads.png') })
  await page.getByText('Projection heads and scan', { exact: true }).click()
  const tilt = page.getByLabel('Tilt (mrad)')

  for (const mrad of [0, -100, 100]) {
    await tilt.fill(String(mrad))
    await tilt.press('Enter')
    await checkAim(1, Math.sign(mrad))
  }

  await page
    .getByRole('combobox', { name: 'Projection head', exact: true })
    .selectOption('1')
  await tilt.fill('75')
  await tilt.press('Enter')
  const angle = await checkAim(2, 1)

  await page.getByRole('button', { name: 'Run lithography' }).click()
  await page.getByRole('button', { name: 'Development', exact: true }).click()
  const held = await head(2)
    .locator('rect')
    .last()
    .evaluate((body) => {
      if (!(body instanceof SVGRectElement)) {
        throw Error('Missing unlit head')
      }

      const pose = body.getScreenCTM()

      if (!pose) {
        throw Error('Missing unlit head transform')
      }

      return Math.atan2(pose.c, pose.d)
    })

  expect(held).toBeCloseTo(angle, 4)
})
