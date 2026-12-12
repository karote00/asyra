import { test, expect } from '@playwright/test'

// Opt-in, continuous UI evidence. No model mutation or camera setup APIs.
test.use({ video: { mode: 'on', size: { width: 1440, height: 960 } } })
test('record direct creation without setup', async ({ page }, info) => {
  test.skip(
    process.env.MODEL_RECORD_CREATION !== '1',
    'Explicit recording only'
  )
  test.setTimeout(180000)
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  // Recording-only pointer marker; it cannot receive input or alter app state.
  await page.evaluate(() => {
    const marker = document.createElement('div')

    marker.style.cssText =
      'position:fixed;width:20px;height:20px;border:2px solid #e04040;border-radius:50%;pointer-events:none;z-index:2147483647;transform:translate(-50%,-50%)'
    document.body.append(marker)
    document.addEventListener('pointermove', (event) => {
      marker.style.left = `${event.clientX}px`
      marker.style.top = `${event.clientY}px`
    })
    document.addEventListener('pointerdown', () => {
      marker.style.background = '#e0404070'
    })
    document.addEventListener('pointerup', () => {
      marker.style.background = 'transparent'
    })
  })
  for (const scene of ['empty', 'taipei']) {
    if (scene === 'taipei') {
      await page.click('#taipei')
      await expect(page.locator('#status')).toContainText(
        'public-source reconstruction'
      )
    }

    await page.waitForTimeout(1500)
    for (const tool of ['box', 'cylinder']) {
      for (const action of ['drag', 'click']) {
        await page.click(`#create-${tool}`)
        await page.waitForTimeout(500)
        const box = await page.locator('#viewport').boundingBox()

        if (!box) {
          throw new Error('Missing viewport')
        }

        const x = box.x + box.width * 0.28
        const y = box.y + box.height * 0.4

        await page.mouse.move(x, y, { steps: 12 })
        await page.mouse.down()
        await page.waitForTimeout(500)
        if (action === 'drag') {
          for (let step = 1; step <= 30; step++) {
            await page.mouse.move(x + step * 5, y + step * 2)
            await page.waitForTimeout(35)
          }
        }

        await page.screenshot({
          path: info.outputPath(`${scene}-${tool}-${action}.png`)
        })
        await page.mouse.up()
        await page.waitForTimeout(1200)
        await page.click('#undo')
        await page.waitForTimeout(300)
      }
    }
  }
})
