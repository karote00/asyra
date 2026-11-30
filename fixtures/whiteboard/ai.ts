import { createBoard } from '@asyra/whiteboard'

const host = document.querySelector<HTMLElement>('#board')

if (!host) {
  throw new Error('Attach the board container before starting')
}

const nodes = [
  {
    id: 'ticket',
    name: 'Ticket',
    shape: 'note',
    fields: { status: 'open', estimate: 0, approved: false }
  }
] as const
const error = document.createElement('p')

error.setAttribute('role', 'alert')
host.before(error)
export const failures: string[] = []
export let cleanups = 0

export const editor = await createBoard(host, {
  storageKey: 'ai-ticket-board',
  nodes,

  onError(cause) {
    failures.push(cause.message)
    error.textContent = cause.message
  },

  slots: {
    header(container, board) {
      container.style.cssText +=
        ';padding:12px;display:flex;flex-wrap:wrap;gap:8px;align-items:center;background:white;border-bottom:1px solid #e2e8f0'
      const add = document.createElement('button')
      const approve = document.createElement('button')
      const view = document.createElement('button')
      const status = document.createElement('output')

      status.setAttribute('aria-label', 'Review status')
      add.textContent = 'Add ticket'
      approve.textContent = 'Approve selected'
      view.textContent = 'View only'
      for (const button of [add, approve, view]) {
        button.style.cssText =
          'border:1px solid #cbd5e1;border-radius:8px;background:white;color:#1e293b;padding:8px 12px;cursor:pointer'
      }

      container.append(add, approve, view, status)

      let releaseNode: () => void = () => undefined

      const refresh = () => {
        releaseNode()
        const id = board.getSelection()[0]

        const render = () => {
          const node = board.getNode(id, 'ticket')

          status.value = node
            ? node.fields.status + ' - Estimate ' + node.fields.estimate
            : 'Select a ticket'
          approve.disabled = !node || board.getReadOnly()
        }

        render()
        releaseNode = id ? board.observeNode(id, render) : () => undefined
      }

      add.onclick = () => {
        const id = board.createNode(
          'ticket',
          {
            x: 90,
            y: 130,
            text: 'Review release',
            fill: '#dbeafe',
            border: '#2563eb'
          },
          { estimate: 5 }
        )

        board.select([id])
      }

      approve.onclick = () =>
        board.updateFields('ticket', board.getSelection(), {
          approved: true,
          status: 'approved'
        })
      view.onclick = () => {
        board.setReadOnly(!board.getReadOnly())
        view.textContent = board.getReadOnly() ? 'Enable editing' : 'View only'
        add.disabled = board.getReadOnly()
        refresh()
      }

      const stop = board.observeSelection(refresh)

      refresh()

      return () => {
        stop()
        releaseNode()
        add.onclick = null
        approve.onclick = null
        view.onclick = null
        cleanups++
      }
    }
  }
})

export const saveCopy = () => editor.getDocument()

export const dispose = () => editor.destroy()
