import type { SharedPublication } from '@asyra/factory'
import type { CoreRawData } from '@asyra/utils'
import { assetIdentity, referencedAssets, type Assets } from '../assets/store'
import { publicationAssets } from './publication-assets'

export function documentAssets(
  { endpoint, fileId }: { endpoint: string; fileId: string },
  assets: Assets
) {
  const stored = new Set<string>()

  const address = (id: string) => {
    if (!/^image-[a-f0-9]{64}$/.test(id)) {
      throw new Error('Invalid image identity')
    }

    const url = new URL('/api/document-assets', endpoint)

    url.protocol = url.protocol === 'wss:' ? 'https:' : 'http:'
    url.searchParams.set('fileId', fileId)
    url.searchParams.set('sha256', id.slice(6))

    return url
  }

  const prepare = async (ids: readonly string[]) => {
    for (const id of ids) {
      if (assets.has(id)) {
        continue
      }

      const cached = await assets.read(id)

      if (cached && (await assetIdentity(cached)) === id) {
        await assets.prepare([id])
        continue
      }

      const response = await fetch(address(id))

      if (!response.ok) {
        throw new Error('Could not fetch image ' + id)
      }

      const blob = await response.blob()

      if ((await assetIdentity(blob)) !== id) {
        throw new Error('Image checksum mismatch')
      }

      await assets.add(blob)
      stored.add(id)
    }
  }

  return {
    prepareCheckpoint: (data: CoreRawData) => prepare(referencedAssets(data)),

    beforeReceive: (publication: SharedPublication) =>
      prepare(publicationAssets(publication)),

    async beforeSend(publication: SharedPublication) {
      for (const id of publicationAssets(publication)) {
        if (stored.has(id)) {
          continue
        }

        const body = await assets.read(id)

        if (!body) {
          throw new Error('Missing image ' + id)
        }

        const result = await fetch(address(id), { method: 'PUT', body })

        if (!result.ok) {
          throw new Error('Could not store image ' + id)
        }

        stored.add(id)
      }
    }
  }
}
