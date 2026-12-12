// Send the decompressed bytes by ownership transfer, without copying the scene.
self.onmessage = async ({ data: url }: MessageEvent<string>) => {
  try {
    const response = await fetch(url)

    if (!response.ok || !response.body) {
      throw new Error('Failed to load Office scene')
    }

    const stream = response.body.pipeThrough(new DecompressionStream('gzip'))
    const bytes = await new Response(stream).arrayBuffer()

    self.postMessage(bytes, { transfer: [bytes] })
  } catch (error) {
    self.postMessage(
      error instanceof Error ? error.message : 'Scene decompression failed'
    )
  }
}
