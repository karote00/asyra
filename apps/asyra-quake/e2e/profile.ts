import type { Page, TestInfo } from '@playwright/test'
import { writeFile } from 'node:fs/promises'

// Opt-in sampling is separate from uninstrumented FPS evidence. Filter the
// stack to the longest observed animation frame, including browser stalls.
export async function profile(page: Page, info: TestInfo) {
  const session = await page.context().newCDPSession(page)

  await session.send('Profiler.enable')
  await session.send('Profiler.start')
  const begin = await page.evaluate(() => performance.now())

  return async (stall?: { at: number; duration: number }) => {
    const { profile } = await session.send('Profiler.stop')

    await session.detach()
    if (!stall) {
      return
    }

    const parents = new Map<number, number>()
    const samples = new Map<number, number>()
    const nodes = new Map(profile.nodes.map((node) => [node.id, node]))

    for (const node of profile.nodes) {
      for (const id of node.children ?? []) {
        parents.set(id, node.id)
      }
    }

    let time = begin

    for (const [i, id] of (profile.samples ?? []).entries()) {
      const duration = (profile.timeDeltas?.[i] ?? 0) / 1000

      time += duration
      if (time >= stall.at && time - duration < stall.at + stall.duration) {
        samples.set(id, (samples.get(id) ?? 0) + duration)
      }
    }

    const leaders = [...samples]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([id, total]) => {
        const stack: string[] = []
        let cursor: number | undefined = id

        while (cursor && stack.length < 12) {
          const frame = nodes.get(cursor)?.callFrame

          stack.push(
            (frame?.functionName || 'anonymous') +
              ' ' +
              frame?.url.split('/').pop() +
              ' ' +
              frame?.lineNumber +
              ' ' +
              frame?.columnNumber
          )
          cursor = parents.get(cursor)
        }

        return { total, stack }
      })

    await writeFile(
      info.outputPath('longest-frame.json'),
      JSON.stringify({ stall, leaders }, null, 2) + '\n'
    )
  }
}
