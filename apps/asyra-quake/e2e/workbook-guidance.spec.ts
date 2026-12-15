import { expect, test, type Page, type TestInfo } from '@playwright/test'

const field = (page: Page, label: string) =>
  page.getByLabel(label, { exact: true })

const press = async (page: Page, name: string) => {
  const button = page.getByRole('button', { name, exact: true })

  await expect(button).toBeVisible()
  await button.click()
}

const open = async (page: Page, hash: string) => {
  await page.goto('/prepare.html' + hash)
  await expect(page.locator('main h1')).toHaveCount(1)
}

const capture = async (page: Page, info: TestInfo, name: string) => {
  await page.evaluate(() => document.fonts.ready)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    page.viewportSize()?.width
  )
  await page.screenshot({ path: info.outputPath(name + '.png') })
}

test.describe('Guided practice on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })
  test('the workbook opens directly with the exercise and keeps the district link', async ({
    page
  }) => {
    for (const route of ['#today', '?lang=en#card']) {
      await open(page, route)
      await expect(page.locator('main')).not.toContainText(
        /請用虛構資料，無即時警報或導航。|Fictional data only. No live alerts or navigation./
      )
      await expect(
        page.getByRole('link', { name: /街區模擬|District exercise/ })
      ).toBeVisible()
    }

    await expect(page.locator('main')).toContainText('No live information')
  })

  test('a solo example is editable, cancellable and never counts as a visit', async ({
    page
  }, info) => {
    await open(page, '#household')
    await press(page, '自己練習')
    await expect(field(page, '集合地點')).toHaveAccessibleDescription(/地名/)
    await expect(field(page, '入口或地標')).toHaveAccessibleDescription(
      /看得見/
    )
    await capture(page, info, 'solo')
    await press(page, '用晴川公園試填')
    await expect(field(page, '集合地點')).toHaveValue('晴川公園')
    await expect(field(page, '入口或地標')).toHaveValue(/時鐘/)
    await press(page, '取消')
    await page.locator('nav a[href="#card"]').click()
    await expect(page.locator('pre')).not.toContainText('晴川公園')
    await page.locator('nav a[href="#household"]').click()
    await press(page, '自己練習')
    await press(page, '用晴川公園試填')
    await field(page, '入口或地標').fill('北側門')
    await press(page, '下一步')
    await expect(field(page, '備用地點')).toHaveValue('')
    await press(page, '用圖書館試填')
    await expect(field(page, '複查日期')).toHaveAccessibleDescription(/走訪/)
    await capture(page, info, 'agreement')
    await press(page, '確認約定')
    await expect(
      page.getByRole('button', { name: '已走訪兩個地點' })
    ).toBeEnabled()
    await expect(field(page, '遇到什麼障礙？')).toHaveAccessibleDescription(
      /重新確認/
    )
    await page.locator('nav a[href="#card"]').click()
    await expect(page.locator('pre')).toContainText('北側門')
    await expect(page.locator('pre')).toContainText('圖書館正門')
    await expect(page.locator('pre')).not.toContainText('時鐘')
    await expect(page.getByText(/留存後再/)).toBeVisible()
    await page.emulateMedia({ media: 'print' })
    await expect(page.locator('main')).not.toContainText('用晴川公園試填')
    await expect(page.getByText(/留存後再/)).toBeHidden()
  })

  test('independent answers do not suggest a shared answer', async ({
    page
  }) => {
    await open(page, '#household')
    await press(page, '兩人輪流')
    for (const phase of [1, 2]) {
      await expect(page.getByText('用晴川公園試填')).toHaveCount(0)
      await expect(field(page, '集合地點')).toHaveValue('')
      await expect(field(page, '集合地點')).toHaveAccessibleDescription(/地名/)
      if (phase === 1) {
        await field(page, '集合地點').fill('橋邊公園')
        await field(page, '入口或地標').fill('長椅')
        await press(page, '下一步')
        await press(page, '換我回答')
      }
    }

    await expect(page.locator('main')).not.toContainText('橋邊公園')
  })

  test('nearby guidance follows the place and distinguishes a pending visit from a crossing', async ({
    page
  }, info) => {
    await open(page, '#neighborhood')
    const directory = page.getByText('去哪裡查附近的收容處所？', {
      exact: true
    })

    await expect(directory).toBeVisible()
    await directory.click()
    await expect(page.getByText(/ODS/)).toBeVisible()
    await expect(
      page.getByRole('link', { name: '臺北市名冊' })
    ).toHaveAttribute('target', '_blank')
    await directory.scrollIntoViewIfNeeded()
    await capture(page, info, 'directory')
    await press(page, '收容處所')
    await expect(field(page, '地點名稱')).toHaveAccessibleDescription(/名冊/)
    await expect(field(page, '上次走訪')).toHaveAccessibleDescription(/留白/)
    await field(page, '地點名稱').fill('晴川國小')
    await press(page, '儲存觀察紀錄')
    await expect(page.getByText('晴川國小 - 待走訪')).toBeVisible()
    await press(page, 'AED')
    await expect(field(page, '地點名稱')).toHaveAccessibleDescription(/樓層/)
    await expect(field(page, '地點名稱')).toHaveValue('')
    await capture(page, info, 'visit-help')
    await field(page, '主要路線經過').fill('公園路口、晴川橋')
    await field(page, '備用路線經過').fill('晴川橋，市場')
    await expect(page.getByText('共同經過 - 晴川橋')).toBeVisible()
    await expect(field(page, '需要無階梯通行')).toHaveAccessibleDescription(
      /清除/
    )
  })

  test('the home checklist gives a first action without marking evidence', async ({
    page
  }, info) => {
    await open(page, '#home')
    await expect(
      field(page, '床邊、窗邊或門口的家具')
    ).toHaveAccessibleDescription(/一件/)
    await press(page, 'AED')
    await expect(page.getByText(/先找出 AED/)).toBeVisible()
    await expect(field(page, '找到位置')).not.toBeChecked()
    await field(page, '找到位置').check()
    await expect(page.getByText(/確認.*拿到/)).toBeVisible()
    await expect(field(page, '已參加實作課')).not.toBeChecked()
    await expect(
      field(page, '證明有效期限（選填）')
    ).toHaveAccessibleDescription(/留白/)
    await capture(page, info, 'training-help')
  })

  test('examples teach the view and local voting without changing consent', async ({
    page
  }, info) => {
    await open(page, '#assessment')
    const guide = page.getByText('兩個模型怎麼看？', { exact: true })

    await expect(guide).toBeVisible()
    await guide.click()
    await expect(page.getByText(/同一層/)).toBeVisible()
    await page.getByText(/同一層/).scrollIntoViewIfNeeded()
    await capture(page, info, 'model-help')
    await open(page, '#community')
    await expect(field(page, '預定日期')).toHaveAccessibleDescription(/邀請/)
    await expect(
      page.getByRole('combobox', { name: '模擬票號', exact: true })
    ).toHaveAccessibleDescription(/已登記/)
    await expect(field(page, '同意此票用於本機課程統計')).not.toBeChecked()
    await expect(page.getByRole('button', { name: '加入統計' })).toBeDisabled()
    await capture(page, info, 'invite-help')
    await press(page, '我是住戶，直接選想學的課')
    await expect(page.getByRole('combobox', { name: '模擬票號' })).toBeFocused()
    const residentTopic = page.getByRole('combobox', { name: '主題' }).last()

    await residentTopic.selectOption('1')
    await expect(residentTopic).toHaveAccessibleDescription(/不用走樓梯/)
    await expect(field(page, '同意此票用於本機課程統計')).not.toBeChecked()
    await capture(page, info, 'resident')
  })
})

