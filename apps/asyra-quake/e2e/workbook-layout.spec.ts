import { expect, test, type Page, type TestInfo } from '@playwright/test'

async function visit(page: Page, path: string, width: number, height: number) {
  if (
    page.viewportSize()?.width !== width ||
    page.viewportSize()?.height !== height
  ) {
    await page.setViewportSize({ width, height })
  }

  await page.goto('/prepare.html' + path, { waitUntil: 'load' })
  await expect(page.locator('nav [aria-current="page"]')).toHaveAttribute(
    'href',
    '#' + path.split('#')[1]
  )
  await expect(page.locator('main h1')).toBeAttached()
  await page.evaluate(() => document.fonts.ready)
}

async function capture(page: Page, info: TestInfo, name: string) {
  await expect(page.locator('nav')).toHaveCount(1)
  await page.screenshot({ path: info.outputPath(name + '.png') })
  if (
    await page.evaluate(
      () => document.documentElement.scrollHeight > innerHeight
    )
  ) {
    await page.evaluate(() =>
      window.scrollTo(0, document.documentElement.scrollHeight)
    )
    await page.screenshot({ path: info.outputPath(name + '-end.png') })
    await page.evaluate(() => window.scrollTo(0, 0))
  }
}

for (const [width, height] of [
  [1280, 800],
  [340, 700],
  [390, 844]
]) {
  test.describe('First visit at ' + width, () => {
    test.use({ viewport: { width, height } })
    test('the first screen starts with the entrance decision', async ({
      page
    }, info) => {
      await visit(page, '#today', width, height)
      await capture(page, info, 'today-' + width)
      await expect(page.locator('main h1')).toContainText('公園')
      expect(await page.locator('main').innerText()).not.toContain('今天練什麼')
      const launch = page.locator('main a[href="#household"]')

      await expect(launch).toHaveCount(1)
      await expect(launch).toBeInViewport({ ratio: 1 })
      await expect(page.getByRole('img', { name: /公園/ })).toBeInViewport({
        ratio: 0.95
      })
      await expect(page.locator('nav [aria-current]')).toHaveText('今天')
      const y = await page
        .locator('main h1')
        .evaluate((el) => el.getBoundingClientRect().y)

      expect(y).toBeLessThan(width > 1000 ? 235 : 280)
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth)
      ).toBe(width)
    })
  })
}

for (const [width, height] of [
  [1280, 820],
  [360, 780]
]) {
  test.describe('Workbook at ' + width, () => {
    test.use({ viewport: { width, height } })
    test('the workbook leads with each task and shows both frames above the fold', async ({
      page
    }, info) => {
      for (const id of [
        'household',
        'home',
        'neighborhood',
        'building',
        'assessment',
        'community',
        'card'
      ]) {
        await visit(page, '#' + id, width, height)
        await expect(page.locator('main h1')).toHaveCount(1)
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
          id
        ).toBe(width)
        await capture(page, info, id + '-' + width)
        if (id === 'assessment') {
          const frames = page
            .locator('article svg[role="img"]')
            .filter({ has: page.locator('path[stroke-dasharray]') })

          await expect(frames).toHaveCount(2)
          for (const frame of await frames.all()) {
            await expect(frame).toBeInViewport({ ratio: 0.98 })
          }

          await expect(
            page.getByRole('button', { name: '播放', exact: true })
          ).toBeInViewport({ ratio: 1 })
        }
      }
    })
  })
}

