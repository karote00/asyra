import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

test.use({ javaScriptEnabled: false })

for (const [route, source] of [
  ['/docs', 'index.md'],
  ['/docs/start/install-skill', 'start/install-skill.md'],
  ['/docs/start/create-design-app', 'start/create-design-app.md']
]) {
  test(`installation commands on ${route} copy verbatim without JavaScript`, async ({
    page
  }) => {
    const markdown = await readFile(
      new URL(`../../../../docs/public/${source}`, import.meta.url),
      'utf8'
    )
    const commands = [
      ...markdown.matchAll(/^```(?:sh|shell|bash)\n([\s\S]*?)\n```/gmu),
      ...markdown.matchAll(/`(npx [^`\n]+)`/gu)
    ].map((match) => match[1])

    expect(commands.length).toBeGreaterThan(0)
    await page.goto(route)

    const pasted = page.locator('textarea[data-test-paste]')

    await page.evaluate(() => {
      const textarea = document.createElement('textarea')

      textarea.setAttribute('data-test-paste', '')
      document.body.append(textarea)
    })
    const session = await page.context().newCDPSession(page)

    for (const command of commands) {
      const code = page.locator('code').filter({ hasText: command }).first()

      await expect(code).toBeVisible()
      expect(await code.innerText()).toBe(command)
      await pasted.fill('')
      await code.click()
      await code.evaluate((element) => {
        const range = document.createRange()

        range.selectNodeContents(element)
        const selection = window.getSelection()

        if (!selection) {
          throw new Error('Browser selection is unavailable')
        }

        selection.removeAllRanges()
        selection.addRange(range)
      })
      await session.send('Input.dispatchKeyEvent', {
        type: 'rawKeyDown',
        commands: ['Copy']
      })
      await pasted.focus()
      await session.send('Input.dispatchKeyEvent', {
        type: 'rawKeyDown',
        commands: ['Paste']
      })
      await expect(pasted).toHaveValue(command)
    }
  })
}
