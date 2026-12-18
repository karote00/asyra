import { StrictMode } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { createBim, type BimEditor } from '@asyra/bim'
import {
  BimWorkspace,
  BimEditorProvider,
  useBimEditor,
  useBimValue
} from '@asyra/bim/react'
import { bimTag } from '@asyra/bim/element'

function container(id: string) {
  const node = document.getElementById(id)

  if (!node) {
    throw new Error('Missing host')
  }

  return node
}

const target = container('left')

function Controls() {
  const editor = useBimEditor()
  const tool = useBimValue('tool')

  return (
    <button onClick={() => editor?.setTool('orbit')}>
      {tool ?? 'Starting'}
    </button>
  )
}

const reactRoot = createRoot(container('right'))

function mountReact(hideUI = true) {
  reactRoot.render(
    <StrictMode>
      <BimEditorProvider>
        <Controls />
        <BimWorkspace
          hideUI={hideUI}
          theme={hideUI ? 'light' : 'dark'}
          style={{ height: 480 }}
        />
      </BimEditorProvider>
    </StrictMode>
  )
}

function verifyTypes(editor: BimEditor) {
  // @ts-expect-error The editor cannot expose private Core state.
  void editor.core
  // @ts-expect-error Use the actual modeling tool IDs.
  editor.setTool('rectangle')
  // @ts-expect-error Unknown component kinds must fail at compile time.
  editor.createComponent('road')
  // @ts-expect-error Position requires three coordinates.
  editor.updateMember('id', { position: [0, 1] })
}

void verifyTypes
Object.assign(window, {
  createBim,
  target,
  mountReact,
  reactRoot,

  showControls: () => flushSync(() => mountReact(false)),

  bimTag,

  mount: (storageKey?: string) => createBim(target, { storageKey })
})
