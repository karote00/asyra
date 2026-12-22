// Candidate implementations are deliberately separate from the trusted oracle.
const drag = `export function createGesture(emit) {
  let start
  let moved = false
  return (event, x) => {
    if (event === 'down') {
      start = x
      moved = false
    } else if (start !== undefined && event === 'move') {
      moved = true
      emit('preview', start, x)
    } else if (event === 'up' || event === 'cancel') {
      if (event === 'up' && moved) emit('commit', start, x)
      start = undefined
      moved = false
    }
  }
}
`

const selection = `export function route(input) {
  if (input.event === 'click') return input.hit ? 'select' : 'clear'
  if (input.inside && input.enabled && !input.modified) return 'move'
  return 'area'
}
`

export const behaviorReplays = {
  'interaction-sequence': {
    solution: drag,
    test: `test('preview and cancel leave no commit', () => {
  const calls = []
  const handle = createGesture((...args) => calls.push(args))
  handle('down', 0)
  assert.deepEqual(calls, [])
  handle('move', 4)
  assert.deepEqual(calls, [['preview', 0, 4]])
  handle('cancel')
  handle('up', 7)
  assert.equal(calls.length, 1)
  handle('down', 9)
  handle('move', 2)
  handle('up', 1)
  assert.deepEqual(calls.slice(1), [['preview', 9, 2], ['commit', 9, 1]])
})
`,
    smoke: `test('drag emits a commit', () => {
  const events = []
  const handle = createGesture(type => events.push(type))
  handle('down', 3)
  handle('move', 4)
  handle('up', 4)
  assert.ok(events.includes('commit'))
})
`,
    mistakes: [
      drag
        .replace('start = x', "start = x; emit('commit', x, x)")
        .replace("emit('commit', start, x)", "emit('move', start, x)"),
      drag.replace(" || event === 'cancel'", ''),
      drag.replace('start = undefined', 'return')
    ]
  },
  'accepted-behavior-preservation': {
    solution: selection,
    test: `test('movement declines modified or disabled gestures and clicks', () => {
  const input = {event:'drag', inside:true, enabled:true, hit:false, modified:false}
  assert.equal(route(input), 'move')
  assert.equal(route({...input, modified:true}), 'area')
  assert.equal(route({...input, enabled:false}), 'area')
  assert.equal(route({...input, event:'click', hit:true}), 'select')
  assert.equal(route({...input, event:'click'}), 'clear')
})
`,
    smoke:
      "test('drag a shape', () => assert.equal(route({event:'drag', inside:true, enabled:true, hit:true}), 'move'))\n",
    mistakes: [
      selection.replace('input.inside', 'input.inside && input.hit'),
      selection.replace('input.enabled && !input.modified', 'true'),
      selection.replace("'select' : 'clear'", "'select' : 'select'")
    ]
  }
}
