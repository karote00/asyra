import { createDesign } from '@asyra/design'
import { createBoard } from '@asyra/whiteboard'

const { document } = globalThis
const input = document.createElement('input')
const design = document.createElement('section')
const whiteboard = document.createElement('section')

design.style.height = '480px'
whiteboard.style.height = '480px'
document.body.replaceChildren(input, design, whiteboard)
globalThis.ready = Promise.all([createDesign(design), createBoard(whiteboard)])
