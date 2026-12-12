import type { Label } from './reference-scene'
import { prepareArtwork } from './artwork'
import { prints } from './print-sources'

// Start the scene download while the UI graph loads. Only the Office uses this asset.
function requestScene(url: string) {
  const worker = new Worker(new URL('./inflate.worker.ts', import.meta.url), {
    type: 'module'
  })

  return new Promise<ArrayBuffer>((resolve, reject) => {
    worker.onmessage = ({ data }) => {
      if (data instanceof ArrayBuffer) {
        resolve(data)
      } else {
        reject(new Error(String(data)))
      }
    }

    worker.onerror = () => reject(new Error('Office scene worker failed'))
    worker.postMessage(url)
  }).finally(() => worker.terminate())
}

export function restorePrints(labels: Label[]) {
  return labels.map((label) => {
    if (!label.artwork) {
      return label
    }

    const { source } = label.artwork

    if (!Object.hasOwn(prints, source)) {
      throw new Error('Unregistered Office print')
    }

    return {
      ...label,
      artwork: {
        ...label.artwork,
        source: prints[source as keyof typeof prints]
      }
    }
  })
}

const asset = globalThis.document?.getElementById('office-scene')?.textContent

async function prepare() {
  if (!asset) {
    throw new Error('Missing Office scene asset')
  }

  const data = JSON.parse(asset)
  const labels = restorePrints(data.labels)

  const print = async () => {
    const [artwork, { labelMeshes }] = await Promise.all([
      prepareArtwork(labels),
      import('./surfaces')
    ])

    return labelMeshes(labels, artwork)
  }

  return Promise.all([
    requestScene(new URL(data.url, document.baseURI).href),
    print()
  ])
}

let pending =
  asset && !new URL(location.href).searchParams.has('review')
    ? prepare()
    : undefined

// The host reports a failed preload on consumption, even if it failed before mount.
void pending?.catch(() => undefined)

export function takeScene() {
  const result = pending ?? prepare()

  pending = undefined

  return result
}
