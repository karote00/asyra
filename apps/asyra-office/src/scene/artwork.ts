export interface ArtworkRegion {
  source: string
  /** Explicit authored print resolution; omitted photographic crops retain 64. */
  resolution?: number
  /** Printed image corners only, ordered top-left, top-right, bottom-right, bottom-left. */
  corners: readonly (readonly number[])[]
}
export interface ArtworkPixels {
  width: number
  height: number
  data: Uint8ClampedArray
}

/** Decode each authored source once during scene preparation, never in a camera update. */
export async function prepareArtwork(
  labels: readonly { artwork?: Pick<ArtworkRegion, 'source'> }[]
) {
  const result = new Map<string, ArtworkPixels>()
  const sources = new Set(
    labels.flatMap((l) => (l.artwork ? [l.artwork.source] : []))
  )

  await Promise.all(
    [...sources].map(async (source) => {
      const image = new Image()

      image.src = source
      await image.decode()
      const canvas = document.createElement('canvas')

      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      const context = canvas.getContext('2d')

      if (!context || !canvas.width || !canvas.height) {
        throw new Error('Artwork source cannot be decoded')
      }

      context.drawImage(image, 0, 0)
      result.set(source, {
        width: canvas.width,
        height: canvas.height,
        data: context.getImageData(0, 0, canvas.width, canvas.height).data
      })
    })
  )

  return result
}

/** Rectify only a printed picture interior; the paper and its mounting remain geometry. */
export function sampleArtwork(
  source: ArtworkPixels,
  corners: ArtworkRegion['corners'],
  size = 64
) {
  if (
    corners.length !== 4 ||
    corners.some(
      (p) =>
        p.length !== 2 ||
        p.some((v) => !Number.isFinite(v)) ||
        p[0] < 0 ||
        p[0] > source.width - 1 ||
        p[1] < 0 ||
        p[1] > source.height - 1
    )
  ) {
    throw new Error('Artwork corners must stay within the source image')
  }

  if (!Number.isInteger(size) || size < 2 || size > 512) {
    throw new Error('Invalid artwork resolution')
  }

  const albedo = new Array<number>(size * size * 4)
  const normals = new Array<number>(albedo.length)
  const [tl, tr, br, bl] = corners
  const { data, width, height } = source

  for (let y = 0; y < size; y++) {
    const v = y / (size - 1)

    for (let x = 0; x < size; x++) {
      const u = x / (size - 1)
      const px =
        (1 - v) * ((1 - u) * tl[0] + u * tr[0]) +
        v * ((1 - u) * bl[0] + u * br[0])
      const py =
        (1 - v) * ((1 - u) * tl[1] + u * tr[1]) +
        v * ((1 - u) * bl[1] + u * br[1])
      const x0 = Math.floor(px),
        y0 = Math.floor(py)
      const x1 = Math.min(x0 + 1, width - 1),
        y1 = Math.min(y0 + 1, height - 1)
      const fx = px - x0,
        fy = py - y0
      const a = (y0 * width + x0) * 4,
        b = (y0 * width + x1) * 4
      const c = (y1 * width + x0) * 4,
        d = (y1 * width + x1) * 4
      const index = (y * size + x) * 4

      for (let k = 0; k < 4; k++) {
        albedo[index + k] = Math.round(
          (1 - fy) * ((1 - fx) * data[a + k] + fx * data[b + k]) +
            fy * ((1 - fx) * data[c + k] + fx * data[d + k])
        )
      }

      normals[index] = 128
      normals[index + 1] = 128
      normals[index + 2] = 255
      normals[index + 3] = 255
    }
  }

  return { width: size, height: size, albedo, normals }
}
