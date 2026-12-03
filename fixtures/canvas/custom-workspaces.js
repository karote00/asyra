import { createDesign, defineNode as designNode } from '@asyra/design'
import { createBoard, defineNode } from '@asyra/whiteboard'

const { document } = globalThis
const hosts = [
  document.createElement('section'),
  document.createElement('section')
]

for (const host of hosts) {
  host.style.height = '400px'
}

document.body.replaceChildren(...hosts)
globalThis.renders = 0

function render(root, { fields, update }) {
  globalThis.renders++
  const button = document.createElement('button')

  button.style.pointerEvents = 'auto'
  button.textContent = fields.status
  button.onclick = () => update({ status: 'Done' })
  root.append(button)
}

const fields = { status: 'Open' }
const design = designNode({
  id: 'ticket',
  node: { name: 'Ticket', fields },
  render
})
const board = defineNode({ id: 'ticket', name: 'Ticket', fields, render })
const customization = {
  actions: [
    {
      id: 'finish',
      label: 'Mark done',

      run: (editor) => editor.showPopup()
    }
  ],
  tools: [
    {
      id: 'place',
      label: 'Place',

      onPointerUp: ({ point }) => {
        globalThis.last = point
      }
    }
  ],
  toolbar: ['place'],
  contextMenu: ['finish'],
  popup: ['undo'],
  properties: ['redo']
}

globalThis.ready = Promise.all([
  createDesign(hosts[0], { extensions: [design], hideUI: true, customization }),
  createBoard(hosts[1], { nodes: [board], customization })
]).then(([a, b]) => {
  const bounds = { x: 135, y: 140, width: 180, height: 90 }

  a.createNode(design, bounds)
  b.createNode('ticket', bounds)
  b.createNode('ticket', { ...bounds, x: 90000 })

  return [a, b]
})
