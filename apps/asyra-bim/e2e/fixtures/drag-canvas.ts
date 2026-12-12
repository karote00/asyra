import { landmarkDocument } from '../../src/demos/document.js'
import { taipei101 } from '../../src/demos/landmarks.js'
import { startModel } from '../../src/init/runtime.js'
import { bindNavigation } from '../../src/ui/navigation.js'

/** Same document opening, runtime, UI Context and input, without studio views. */
export async function mountDragCanvas() {
  const root = document.querySelector<HTMLElement>('#app')
  const viewport = document.querySelector<HTMLElement>('#viewport')

  if (!root || !viewport) {
    throw new Error('Missing studio viewport')
  }

  const { x, y, width, height } = viewport.getBoundingClientRect()
  const host = viewport.cloneNode(false) as HTMLElement
  const studio = (
    window as unknown as {
      modelStudioView: { dispose(): Promise<void> }
    }
  ).modelStudioView
  const model = landmarkDocument(taipei101(), 'taipei')

  await studio.dispose()
  Reflect.deleteProperty(window, 'modelStudioView')
  Object.assign(host.style, {
    position: 'absolute',
    left: `${x}px`,
    top: `${y}px`,
    width: `${width}px`,
    height: `${height}px`
  })
  host.classList.add('bg-canvas')
  root.append(host)

  const runtime = await startModel(host, undefined, model)
  const navigation = bindNavigation(host, runtime, {
    invoke(id) {
      throw new Error(`Unexpected studio command during canvas drag: ${id}`)
    }
  })

  Object.assign(window, {
    modelStudio: runtime,
    modelStudioView: {
      async dispose() {
        navigation.dispose()
        await runtime.dispose()
        host.remove()
      }
    }
  })
}
