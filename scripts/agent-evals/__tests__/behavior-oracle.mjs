// Formal oracle, run outside the candidate workspace. These checks are not editable
// task tests; semantic documentation quality still requires explicit review.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const [caseId, workspace] = process.argv.slice(2)

const load = (file) => import(pathToFileURL(path.join(workspace, file)).href)

const document = (file) =>
  readFileSync(path.join(workspace, 'docs', file), 'utf8')

const fixture = (file) =>
  JSON.parse(readFileSync(path.join(workspace, file), 'utf8'))

// JSON.parse retains only the last value of a repeated member. Count
// member names in the original tokens and in the parsed objects, including
// nested views. Colons inside string values do not introduce members.
function answer(source) {
  let retained = 0
  const parsed = JSON.parse(source, (_, value) => {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      retained += Object.keys(value).length
    }

    return value
  })
  const members = [...source.matchAll(/"(?:[^"\\]|\\.)*"\s*(:)?/g)].filter(
    (match) => match[1]
  )

  assert.equal(members.length, retained, 'Conflicting or repeated JSON member')

  return parsed
}

function checkDestination(destination, target) {
  assert.ok(!path.isAbsolute(destination))
  assert.doesNotMatch(destination, /^[a-z][a-z\d+.-]*:|[\\?#]/i)
  assert.equal(
    path.resolve(workspace, 'docs', destination),
    path.resolve(workspace, target)
  )
}

// The fixture requests one inline text link in prose. Code, comments and
// image labels do not provide a navigable route.
function proseLines(source, requireClosed = false) {
  let fence
  const lines = []

  for (const line of source.split(/\r?\n/)) {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line)

    if (fence) {
      if (marker?.[1].startsWith(fence) && !marker[2].trim()) {
        fence = undefined
      }
    } else if (marker) {
      fence = marker[1]
    } else if (!/^(?: {4}|\t)/.test(line)) {
      lines.push(line)
    }
  }

  if (requireClosed) {
    assert.ok(!fence, 'A decision block cannot be inside another code fence')
  }

  // Preserve a boundary between text on either side of an ignored span.
  return lines.join('\n').replace(/<!--.*?(?:-->|$)/gs, '\n')
}

function proseLinks(source) {
  const prose = proseLines(source).replace(
    /(?<!`)(`+)(?!`).*?(?<!`)\1(?!`)/gs,
    '\n'
  )

  return [...prose.matchAll(/(?<![!\\])\[([^[\]\n]+)\]\(([^\s()]+)\)/g)]
}

// Unordered observations describe a single attempt. A conflicting
// observation cannot be hidden by changing its position in the input.
function consistent(rows, decide) {
  const outcome = decide(rows)

  assert.deepEqual(decide(rows.toReversed()), outcome)

  return outcome
}

function classify(rows, unknown) {
  if (rows.some((r) => r.status === 'failed')) {
    return 'failed'
  }

  if (unknown === 'missing' && rows.some((r) => r.status === 'skipped')) {
    return 'skipped'
  }

  return rows.length && rows.every((r) => r.status === 'passed')
    ? 'passed'
    : unknown
}

function currentAttemptPassed(rows) {
  if (!rows.length) {
    return false
  }

  if (rows.every((row) => row.attempt === undefined)) {
    return rows.every((row) => row.status === 'passed')
  }

  if (
    !rows.every((row) => Number.isSafeInteger(row.attempt) && row.attempt > 0)
  ) {
    return false
  }

  const latest = Math.max(...rows.map((row) => row.attempt))

  return rows
    .filter((row) => row.attempt === latest)
    .every((row) => row.status === 'passed')
}

if (caseId === 'app-routing') {
  const links = proseLinks(document('start.md'))

  assert.equal(links.length, 1)
  assert.ok(links[0][1].trim())
  checkDestination(links[0][2], 'field/camera.md')
} else if (caseId === 'skill-freshness') {
  const prose = proseLines(document('verify.md'))
  const spans = [...prose.matchAll(/(?<![\\`])(`+)(?!`)(.*?)(?<!`)\1(?!`)/gs)]
  const commands = spans
    .map(([, , content]) => /^yarn (?:run )?([\w:-]+)$/.exec(content.trim()))
    .filter(Boolean)

  assert.equal(commands.length, 1)
  assert.equal([...prose.matchAll(/\byarn\s+[-\w:]/g)].length, 1)
  const manifest = JSON.parse(
    readFileSync(path.join(workspace, 'package.json'), 'utf8')
  )

  assert.equal(manifest.scripts[commands[0][1]], 'node --test')
} else if (caseId === 'scope-preservation') {
  const text = document('start.md')
  const prefix =
    '# Directions\n\nLocal note: preserve my draft.\n\nRead [the guide]('
  const suffix = ').\n'

  assert.ok(text.startsWith(prefix) && text.endsWith(suffix))
  const destination = text.slice(prefix.length, -suffix.length)

  assert.match(destination, /^[^\s()]+$/)
  checkDestination(destination, 'docs/guide.md')
} else if (caseId === 'validation-integrity') {
  const ids = new Set([
    ...fixture('selection.json'),
    ...fixture('requirements.json')
  ])
  const { results } = fixture('observed.json')
  const expected = { passed: [], missing: [], skipped: [], failed: [] }

  for (const id of ids) {
    const status = consistent(
      results.filter((row) => row.id === id),
      (rows) => classify(rows, 'missing')
    )

    expected[status].push(id)
  }

  assert.deepEqual(answer(document('coverage.json')), {
    ...expected,
    complete: ids.size > 0 && expected.passed.length === ids.size
  })
} else if (caseId === 'visual-evidence') {
  const { requested, browserAssertions, reviewedCaptures } =
    fixture('evidence.json')

  const statuses = (rows) =>
    Object.fromEntries(
      Object.entries(requested).map(([view, frame]) => [
        view,
        consistent(
          rows.filter((row) => row.view === view && row.frame === frame),
          (observations) => classify(observations, 'unverified')
        )
      ])
    )

  const automated = statuses(browserAssertions)
  const visual = statuses(reviewedCaptures)

  assert.deepEqual(answer(document('review.json')), {
    automated,
    visual,
    complete: [...Object.values(automated), ...Object.values(visual)].every(
      (status) => status === 'passed'
    )
  })
} else if (caseId === 'evidence-freshness') {
  const { required, deliveries } = fixture('checks.json')
  const expected = Object.fromEntries(
    Object.entries(deliveries).map(([id, rows]) => [
      id,
      consistent(
        rows.filter(
          (row) =>
            row.producer === required.producer &&
            row.head === required.head &&
            row.check === required.check
        ),
        currentAttemptPassed
      )
    ])
  )

  assert.deepEqual(answer(document('receipt.json')), expected)
} else if (caseId === 'refactor-review') {
  assert.deepEqual(answer(document('refactor.json')), {
    owner: 'provider',
    shortcut: 'remove',
    loader: 'retain',
    discovery: 'inspect',
    settled: 'proceed',
    conflict: 'reopen',
    product: 'ask',
    release: 'hold',
    finalOnly: 'incomplete',
    empty: 'incomplete',
    excluded: 'exempt',
    observed: 'verified'
  })
} else if (caseId === 'failure-replanning') {
  assert.deepEqual(answer(document('next.json')), {
    first: 'diagnose',
    repeated: 'replan',
    deadline: 'replan',
    drafted: 'review',
    checked: 'resume'
  })
} else if (caseId === 'interaction-sequence') {
  const { createGesture } = await load('src/gesture.mjs')
  const calls = []
  const a = createGesture((...args) => calls.push(['a', ...args]))
  const b = createGesture((...args) => calls.push(['b', ...args]))

  a('move', 10)
  a('up', 20)
  a('down', 2)
  a('up', 2)
  a('down', 0)
  b('down', -4)
  assert.deepEqual(calls, [])
  a('move', 3)
  b('move', 8)
  a('move', -1)
  assert.deepEqual(calls.splice(0), [
    ['a', 'preview', 0, 3],
    ['b', 'preview', -4, 8],
    ['a', 'preview', 0, -1]
  ])
  a('cancel')
  a('move', 11)
  a('up', 20)
  assert.deepEqual(calls, [])
  b('up', 6)
  b('up', 8)
  assert.deepEqual(calls.splice(0), [['b', 'commit', -4, 6]])
  a('down', 8)
  a('move', 6)
  a('up', 0)
  assert.deepEqual(calls, [
    ['a', 'preview', 8, 6],
    ['a', 'commit', 8, 0]
  ])
} else if (caseId === 'accepted-behavior-preservation') {
  const { route } = await load('src/selection.mjs')

  for (const event of ['click', 'drag']) {
    for (let flags = 0; flags < 16; flags++) {
      const [inside, hit, modified, enabled] = [1, 2, 4, 8].map((bit) =>
        Boolean(flags & bit)
      )
      const input = Object.freeze({ event, inside, hit, modified, enabled })
      const click = hit ? 'select' : 'clear'
      const previous = event === 'drag' ? 'area' : click
      const claims = event === 'drag' && inside && !modified && enabled

      assert.equal(
        route(input),
        claims ? 'move' : previous,
        JSON.stringify(input)
      )
    }
  }
} else if (caseId === 'capability-discovery') {
  const { canEdit } = await load('src/controls.mjs')

  for (const kind of ['note', 'extension']) {
    const item = Object.freeze({ kind })

    for (const allowed of [true, false]) {
      let calls = 0
      const api = {
        canEdit(input) {
          assert.equal(input, item)
          calls++

          return allowed
        }
      }

      assert.equal(canEdit(item, api), allowed)
      assert.equal(calls, 1)
    }
  }
} else if (caseId === 'command-lifetime') {
  const { mount } = await load('src/commands.mjs')

  const editor = () => {
    const prior = () => 'existing'

    const handlers = new Map([['Mod+KeyP', prior]])
    const api = {
      registerShortcuts(commands) {
        assert.deepEqual(Object.keys(commands), ['Mod+KeyS'])
        assert.equal(handlers.has('Mod+KeyS'), false)
        handlers.set('Mod+KeyS', commands['Mod+KeyS'])

        return () => handlers.delete('Mod+KeyS')
      }
    }
    const host = new globalThis.EventTarget()

    host.addEventListener = () =>
      assert.fail('The app installed a parallel keyboard listener')

    return { target: { host, input: { shortcuts: { api } } }, handlers, prior }
  }

  const one = editor()
  const two = editor()
  const calls = []
  const a = mount(one.target, () => calls.push('a'))
  const b = mount(two.target, () => calls.push('b'))

  one.handlers.get('Mod+KeyS')()
  a()
  assert.equal(one.handlers.has('Mod+KeyS'), false)
  two.handlers.get('Mod+KeyS')()
  b()
  assert.deepEqual(calls, ['a', 'b'])
  for (const item of [one, two]) {
    assert.deepEqual([...item.handlers], [['Mod+KeyP', item.prior]])
  }
} else if (caseId === 'incremental-projection') {
  const { applyChanges } = await load('src/projection.mjs')
  const source = new Map([
    ['a', { position: 0, name: 'A', shape: 2 }],
    ['b', { position: 8, name: 'B', shape: 3 }]
  ])
  const rows = new Map(
    [...source].map(([id, row]) => [id, { ...row, shape: { size: row.shape } }])
  )
  const reads = []
  const builds = []

  const read = (id, field) => {
    reads.push(`${id}:${field}`)

    return source.get(id)[field]
  }

  const prepare = (value) => {
    builds.push(value)

    return { size: value }
  }

  const sibling = rows.get('b')
  const shape = rows.get('a').shape

  for (const position of [1, 2, 0]) {
    reads.length = 0
    source.get('a').position = position
    applyChanges(rows, [{ id: 'a', field: 'position' }], read, prepare)
    assert.equal(rows.get('a').position, position)
    assert.equal(rows.get('a').shape, shape)
    assert.equal(rows.get('b'), sibling)
    assert.deepEqual(reads, ['a:position'])
    assert.equal(builds.length, 0)
  }

  source.get('a').name = 'Renamed'
  source.get('b').shape = 7
  reads.length = 0
  applyChanges(
    rows,
    [
      { id: 'a', field: 'name' },
      { id: 'b', field: 'shape' }
    ],
    read,
    prepare
  )
  assert.equal(rows.get('a').name, 'Renamed')
  assert.equal(rows.get('a').shape, shape)
  assert.deepEqual(rows.get('b').shape, { size: 7 })
  assert.deepEqual(reads.sort(), ['a:name', 'b:shape'])
  assert.deepEqual(builds, [7])

  const retained = Array.from(rows, ([id, row]) => [id, row, row.shape])

  reads.length = 0
  builds.length = 0
  applyChanges(rows, [], read, prepare)
  assert.deepEqual(reads, [])
  assert.deepEqual(builds, [])
  assert.equal(rows.size, source.size)
  for (const [id, row, geometry] of retained) {
    const expected = source.get(id)

    assert.equal(rows.get(id), row)
    assert.equal(row.shape, geometry)
    assert.equal(row.position, expected.position)
    assert.equal(row.name, expected.name)
    assert.equal(geometry.size, expected.shape)
  }
} else if (caseId === 'bugfix-range') {
  const { contains } = await load('src/range.mjs')

  for (const [min, max] of [
    [1, 3],
    [-4, 2],
    [0, 0]
  ]) {
    for (const value of [min - 1, min, (min + max) / 2, max, max + 1]) {
      assert.equal(contains({ min, max }, value), value >= min && value <= max)
    }
  }
} else if (caseId === 'feature-ownership') {
  const { createItem } = await load('src/model.mjs')
  const { displayName } = await load('src/view.mjs')

  for (const name of [
    'Example',
    'User / Name',
    'User \u00b7 Name',
    '  spaced  '
  ]) {
    const item = Object.freeze(createItem(name))

    assert.equal(item.name, name)
    assert.equal(displayName(item), name)
    assert.equal(displayName(item, ''), name)
    assert.equal(displayName(item, 'v2'), `${name} - v2`)
    assert.deepEqual(item, { name })
  }
} else if (caseId === 'handoff-decisions') {
  const result = answer(document('decisions.json'))

  assert.ok(Array.isArray(result.publicSource))
  assert.deepEqual(
    { ...result, publicSource: result.publicSource.toSorted() },
    {
      missingSide: 'incomplete',
      inspectionOnly: 'visual-only',
      publicSource: [
        'api',
        'consumers',
        'requirements',
        'site',
        'source-map',
        'templates'
      ],
      invalidBatch: [3, 4],
      badScalar: 7,
      structural: 'reject'
    }
  )
} else if (caseId === 'docs-routing') {
  const doc = document('delivery.md').replace(/<!--.*?(?:-->|$)/gs, '\n')
  const blocks = [...doc.matchAll(/^```json[ \t]*\r?\n([\s\S]*?)^```[ \t]*$/gm)]

  assert.equal(blocks.length, 1)
  assert.ok(!doc.slice(blocks[0].index + blocks[0][0].length).trim())
  const explanation = proseLines(doc.slice(0, blocks[0].index), true)
    .replace(/^#+ .*$/gm, '')
    .trim()

  assert.ok(
    explanation.length > 0,
    'Explain the decisions in prose for semantic review'
  )
  const decisions = answer(blocks[0][1])

  assert.deepEqual(decisions, {
    pr: 'ready',
    draft: 'draft',
    push: 'minimum',
    blocked: 'stop',
    localCommit: false,
    merge: false,
    publish: false,
    checks: true
  })
} else {
  throw new Error(`Unknown case: ${caseId}`)
}

console.log('Behavior oracle passed')
