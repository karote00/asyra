import { createBim } from '@asyra/bim'

const editor = await createBim(globalThis.document.getElementById('model'))

await editor.loadDemo('taipei')