test('residents can ask first, then draft private notes from the chosen example without changing evidence', async ({
  page
}, info) => {
  await open(page, '#building')
  await expect(page.getByText(/這棟樓做過耐震評估嗎/)).toBeVisible()
  await expect(
    page.getByRole('combobox', { name: '耐震詳評', exact: true })
  ).toHaveValue('0')
  const documents = page.getByText('這四種文件怎麼分？', { exact: true })

  await expect(documents).toBeVisible()
  await documents.click()
  await expect(page.getByText(/申請人使用/)).toBeVisible()
  await documents.click()
  await press(page, '詳評')
  await expect(field(page, '文件、版本與頁次')).toHaveValue('')
  await press(page, '用詳評範例試填筆記')
  await expect(field(page, '文件、版本與頁次')).toHaveValue(/D2.*18/)
  await expect(field(page, '原文摘記')).toHaveValue(/側向輸入/)
  await expect(field(page, '想請教專業人員的問題')).toHaveValue(/施工影響/)
  await expect(
    page.getByRole('combobox', { name: '耐震詳評', exact: true })
  ).toHaveValue('0')
  await expect(field(page, '依據文件')).toHaveAccessibleDescription(/頁/)
  await expect(field(page, '預覽有效至')).toHaveValue('')
  await field(page, '原文摘記').fill('個人草稿')
  await press(page, '初評')
  await expect(field(page, '原文摘記')).toHaveValue('個人草稿')
  await expect(page.getByRole('button', { name: /範例試填筆記/ })).toHaveCount(
    0
  )
  await capture(page, info, 'building-help')
  await field(page, '預覽有效至').fill('2099-03-03')
  await press(page, '允許預覽')
  await page.emulateMedia({ media: 'print' })
  await expect(page.locator('pre')).toContainText('P1')
  await expect(page.locator('pre')).not.toContainText(/個人草稿|D2/)
  await expect(documents).toBeHidden()
  await capture(page, info, 'brief-print')
})

for (const locale of ['', '?lang=en']) {
  test(
    'all text and date fields have visible, linked instructions in ' +
      (locale || 'zh-TW'),
    async ({ page }) => {
      for (const section of ['home', 'building', 'neighborhood', 'community']) {
        await open(page, locale + '#' + section)
        const inputs = page.locator(
          'main input:not([type="checkbox"], [type="range"])'
        )

        expect(await inputs.count()).toBeGreaterThan(0)
        for (const input of await inputs.all()) {
          await expect(input).toHaveAccessibleName(/\S/)
          await expect(input).toHaveAccessibleDescription(/\S/)
          const id = await input.getAttribute('aria-describedby')

          await expect(page.locator('[id="' + id + '"]')).toBeVisible()
        }
      }
    }
  )
}