test('an agreement changes the next action and an old card leads back to a fresh copy', async ({
  page
}, info) => {
  await visit(page, '?lang=en#household', 390, 844)

  const action = (name: string) =>
    page.getByRole('button', { name, exact: true })

  await action('Practice alone').click()
  await page.getByLabel('Place', { exact: true }).fill('West park')
  await page.getByLabel('Entrance or landmark').fill('Library')
  await action('Continue').click()
  await page.getByLabel('Backup place').fill('Ball field')
  await action('Confirm agreement').click()

  const go = (name: string) =>
    page.locator('nav').getByRole('link', { name, exact: true }).click()

  await go('Today')
  await expect(page.locator('main h1')).toContainText('West park')
  await expect(
    page.getByRole('link', { name: 'Check both places' })
  ).toBeVisible()
  await go('Family card')
  await action('I kept this version').click()
  await go('Meet')
  await action('I checked both places').click()
  await go('Today')
  await expect(page.locator('main')).not.toContainText('West park')
  await expect(page.locator('main h1')).toContainText('Remember both places')
  await expect(page.locator('nav')).toBeInViewport({ ratio: 1 })
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
  await capture(page, info, 'returning')
  await expect(
    page.getByRole('link', { name: 'Practice recall' })
  ).toBeVisible()
  await page.getByRole('link', { name: 'Replace old card' }).click()
  await expect(page.locator('pre')).toContainText('Library')
  await page.emulateMedia({ media: 'print' })
  await expect(page.locator('nav')).toBeHidden()
  await capture(page, info, 'printed')
})

test('a phone user can edit two map locations without mixing their drafts', async ({
  page
}, info) => {
  await visit(page, '?lang=en#neighborhood', 360, 760)

  const button = (name: string) =>
    page.getByRole('button', { name, exact: true })

  await button('AED').click()
  const name = page.getByLabel('Place name')

  await expect(
    page.getByRole('heading', { name: 'AED - Visit notes' })
  ).toBeInViewport({ ratio: 1 })
  await expect(name).toBeInViewport({ ratio: 1 })
  await name.fill('Lobby')
  await page.getByLabel('Last visit').fill('2026-01-01')
  await button('Back to map').click()
  await expect(button('AED')).toBeFocused()
  await button('Water').click()
  await expect(name).toHaveValue('')
  await name.fill('Community hall')
  await button('Save observation').click()
  await button('Back to map').click()
  await button('AED').click()
  await expect(name).toHaveValue('Lobby')
  await expect(page.getByLabel('Last visit')).toHaveValue('2026-01-01')
  await page.screenshot({ path: info.outputPath('edit-place.png') })
  await page.getByLabel('Step-free access needed').check()
  await expect(page.getByLabel('Last visit')).toHaveValue('')
  await expect(name).toHaveValue('Lobby')
  await page.locator('nav a[href="#today"]').click()
  await page.locator('nav a[href="#neighborhood"]').click()
  await button('AED').click()
  await expect(name).toHaveValue('')
  await button('Water').click()
  await expect(name).toHaveValue('Community hall')
})

test('two residents can pick an entrance without retyping or losing their backup', async ({
  page
}, info) => {
  await visit(page, '#household', 390, 844)

  const button = (name: string) =>
    page.getByRole('button', { name, exact: true })

  const answer = async (entrance: string) => {
    await page.getByLabel('集合地點').fill('晴川公園')
    await page.getByLabel('入口或地標').fill(entrance)
    await button('下一步').click()
  }

  await button('兩人輪流').click()
  await answer('牌樓')
  await button('換我回答').click()
  await expect(page.locator('main')).not.toContainText('牌樓')
  await answer('時鐘')
  await page.getByLabel('備用地點', { exact: true }).fill('圖書館')
  const choice = page.getByRole('button', { name: /時鐘/ })

  await expect(choice).toBeVisible()
  await choice.click()
  await expect(page.getByLabel('約定入口')).toHaveValue('時鐘')
  await expect(page.getByLabel('備用地點', { exact: true })).toHaveValue(
    '圖書館'
  )
  await capture(page, info, 'chosen')
  await button('確認約定').click()
  await expect(page.locator('h1')).toContainText('晴川公園 / 時鐘')
  await button('已走訪兩個地點').click()
  await expect(page.locator('main')).not.toContainText('時鐘')
  await button('查看約定').click()
  await expect(page.locator('h1')).toContainText('時鐘')
  await button('清除').click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(page.locator('h1')).toContainText('時鐘')
})
