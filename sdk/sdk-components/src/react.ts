'use client'
import {
  createElement,
  useEffect,
  useRef,
  type ComponentPropsWithoutRef
} from 'react'
import { createCanvas, type ToolSession } from './canvas.js'
export { createEditorProvider } from './shared/react/editor.js'
export { createReactAdapter } from './shared/react/adapter.js'
export { composition } from './shared/react/composition.js'

export type CanvasProps<T> = ComponentPropsWithoutRef<'canvas'> & {
  setup?: (
    canvas: HTMLCanvasElement
  ) => ToolSession<T> | Promise<ToolSession<T>>
  onReady?: (tools: T) => void
  onMountError?: (error: unknown) => void
}

/** Mount once per setup identity. A pending session retires before reuse. */
export function AsyraCanvas<T>({
  setup,
  onReady,
  onMountError,
  ...attributes
}: CanvasProps<T>) {
  const ref = useRef<HTMLCanvasElement>(null)
  const retired = useRef(Promise.resolve())
  const callbacks = useRef({ onReady, onMountError })

  callbacks.current = { onReady, onMountError }
  useEffect(() => {
    const target = ref.current

    if (!target || !setup) {
      return
    }

    let active = true
    let binding: ReturnType<typeof createCanvas> | undefined

    function report(error: unknown) {
      const handle = callbacks.current.onMountError

      if (handle) {
        handle(error)
      } else {
        globalThis.reportError(error)
      }
    }

    const opening = retired.current
      .then(async () => {
        if (!active) {
          return
        }

        binding = createCanvas(target)
        const tools = await binding.mount(setup)

        if (active) {
          callbacks.current.onReady?.(tools)
        }
      })
      .catch(async (error) => {
        if (active) {
          report(error)
        }

        await binding?.destroy()
      })

    return () => {
      active = false
      retired.current = opening.then(() => binding?.destroy()).catch(report)
    }
  }, [setup])

  return createElement('canvas', { ...attributes, ref })
}
