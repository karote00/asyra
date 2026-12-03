import {
  defineFeature,
  getSessionManager,
  invokeFeatureTask
} from '@asyra/core'
import type { createSession } from '../init/session'
import type { Point } from '../domain/model'
import type { ClipboardNode } from '../common-apis/board'
import type { PortableAsset } from '../assets/store'

export const TRANSFER_TASK = 'board-transfer-task'

type TransferRequest =
  { kind: 'copy' | 'cut' | 'paste' } | { kind: 'image'; file: Blob }

type TransferInput = TransferRequest & { selection: readonly string[] }

/** External I/O is detached; only an accepted result enters a finite transaction. */
export function registerBoardTasks(
  session: ReturnType<typeof createSession>,
  world: (point: Point) => Point
) {
  const manager = getSessionManager()

  function apply<T>(signal: AbortSignal, action: () => T) {
    signal.throwIfAborted()

    return manager.runAfterCancellingActiveSessions(
      () => session.core.getSystemContextSnapshot(),
      () => {
        signal.throwIfAborted()

        return action()
      },
      TRANSFER_TASK
    )
  }

  defineFeature<
    Record<string, never>,
    Record<string, unknown>,
    TransferInput,
    string | undefined
  >(TRANSFER_TASK, undefined, {
    priority: 10,
    exclusive: true,

    async task(input, { signal }) {
      signal.throwIfAborted()
      if (input.kind === 'copy' || input.kind === 'cut') {
        if (input.kind === 'cut' && session.readOnly) {
          throw new Error('Board is read-only')
        }

        const nodes = session.commands.copy(input.selection)
        const ids = nodes
          .filter((node) => node.values.kind === 'image')
          .map((node) => node.values.assetId)
        const assets = ids.length ? await session.assets?.export(ids) : []

        signal.throwIfAborted()
        await navigator.clipboard.writeText(
          JSON.stringify({
            format: 'board-fragment',
            version: 1,
            nodes,
            assets
          })
        )
        signal.throwIfAborted()
        if (input.kind === 'cut') {
          await apply(signal, () => {
            const roots = nodes
              .filter((node) => node.parentSourceId === null)
              .map((node) => node.sourceId)

            if (
              JSON.stringify(session.commands.copy(roots)) !==
              JSON.stringify(nodes)
            ) {
              throw new Error('Objects changed while copying; nothing was cut')
            }

            session.commands.remove(roots)
          })
        }

        return
      }

      if (session.readOnly) {
        throw new Error('Board is read-only')
      }

      if (input.kind === 'image') {
        if (!session.assets) {
          throw new Error('Image provider is missing')
        }

        const asset = await session.assets.add(input.file)

        return apply(signal, () => {
          const scale = Math.min(1, 400 / Math.max(asset.width, asset.height))
          const bounds = session.core.getCanvasBounds()

          if (!bounds) {
            throw new Error('Canvas is not ready')
          }

          const point = world({ x: bounds.width / 2, y: bounds.height / 2 })

          return session.commands.selectResult(() => [
            session.commands.create('image', {
              x: point.x - (asset.width * scale) / 2,
              y: point.y - (asset.height * scale) / 2,
              width: asset.width * scale,
              height: asset.height * scale,
              assetId: asset.id,
              radius: 0,
              borderStyle: 'none'
            })
          ])[0]
        })
      }

      const text = await navigator.clipboard.readText()

      signal.throwIfAborted()
      if (text.length > 64 * 1024 * 1024) {
        throw new Error('Clipboard exceeds 64 MiB')
      }

      let value: unknown

      try {
        value = JSON.parse(text)
      } catch {
        value = null
      }

      const fragment = value as {
        format?: string
        version?: number
        nodes?: ClipboardNode[]
        assets?: PortableAsset[]
      } | null

      if (fragment?.format === 'board-fragment') {
        if (
          fragment.version !== 1 ||
          !Array.isArray(fragment.nodes) ||
          fragment.nodes.length > 10000
        ) {
          throw new Error('Unsupported clipboard fragment')
        }

        const nodes = fragment.nodes

        if (fragment.assets?.length) {
          if (!session.assets) {
            throw new Error('Missing image provider')
          }

          await session.assets.import(fragment.assets)
        }

        await apply(signal, () =>
          session.commands.selectResult(() => session.commands.paste(nodes))
        )
      } else if (text) {
        await apply(signal, () =>
          session.commands.selectResult(() => [
            session.commands.create('text', {
              ...world({ x: 400, y: 300 }),
              text,
              fill: 'none',
              borderStyle: 'none',
              width: 320,
              height: 240
            })
          ])
        )
      }

      return undefined
    }
  })

  let pending: Promise<unknown> = Promise.resolve()

  session.core.registerRuntimeCleanup(TRANSFER_TASK, async () => {
    await pending
  })

  return (request: TransferRequest) => {
    const input = {
      ...request,
      selection: [...session.core.getSelectedElementIds()]
    }
    const result = pending.then(() => {
      if (session.core.getRuntimeState() !== 'active') {
        throw new Error('Board is disposed')
      }

      return invokeFeatureTask<TransferInput, string | undefined>(
        TRANSFER_TASK,
        input
      )
    })

    pending = result.then(
      () => undefined,
      () => undefined
    )

    return result
  }
}
