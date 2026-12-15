import { expect, test, type Page } from '@playwright/test'
import { storageKey } from '../src/prepare/record'

const field = (page: Page, name: string) =>
  page.getByLabel(name, { exact: true })

const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true })

const notice = (page: Page) => page.getByRole('status', { name: '編輯狀態' })

const stored = (page: Page) =>
  page.evaluate((key) => localStorage.getItem(key), storageKey)

async function open(page: Page, id: string) {
  await page.goto('/prepare.html#' + id)
  await expect(page.locator('nav [aria-current]')).toHaveAttribute(
    'href',
    '#' + id
  )
  await page.evaluate(() => document.fonts.ready)
}

test('visible map markers and the lower list do not pull the reader back up', async ({
  page
}, info) => {
  await page.setViewportSize({ width: 1280, height: 850 })
  await open(page, 'neighborhood')
  await page.evaluate(() => window.scrollTo(0, 235))

  const offset = () => page.evaluate(() => window.scrollY)

  const top = await offset()

  expect(top).toBeGreaterThan(180)
  for (const site of ['收容處所', '備用地點', '供水站']) {
    const marker = button(page, site)

    await expect(marker).toBeInViewport({ ratio: 1 })
    await marker.click()
    await expect(page.locator('#visit-label')).toContainText(site)
    expect(await offset()).toBe(top)
  }

  await page.screenshot({ path: info.outputPath('map-reading.png') })
  await page.getByText('所有地點清單', { exact: true }).click()
  const item = page.getByRole('button', { name: /^診所 -/ })

  await item.scrollIntoViewIfNeeded()
  const listTop = await offset()

  await item.click()
  await expect(page.locator('#visit-label')).toContainText('診所')
  expect(await offset()).toBe(listTop)
})

test('the equipment panel changes its checks and keeps four separate training records', async ({
  page
}, info) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, 'home')
  for (const [i, [name, question]] of [
    ['避難包', '放在哪裡'],
    ['AED', '哪一層'],
    ['滅火器', '哪個位置'],
    ['照明設備', '停電時']
  ].entries()) {
    await button(page, name).click()
    const group = page.getByRole('group', { name: name + '檢查' })

    await expect(group).toBeVisible()
    await expect(group).toContainText(question)
    await expect(field(page, '找到位置')).not.toBeChecked()
    const issuer = field(page, '訓練單位（選填）')

    await expect(issuer).toHaveValue('')
    await issuer.fill('課程' + i)
    if (i === 1) {
      await field(page, '找到位置').check()
      await group.scrollIntoViewIfNeeded()
      await page.screenshot({ path: info.outputPath('equipment.png') })
    }
  }

  await button(page, 'AED').click()
  await expect(field(page, '訓練單位（選填）')).toHaveValue('課程1')
  await expect(page.getByLabel(/找到位置/)).toBeChecked()
})

test('default playback moves both actual roofs each frame and manual steps stay exact', async ({
  page
}, info) => {
  const origin = new Date('2026-10-01T00:00:00Z')

  await page.clock.install({ time: origin })
  await open(page, 'assessment')
  await page.clock.pauseAt(new Date(origin.getTime() + 30000))

  const roofs = () =>
    page
      .getByRole('article')
      .evaluateAll((nodes) =>
        nodes.map((node) =>
          node
            .querySelector('svg g:last-of-type path:last-of-type')
            ?.getAttribute('d')
        )
      )

  const start = await roofs()

  expect(start).toHaveLength(2)
  await button(page, '播放').click()
  const frames = [start]

  for (let i = 0; i < 8; i++) {
    await page.clock.runFor(16)
    frames.push(await roofs())
  }

  for (let i = 0; i < 2; i++) {
    expect(new Set(frames.map((f) => f[i])).size).toBeGreaterThanOrEqual(8)
  }

  await expect(page.locator('nav [aria-current]')).toHaveText('房屋怎麼晃')
  await expect(page.getByRole('article').first()).toContainText('步驟 12')
  await button(page, '暫停').click()
  const stopped = await roofs()

  await page.clock.runFor(320)
  expect(await roofs()).toEqual(stopped)
  await field(page, '分析進度').fill('12')
  expect(await roofs()).toEqual(start)
  await field(page, '分析進度').fill('20')
  await expect(page.getByRole('article').first()).toContainText('步驟 20')
  await expect(page.getByRole('article').first()).not.toContainText('NaN')
  await page.screenshot({ path: info.outputPath('motion-step.png') })
  await button(page, '播放').click()
  await page.clock.runFor(160)
  await expect(page.getByRole('article').first()).toContainText('步驟 0')
  await field(page, '分析進度').fill('19')
  await button(page, '播放').click()
  await page.clock.runFor(512)
  await expect(button(page, '播放')).toBeVisible()
  await expect(page.getByRole('article').first()).toContainText('步驟 20')
})

