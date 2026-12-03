import { createContext, useContext, useState } from 'react'
import * as D from '@asyra/design/react'
import { defineExtension } from '@asyra/whiteboard'
import * as W from '@asyra/whiteboard/react'

const Theme = createContext('missing')
const bounds = { x: 130, y: 120, width: 200, height: 90 }
const ticket = {
  id: 'ticket',
  node: { name: 'Ticket', fields: { status: 'Open' } }
}

const plugin = defineExtension({
  id: 'reports',
  actions: [
    {
      id: 'report',
      label: 'Report',

      run(editor) {
        editor.showPopup()
      }
    }
  ]
})

function Ticket({ fields, update }: W.NodeProps<{ status: string }>) {
  const [count, setCount] = useState(0)

  return (
    <button
      onClick={() => {
        setCount((n) => n + 1)
        update({ status: 'Done' })
      }}
    >
      Board {fields.status} <Label /> {count}
    </button>
  )
}

function DesignSelection() {
  const editor = D.useEditor()
  const ids = D.useSelection()

  return (
    <button onClick={() => editor.select([])}>
      Design selected {ids.length}
    </button>
  )
}

function Selection() {
  const editor = W.useEditor()
  const ids = W.useSelection()
  const mirror = W.useSelection()

  if (ids !== mirror) {
    throw new Error('Expected a shared selection snapshot')
  }

  return (
    <button onClick={() => editor.select([])}>Selected {ids.length}</button>
  )
}

function Label() {
  return <span>{useContext(Theme)}</span>
}

export function Demo() {
  const [enabled, toggle] = useState(true)
  const [theme, change] = useState('Blue')

  return (
    <Theme.Provider value={theme}>
      <button onClick={() => toggle(!enabled)}>Toggle</button>
      <button onClick={() => change('Red')}>Theme</button>
      <D.DesignEditorProvider>
        <D.Design
          style={{ height: 350, display: 'block' }}
          options={{ hideUI: true }}
          onMount={(e) => {
            const id = e.createNode(ticket, bounds)

            if (id) {
              e.select([id])
            }
          }}
        >
          <D.Node
            id="ticket"
            fields={{ status: 'Open' }}
            component={({ fields, update }) => (
              <button onClick={() => update({ status: 'Done' })}>
                Design {fields.status} <Label />
              </button>
            )}
          />
          <aside aria-label="Design tools">
            <D.Toolbar>
              <D.Action id="undo" />
              <D.Tool id="rectangle" />
            </D.Toolbar>
          </aside>
        </D.Design>
        <D.Properties>
          <DesignSelection />
          <Label />
        </D.Properties>
      </D.DesignEditorProvider>
      <W.BoardEditorProvider>
        <nav aria-label="Host navigation">
          <span>Before</span>{' '}
          <W.Toolbar aria-label="Ticket tools" className="my-tools">
            <W.Action id="undo" />
            <W.Tool id="rectangle" />
            {enabled && (
              <W.Extension value={plugin}>
                <W.Action id="report" />
              </W.Extension>
            )}
            {enabled && (
              <W.Tool
                id="place"
                label="Place"
                shortcut="KeyJ"
                onPointerUp={({ editor, point }) => {
                  editor.createNode('ticket', point)
                }}
              />
            )}
            <W.Action
              id="details"
              label="Details"
              run={(editor) => editor.showPopup()}
            />
          </W.Toolbar>
          <span>After</span>
        </nav>
        <W.Whiteboard
          style={{ height: 350 }}
          options={{ ui: { hideUI: true } }}
          onReady={(e) => {
            e.select([e.createNode('ticket', bounds)])
          }}
        >
          <W.Node id="ticket" fields={{ status: 'Open' }} component={Ticket} />
          {enabled && <W.Shortcut command="rectangle" keys="KeyQ" />}
          <aside aria-label="Panel">
            <W.Properties>
              <Selection />
            </W.Properties>
          </aside>
          <W.Popup>
            <span>
              Details <Label />
            </span>
          </W.Popup>
          <W.ContextMenu>
            <span>
              Menu <Label />
            </span>
          </W.ContextMenu>
        </W.Whiteboard>
      </W.BoardEditorProvider>
    </Theme.Provider>
  )
}

export const invalid = (
  <W.Node
    id="bad"
    fields={{ status: 'Open' }}
    component={({ update }) => (
      <button
        onClick={() => {
          // @ts-expect-error The field schema rejects numeric updates.
          update({ status: 4 })
        }}
      />
    )}
  />
)
