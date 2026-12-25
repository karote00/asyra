import { createHash } from 'node:crypto'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

const articles = [
  {
    file: 'How-Much-Asyra',
    projects: ['selection', 'framework', 'preset', 'design'],
    snippets: 3
  },
  { file: 'Q031', projects: ['drag'], snippets: 1 },
  { file: 'Move-in-Parallel', projects: ['parallel'], snippets: 2 },
  { file: 'Input-Bindings', projects: ['bindings'], snippets: 2 }
]

async function expectPreview(page: Page, project: string, shapes: boolean) {
  const playground = page.locator('.pg')

  await expect(playground).toHaveAttribute('data-project', project)
  await expect(playground).not.toHaveAttribute('aria-busy')
  await expect(page.locator('.pg-notice')).toBeHidden()
  const frame = page.locator('iframe.current-preview')

  await expect(frame).toHaveAttribute('sandbox', 'allow-scripts')
  await expect(
    frame.contentFrame().locator(shapes ? '#live' : '#experiment')
  ).toHaveAttribute('data-ready', shapes ? project : 'true')
}

const firstArticle = '/blog/How-Much-Asyra'
const firstTitle = 'How much Asyra do you need?'

test('Blog opens the first article directly on desktop and mobile', async ({
  page
}) => {
  for (const width of [1440, 320]) {
    await page.setViewportSize({ width, height: 960 })
    for (const route of ['/', '/docs']) {
      await page.goto(route)
      if (width === 320) {
        await page
          .locator(
            route === '/' ? 'header summary' : 'header .navigation-trigger'
          )
          .click()
      }

      const link = page
        .locator('header')
        .getByRole('link', { name: 'Blog', exact: true })

      await expect(link).toHaveAttribute('href', firstArticle)
      await expect(
        page
          .getByRole('navigation', { name: 'Footer navigation' })
          .getByRole('link', { name: 'Blog', exact: true })
      ).toHaveAttribute('href', firstArticle)
      await link.click()
      await expect(page).toHaveURL(firstArticle)
      await expect(page.locator('h1')).toHaveText(firstTitle)
      await expect(page.locator('.library:visible')).toHaveCount(
        width === 320 ? 0 : 1
      )
      if (width === 320) {
        await page.locator('.mobile-index > summary').click()
      }

      const library = page.locator('.library:visible')

      await expect(library.locator('a')).toHaveCount(articles.length)
      for (const article of articles.slice(1)) {
        await expect(
          library.locator('a[href="' + article.file + '.html"]')
        ).toHaveCount(1)
      }

      expect(
        await page.evaluate(() => document.documentElement.scrollWidth)
      ).toBeLessThanOrEqual(width)
    }
  }
})

test('the Blog shortcut opens the first article without an index', async ({
  page
}) => {
  for (const path of ['/blog', '/blog/']) {
    await page.goto(path)
    await expect(page).toHaveURL(firstArticle)
    await expect(page.locator('h1')).toHaveText(firstTitle)
  }

  await expectPreview(page, 'selection', true)
  const library = page.locator('.library:visible')

  await library.scrollIntoViewIfNeeded()
  await expect(library).toBeInViewport({ ratio: 1 })
  await library.locator('summary', { hasText: 'Feature System' }).click()
  await library.getByRole('link', { name: 'Who gets the drag?' }).click()
  await expect(page).toHaveURL(/\/blog\/Q031(?:\.html)?$/)
  await expect(page.locator('h1')).toHaveText('Who gets the drag?')
  await page.locator('.mast a.current').click()
  await expect(page).toHaveURL(firstArticle)
  await expect(page.locator('h1')).toHaveText(firstTitle)
})

for (const { file, projects, snippets } of articles) {
  test(
    'blog article opens its sandboxed examples and readable code - ' + file,
    async ({ page }, testInfo) => {
      const violations: string[] = []

      page.on('pageerror', (error) => violations.push(error.message))
      page.on('console', (message) => {
        if (
          message.type() === 'error' &&
          /content security policy/i.test(message.text())
        ) {
          violations.push(message.text())
        }
      })
      await page.goto('/blog/' + file + '.html')
      const title = (await page.title()).replace(/ - Asyra Blog$/, '')

      await expect(page.locator('h1')).toHaveText(title)
      await expect(page.locator('.mast a.current')).toHaveAttribute(
        'href',
        firstArticle
      )
      for (const [index, project] of projects.entries()) {
        if (index > 0) {
          await page.locator('#tab-' + project).click()
        }

        await expectPreview(page, project, projects.length > 1)
      }

      const manifest = await page.request.get('/blog/Asyra-Examples-v18.json')
      const { checksums } = await manifest.json()

      for (const anchor of await page.locator('a[data-original]').all()) {
        const filename = await anchor.getAttribute('href')

        await anchor.scrollIntoViewIfNeeded()
        await expect(anchor).toBeInViewport()
        const [file] = await Promise.all([
          page.waitForEvent('download'),
          anchor.press('Enter')
        ])

        expect(file.suggestedFilename()).toBe(filename)
        const digest = createHash('sha256')

        for await (const chunk of await file.createReadStream()) {
          digest.update(chunk)
        }

        expect(digest.digest('hex')).toBe(checksums[file.suggestedFilename()])
      }

      await page.setViewportSize({ width: 390, height: 844 })
      const blocks = page.locator('.copy pre:has(.snippet-line)')

      await expect(blocks).toHaveCount(snippets)
      for (const block of await blocks.all()) {
        const minimum = await block.evaluate((pre) => {
          const luminance = (color: string) => {
            const [r, g, b] = (color.match(/\d+/g) ?? []).map((value) => {
              const v = Number(value) / 255

              return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
            })

            return 0.2126 * r + 0.7152 * g + 0.0722 * b
          }

          const background = getComputedStyle(pre).backgroundColor

          if (
            !background.startsWith('rgb(') ||
            pre.scrollWidth > pre.clientWidth + 1
          ) {
            return 0
          }

          const base = luminance(background)

          return Math.min(
            ...Array.from(pre.querySelectorAll('code, span'), (token) => {
              const ink = luminance(getComputedStyle(token).color)

              return (Math.max(base, ink) + 0.05) / (Math.min(base, ink) + 0.05)
            })
          )
        })

        expect(minimum).toBeGreaterThanOrEqual(4.5)
      }

      await blocks
        .first()
        .screenshot({ path: testInfo.outputPath(file + '-code.png') })
      expect(violations).toEqual([])
    }
  )
}

test('the standalone Design SDK example starts without the editor', async ({
  page
}) => {
  await page.goto('/blog/Three-Shapes-SDK.html')
  await expect(page.locator('#live')).toHaveAttribute('data-ready', 'design')
})

test('Run applies edits in a fresh preview and leaves the article intact', async ({
  page
}) => {
  await page.goto('/blog/Input-Bindings.html')
  await expectPreview(page, 'bindings', false)
  await page.locator('#edit-code').click()
  await page.selectOption('#files', 'app.js')
  const editor = page.locator('.cm-content')

  await editor.click()
  await editor.press('ControlOrMeta+End')
  await page.keyboard.insertText('\ndocument.body.dataset.edited = "yes"\n')
  await page.locator('#run-code').click()
  await expect(
    page.frameLocator('iframe.current-preview').locator('body')
  ).toHaveAttribute('data-edited', 'yes')
  await expect(page.locator('body')).not.toHaveAttribute('data-edited')
})
