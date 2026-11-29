import { createDesignBoard } from '@asyra/design/react'

export const { Board, useDesignEditor } = createDesignBoard({
  extensions: [
    {
      id: 'ticket',
      actions: {
        addTicket: {
          label: 'Add ticket',

          run(editor) {
            editor.drawRectangle({ x: 40, y: 40, width: 80, height: 32 })
          }
        }
      }
    }
  ]
})

export function TicketToolbar() {
  const editor = useDesignEditor()

  return (
    <button disabled={!editor} onClick={() => editor?.runAction('addTicket')}>
      Add ticket
    </button>
  )
}

export function TicketDocument({ snapshot }: { snapshot: unknown }) {
  return <Board options={{ document: snapshot }} />
}

export function useTicketStatus() {
  const editor = fieldBoard.useDesignEditor()

  // @ts-expect-error Only registered fields are available to this board's hook.
  editor?.getElementProperties('id', ['sttaus'])

  return editor?.getElementProperties('id', ['status'])?.status?.toUpperCase()
}

const fieldBoard = createDesignBoard({
  extensions: [
    { id: 'ticket', node: { name: 'Ticket', fields: { status: '' } } }
  ]
})
