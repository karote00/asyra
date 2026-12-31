import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { blogArticles } from '../../lib/blog-entry.mjs'

const playgroundArticles = [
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

const firstArticle = '/blog/Asyra'
const firstTitle = 'Asyra'

test('Blog opens the first article directly on desktop and mobile', async ({
  page
}, testInfo) => {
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
      if (route === '/') {
        await page.screenshot({
          path: testInfo.outputPath(`article-${width}.png`)
        })
      }
      if (width === 320) {
        await page.locator('.mobile-index > summary').click()
      }

      const library = page.locator('.library:visible')

      const links = library.locator('a')

      await expect(links).toHaveCount(blogArticles.length)
      await expect(links.first()).toHaveText(firstTitle)
      await expect(links.first()).toHaveAttribute('aria-current', 'page')
      for (const article of playgroundArticles) {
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

  await expect(page.locator('.copy p').first()).toHaveText(
    'I know this might sound silly.'
  )
  await expect(page.locator('.copy hr')).toHaveCount(2)
  await expect(
    page.locator('script:not([type="application/ld+json"]), iframe')
  ).toHaveCount(0)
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

async function exerciseProjects(page: Page, projects: string[]) {
  for (const [index, project] of projects.entries()) {
    if (index > 0) {
      await page.locator('#tab-' + project).click()
    }

    await expectPreview(page, project, projects.length > 1)
  }
}

for (const { file, projects, snippets } of playgroundArticles) {
  test(
    'original single file works offline - ' + file,
    async ({ page, context }) => {
      const source = path.resolve(
        import.meta.dirname,
        '../../public/blog',
        file + '.html'
      )

      await context.setOffline(true)
      await page.goto(pathToFileURL(source).href)
      await exerciseProjects(page, projects)
    }
  )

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
      const libraries = page.locator('.library')

      await expect(libraries).toHaveCount(2)
      for (const library of await libraries.all()) {
        const pinned = library.locator('a').first()

        await expect(pinned).toHaveText(firstTitle)
        await expect(pinned).toHaveAttribute('href', 'Asyra.html')
      }
      await exerciseProjects(page, projects)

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

test('a corrupt data response cannot start the Playground and readers can retry', async ({
  page
}, testInfo) => {
  await page.route(
    '**/blog/playground-*.json',
    (route) =>
      route.fulfill({
        contentType: 'application/json',
        body: '{}'
      }),
    { times: 1 }
  )
  await page.goto('/blog/How-Much-Asyra')
  await expect(page.locator('h1')).toHaveText('How much Asyra do you need?')

  // Next serves the standalone release with no JSON request.
  if (testInfo.config.configFile?.endsWith('playwright.static.config.ts')) {
    const retry = page.getByRole('button', { name: 'Retry Playground' })

    await expect(retry).toBeVisible()
    await expect(page.locator('iframe.current-preview')).toHaveCount(0)
    await expect(page.locator('#playground-data')).toBeEmpty()
    await retry.click()
  }

  await expectPreview(page, 'selection', true)
})

test('Run and Auto-run isolate edits and download a working offline project', async ({
  page,
  context
}, testInfo) => {
  await page.goto('/blog/Input-Bindings.html')
  await expectPreview(page, 'bindings', false)
  await page.locator('#edit-code').click()
  await page.selectOption('#files', 'app.js')
  const editor = page.locator('.cm-content')
  const source = await page
    .locator('#playground-data')
    .evaluate(
      (data) => JSON.parse(data.textContent!).list[0].files['app.js'] as string
    )
  const edited = source + '\ndocument.body.dataset.edited = "yes"\n'

  await editor.press('ControlOrMeta+a')
  await page.keyboard.insertText(edited)
  await page.locator('#run-code').click()
  await expect(
    page.frameLocator('iframe.current-preview').locator('body')
  ).toHaveAttribute('data-edited', 'yes')
  await expect(page.locator('body')).not.toHaveAttribute('data-edited')
  await page.locator('#auto-run').check()
  await editor.press('ControlOrMeta+a')
  await page.keyboard.insertText(
    edited + 'document.body.dataset.automatic = "yes"\n'
  )
  await expect(
    page.frameLocator('iframe.current-preview').locator('body')
  ).toHaveAttribute('data-automatic', 'yes')

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#download-project').click()
  ])
  const zip = await download.path()
  const file = testInfo.outputPath('standalone.html')

  expect(
    execFileSync('unzip', ['-p', zip, 'app.js'], { encoding: 'utf8' })
  ).toContain('document.body.dataset.automatic = "yes"')
  await writeFile(
    file,
    execFileSync('unzip', ['-p', zip, 'standalone.html'], {
      maxBuffer: 16 * 1024 * 1024
    })
  )
  await context.setOffline(true)
  await page.goto(pathToFileURL(file).href)
  await expect(page.locator('body')).toHaveAttribute('data-edited', 'yes')
  await expect(page.locator('body')).toHaveAttribute('data-automatic', 'yes')
})
