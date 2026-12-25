import type { Page } from '@playwright/test'

export async function download(page: Page, name: string): Promise<Buffer> {
  const pending = page.waitForEvent('download')

  await page.getByRole('button', { name, exact: true }).click()
  const stream = await (await pending).createReadStream()

  if (!stream) {
    throw new Error('Missing download stream')
  }

  const chunks: Buffer[] = []

  for await (const chunk of stream) {
    chunks.push(Buffer.from(chunk))
  }

  return Buffer.concat(chunks)
}