test('session, opt-in autosave, failure and recovery are reported beside the work', async ({
  page
}, info) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, 'home')
  const plan = field(page, '平時由誰接送？')

  await plan.fill('阿姨')
  await expect(notice(page)).toContainText('重新整理會消失')
  await expect(notice(page)).toContainText('備用')
  await expect(notice(page)).toBeInViewport({ ratio: 1 })

  const visible = async () => {
    const fieldBox = await plan.boundingBox()
    const message = await notice(page).boundingBox()

    expect(
      fieldBox && message && fieldBox.y + fieldBox.height <= message.y
    ).toBe(true)
  }

  await visible()
  expect(await stored(page)).toBeNull()
  await page.screenshot({ path: info.outputPath('session.png') })
  await button(page, '保留在本機').click()
  await expect(notice(page)).toContainText('本機自動儲存')
  await plan.fill('哥哥')
  await expect(notice(page)).toContainText('未上傳')
  await expect(notice(page)).toContainText('已存')
  const good = await stored(page)

  expect(good).toContain('哥哥')
  await page.reload()
  await expect(plan).toHaveValue('哥哥')
  await page.evaluate(() => {
    const write = Storage.prototype.setItem

    Storage.prototype.setItem = () => {
      Storage.prototype.setItem = write
      throw Error('Full')
    }
  })
  await plan.fill('舅舅')
  await expect(notice(page)).toContainText('儲存失敗')
  expect(await stored(page)).toBe(good)
  await button(page, '重試儲存').click()
  await expect(notice(page)).toContainText('本機自動儲存')
  expect(await stored(page)).toContain('舅舅')
  await visible()
  await page.screenshot({ path: info.outputPath('autosave.png') })
})

test('drafts require their own confirmation and are never labelled as saved', async ({
  page
}, info) => {
  await open(page, 'neighborhood')
  await button(page, '存到本機').click()
  const good = await stored(page)

  await field(page, '地點名稱').fill('晴川圖書館')
  await expect(notice(page)).toContainText('草稿')
  await expect(notice(page)).toContainText('儲存觀察紀錄')
  await expect(notice(page)).not.toContainText('已存')
  expect(await stored(page)).toBe(good)
  await button(page, '儲存觀察紀錄').click()
  await expect(notice(page)).toContainText('已存')
  expect(await stored(page)).toContain('晴川圖書館')
  await page.locator('nav a[href="#building"]').click()
  await expect(notice(page)).toHaveCount(0)
  await field(page, '想請教專業人員的問題').fill('何時說明？')
  await expect(notice(page)).toContainText('私人筆記')
  await field(page, '依據文件').fill('會議紀錄')
  await expect(notice(page)).toContainText('新增階段紀錄')
  await expect(notice(page)).not.toContainText('已存')
  expect(await stored(page)).not.toContain('會議紀錄')
  const record = button(page, '新增階段紀錄')

  await expect(record).toBeInViewport({ ratio: 1 })
  await expect(notice(page)).toBeInViewport({ ratio: 1 })
  const visibleAction = await record.evaluate((element) => {
    const rect = element.getBoundingClientRect()

    return element.contains(
      document.elementFromPoint(
        rect.x + rect.width / 2,
        rect.y + rect.height / 2
      )
    )
  })

  expect(visibleAction).toBe(true)
  await page.screenshot({ path: info.outputPath('draft.png') })
  await page.emulateMedia({ media: 'print' })
  await expect(notice(page)).toBeHidden()
})

test('separate household answers, practice votes and invitations explain what happens next', async ({
  page
}) => {
  await open(page, 'household')
  await button(page, '兩人輪流').click()
  await field(page, '集合地點').fill('我的公園')
  await field(page, '入口或地標').fill('松樹下')
  await expect(notice(page)).toContainText('下一步')
  await button(page, '存到本機').click()
  await expect(notice(page)).toContainText('草稿')
  expect(await stored(page)).not.toContain('松樹下')
  await button(page, '下一步').click()
  await expect(notice(page)).toHaveCount(0)
  await expect(page.locator('main')).not.toContainText('松樹下')
  await button(page, '取消').click()
  await page.locator('nav a[href="#community"]').click()
  await field(page, '預定日期').fill('2099-01-01')
  await expect(notice(page)).toContainText('自行分享')
  const before = await stored(page)

  await field(page, '同意此票用於本機課程統計').check()
  await expect(notice(page)).toContainText('加入統計')
  expect(await stored(page)).toBe(before)
  await button(page, '加入統計').click()
  await expect(notice(page)).toContainText('已計入')
  await button(page, '關閉編輯狀態').click()
  await expect(notice(page)).toHaveCount(0)
  await button(page, '撤回同意').click()
  await expect(notice(page)).toContainText('已撤回')
  expect(await stored(page)).toBe(before)
})
