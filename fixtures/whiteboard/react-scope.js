import { createElement as h, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Board,
  BoardEditorProvider,
  useBoardEditor
} from '@asyra/whiteboard/react'

function Controls({ label }) {
  const board = useBoardEditor()

  return h(
    'div',
    null,
    h(
      'button',
      {
        disabled: !board,

        onClick: () => board.setTool('rectangle')
      },
      label
    ),
    h(
      'button',
      {
        disabled: !board,

        onClick: () => board.destroy()
      },
      'Close ' + label.toLowerCase()
    )
  )
}

function panel(label) {
  return h(
    BoardEditorProvider,
    null,
    h(Controls, { label }),
    h(Board, { style: { height: 340 } })
  )
}

createRoot(globalThis.document.getElementById('board')).render(
  h(StrictMode, null, panel('First'), panel('Second'))
)
