/* eslint-disable @typescript-eslint/no-require-imports */
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const ts = require('typescript')
const root = path.resolve(__dirname, '../../../..')
const files = execFileSync(
  'git',
  ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
  {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024
  }
)
  .split('\0')
  .filter((file) => file && fs.existsSync(path.join(root, file)))

const read = (file) => fs.readFileSync(path.join(root, file), 'utf8')

test('repository functional cases and hooks have no machine-dependent deadlines', () => {
  const timed = []
  const cases = files.filter((file) =>
    /\.(?:test|spec|browser-test|cases)\.[cm]?[jt]sx?$/.test(file)
  )

  for (const file of cases) {
    const text = read(file)

    if (!/timeout\s*:|\.setTimeout\(|,\s*[1-9][\d_]*\s*\)/.test(text)) {
      continue
    }

    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)

    function inspect(node) {
      if (ts.isCallExpression(node)) {
        const name = node.expression.getText(source)

        const add = () =>
          timed.push(
            file +
              '#' +
              (source.getLineAndCharacterOfPosition(node.getStart()).line + 1)
          )

        if (
          name === 'test.setTimeout' &&
          node.arguments[0]?.getText(source) !== '0'
        ) {
          add()
        }

        if (
          /^(?:test|it|describe|before|after|beforeEach|afterEach)(?:\.(?:skip|only|before|after|beforeEach|afterEach|describe|configure))*$/.test(
            name
          )
        ) {
          for (const arg of node.arguments) {
            if (ts.isNumericLiteral(arg) && Number(arg.text) > 0) {
              add()
            }

            if (!ts.isObjectLiteralExpression(arg)) {
              continue
            }

            if (
              arg.properties.some(
                (p) =>
                  p.name?.getText(source) === 'timeout' &&
                  !['0', 'Infinity'].includes(p.initializer?.getText(source))
              )
            ) {
              add()
            }
          }
        }
      }

      ts.forEachChild(node, inspect)
    }

    inspect(source)
  }

  assert.deepEqual(timed, [])
})

test('Vitest and Playwright entries disable case and hook defaults independently of server guards', () => {
  const missing = []
  // Archived configurations are immutable. Their delivery harness supplies
  // both limits when running the original consumer commands.
  const archived = JSON.parse(
    read(
      'fixtures/app-update-text-cross-version/evidence/original-evidence-sha256.json'
    )
  )
  const harness = read('scripts/__tests__/app-update-fixtures.test.mjs')

  for (const file of files) {
    if (/(?:^|\/)package\.json$/.test(file) && file !== 'package.json') {
      const manifest = JSON.parse(read(file))

      if (
        Object.values(manifest.scripts ?? {}).some((cmd) =>
          /\bvitest run\b/.test(cmd)
        ) &&
        !files.includes(path.posix.join(path.dirname(file), 'vitest.config.ts'))
      ) {
        missing.push(file)
      }
    }

    if (/\bvitest(?:\.\w+)?\.config\.[cm]?[jt]s$/.test(file)) {
      const text = read(file)

      if (Object.hasOwn(archived, file)) {
        const digest = require('node:crypto')
          .createHash('sha256')
          .update(text)
          .digest('hex')

        assert.equal(digest, archived[file], file)
        assert.match(
          harness,
          /command === 'test'\s*\? \['--testTimeout=0', '--hookTimeout=0'\]\s*: \[\]/
        )
        assert.match(harness, /fixture,\s*command,\s*\.\.\.options/)
        continue
      }

      for (const key of ['testTimeout', 'hookTimeout']) {
        if (!new RegExp(key + '\\s*:\\s*0\\b').test(text)) {
          missing.push(file + ' - ' + key)
        }
      }
    }

    if (/\bplaywright(?:\.[\w-]+)?\.config\.[cm]?[jt]s$/.test(file)) {
      const text = read(file)

      if (
        !/^ {2}timeout: 0\b/m.test(text) &&
        !(
          /\.\.\.(?:ordinary(?:Config)?|base)\b|defineConfig\(config,/.test(
            text
          ) && !/^ {2}timeout:/m.test(text)
        )
      ) {
        missing.push(file)
      }
    }
  }

  assert.deepEqual(missing, [])
})
