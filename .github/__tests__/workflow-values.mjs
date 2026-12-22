import assert from 'node:assert/strict'
import path from 'node:path'

// Only "if" accepts both an expression and its unwrapped form. Preserve
// all literal data, including whitespace inside quotes and nested inputs.
export function condition(value) {
  if (typeof value !== 'string') {
    return value
  }

  const text = value.trim()
  const outer = /^\$\{\{([\s\S]+)\}\}$/.exec(text)

  const inner = outer && !/\$\{\{|\}\}/.test(outer[1]) ? outer[1].trim() : text
  // Tokenize single-quoted Actions literals before normalizing operators.
  // Escaped apostrophes and whitespace within a literal are significant.
  const parts = inner.split(/('(?:[^']|'')*')/)
  const normalized = parts
    .map((part, index) =>
      index % 2
        ? part
        : part.replace(/\s+/g, ' ').replace(/\s*(&&|\|\||==|!=)\s*/g, ' $1 ')
    )
    .join('')
    .trim()
  const clauses = normalized.split(' && ')

  if (
    clauses.length > 1 &&
    clauses.every((term) =>
      /^github\.(repository_id|ref|event_name) == '[^']+'$/.test(term)
    )
  ) {
    return clauses.sort().join(' && ')
  }

  return normalized
}

export function blocking(step, context) {
  if (Object.hasOwn(step, 'continue-on-error')) {
    assert.equal(step['continue-on-error'], false, context)
  }
}

export function directory(value) {
  assert.ok(
    typeof value === 'string' &&
      value.length &&
      !value.includes('$') &&
      !value.startsWith('/') &&
      !value.split('/').includes('..'),
    'Expected a literal workspace directory'
  )

  return path.posix.normalize(value).replace(/\/$/, '')
}

export function runContext(workflow, job, step) {
  const defaults = { ...workflow.defaults?.run, ...job.defaults?.run }
  const cwd = step['working-directory'] ?? defaults['working-directory'] ?? '.'

  return {
    cwd: directory(cwd),
    shell: step.shell ?? defaults.shell,
    env: { ...workflow.env, ...job.env, ...step.env }
  }
}

export function requireValues(actual, expected, context) {
  for (const [name, value] of Object.entries(expected ?? {})) {
    assert.deepEqual(actual?.[name], value, context + ' - ' + name)
  }
}

export function lines(run) {
  return run
    .trim()
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'))
}

// Match complete executable steps. Only independent commands can cross
// a step boundary. A block sharing shell state must stay intact.
function commandSpan(steps, start, anchor) {
  const { id, run, match, independent } = anchor
  const first = steps[start]

  if (typeof first.run !== 'string' || (id && first.id !== id)) {
    return
  }

  if (match) {
    return match(first.run) ? start : undefined
  }

  const program = [run].flat()
  let cursor = 0

  for (let i = start; i < steps.length; i++) {
    if (typeof steps[i].run !== 'string') {
      return
    }

    for (const line of lines(steps[i].run)) {
      if (line !== program[cursor++]) {
        return
      }
    }

    if (cursor === program.length) {
      return i
    }

    if (!independent) {
      return
    }
  }
}

export function checkpoint(workflow, job, anchor, context, edge = 'end') {
  const rule = typeof anchor === 'string' ? { run: anchor } : anchor
  const { id, run, match, when, cwd = '.', env } = rule
  const spans = []

  for (let start = 0; start < job.steps.length; start++) {
    const end = commandSpan(job.steps, start, rule)

    if (end !== undefined) {
      spans.push({ start, end })
    }
  }

  assert.equal(
    spans.length,
    1,
    context + ' - expected one command for ' + (id ?? run ?? match.name)
  )
  const [span] = spans

  if (rule.prerequisite) {
    assert.ok(
      checkpoint(workflow, job, rule.prerequisite, context) < span.start,
      context + ' - missing prerequisite order'
    )
  }

  for (const step of job.steps.slice(span.start, span.end + 1)) {
    const effective = runContext(workflow, job, step)

    assert.equal(effective.cwd, cwd, context + ' - command directory')
    assert.equal(effective.shell, undefined, context + ' - shell')
    assert.equal(
      condition(step.if),
      condition(when),
      context + ' - command condition'
    )
    blocking(step, context)
    const defaults = rule.defaults ?? {}

    requireValues(
      { ...defaults, ...effective.env },
      { ...env, ...defaults },
      context
    )
    workflow.commands.add(step)
  }

  return edge === 'span' ? span : span[edge]
}

export function expression(value) {
  return '${{ ' + value + ' }}'
}

// Exercise the actual admission clauses without evaluating workflow text.
export function admission(value) {
  const terms = condition(value)
    .split(/\s+&&\s+/)
    .map((clause) => {
      const match =
        /^github\.(repository_id|ref|event_name) == '([^']+)'$/.exec(clause)

      assert.ok(match, 'Unrecognized production admission clause')

      return match.slice(1)
    })

  return (github) => terms.every(([key, expected]) => github[key] === expected)
}
