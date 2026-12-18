// Use a separate diagnostic build with readable function names. Start the
// sampler after all preview assertions and stop before document verification.
export async function profileRelease(page, output) {
  const session = await page.context().newCDPSession(page)

  await session.send('Profiler.enable')
  await session.send('Profiler.setSamplingInterval', { interval: 250 })
  await page.exposeFunction('startReleaseProfile', async () => {
    await session.send('Profiler.start')
  })
  await page.exposeFunction('endReleaseProfile', async () => {
    const { profile } = await session.send('Profiler.stop')

    await session.detach()
    const frames = new Map(
      profile.nodes.map((node) => [
        node.id,
        node.callFrame.functionName || '(anonymous)'
      ])
    )
    const parents = new Map()

    for (const node of profile.nodes) {
      for (const child of node.children ?? []) {
        parents.set(child, node.id)
      }
    }

    const samples = new Map()

    for (const id of profile.samples ?? []) {
      const name = [id, parents.get(id), parents.get(parents.get(id))]
        .map((k) => frames.get(k))
        .filter(Boolean)
        .join(' <- ')

      samples.set(name, (samples.get(name) ?? 0) + 1)
    }

    const sources = new Map()
    const lines = []

    for (const { callFrame, positionTicks } of profile.nodes) {
      if (!positionTicks?.length || !callFrame.url) {
        continue
      }

      const file = output.find((asset) =>
        callFrame.url.endsWith('/' + asset.fileName)
      )

      if (!file?.code) {
        continue
      }

      if (!sources.has(file)) {
        sources.set(file, file.code.split('\n'))
      }

      for (const { line, ticks } of positionTicks) {
        lines.push({
          name: callFrame.functionName,
          ticks,
          line: sources.get(file)[line - 1]?.trim().slice(0, 120)
        })
      }
    }

    return {
      lines: lines.sort((a, b) => b.ticks - a.ticks).slice(0, 25),
      samples: profile.samples?.length,
      hotspots: [...samples].sort((a, b) => b[1] - a[1]).slice(0, 25)
    }
  })
}
