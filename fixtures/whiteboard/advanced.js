import { createBoard } from '@asyra/whiteboard'

const nodes = [
  {
    id: 'ticket',
    name: 'Ticket',
    shape: 'note',
    fields: { status: 'open', estimate: 0, approved: false }
  }
]
const faults = []
let cleaned = 0
const editor = await createBoard(globalThis.document.querySelector('#board'), {
  nodes,
  storageKey: 'tickets',

  onError: (error) => faults.push(error.message),

  slots: {
    header(container, board) {
      container.style.cssText +=
        ';padding:12px;display:flex;gap:12px;align-items:center;background:#fff;border-bottom:1px solid #e2e8f0'
      const add = globalThis.document.createElement('button')
      const approve = globalThis.document.createElement('button')
      const status = globalThis.document.createElement('output')

      add.textContent = 'Add ticket'
      approve.textContent = 'Approve selected'
      status.setAttribute('aria-label', 'Ticket status')
      container.append(add, approve, status)

      let stopNode = () => undefined

      const refresh = () => {
        stopNode()
        const id = board.getSelection()[0]

        const render = () => {
          status.value =
            board.getNode(id, 'ticket')?.fields.status ?? 'Select a ticket'
        }

        render()
        stopNode = id ? board.observeNode(id, render) : () => undefined
      }

      add.onclick = () => {
        const id = board.createNode(
          'ticket',
          {
            x: 80,
            y: 130,
            text: 'Review prototype',
            fill: '#fef3c7',
            border: '#d97706'
          },
          { estimate: 3 }
        )

        board.select([id])
      }

      approve.onclick = () =>
        board.updateFields('ticket', board.getSelection(), {
          approved: true,
          status: 'approved'
        })
      const stop = board.observeSelection(refresh)

      refresh()

      return () => {
        stop()
        stopNode()
        add.onclick = null
        approve.onclick = null
        cleaned++
      }
    }
  }
})

globalThis.fixture = {
  editor,
  createBoard,
  nodes,
  faults,

  getCleaned: () => cleaned
}
