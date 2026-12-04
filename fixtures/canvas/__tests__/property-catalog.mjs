import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { appendFile, copyFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import test from 'node:test'
import { URL } from 'node:url'
import ts from 'typescript'
import { withConsumer } from './packed-consumer.mjs'

test('packed Design suggests the installed property catalog in TypeScript and reads those fields in the browser', async () => {
  await withConsumer(
    ['sdk/sdk-components', 'sdk/design'],
    'workspace.js',
    async (page, cwd) => {
      const { selected, keys, snapshotKeys } = await page.evaluate(
        () => globalThis.result
      )

      assert.deepEqual(selected, {
        estimate: 8,
        approved: true,
        width: 72
      })

      const file = path.join(cwd, 'property-catalog.ts')
      const source = readFileSync(file, 'utf8')
      const selection = source.indexOf(
        'const selected = editor.getElementProperties'
      )

      assert.notEqual(selection, -1)
      const cursor = source.indexOf("'estimate'", selection) + 1
      const service = ts.createLanguageService({
        fileExists: ts.sys.fileExists,
        readFile: ts.sys.readFile,
        readDirectory: ts.sys.readDirectory,
        directoryExists: ts.sys.directoryExists,
        getDirectories: ts.sys.getDirectories,
        realpath: ts.sys.realpath,

        useCaseSensitiveFileNames: () => ts.sys.useCaseSensitiveFileNames,

        getCompilationSettings: () => ({
          strict: true,
          module: ts.ModuleKind.ESNext,
          moduleResolution: ts.ModuleResolutionKind.Bundler,
          target: ts.ScriptTarget.ES2022
        }),

        getCurrentDirectory: () => cwd,

        getDefaultLibFileName: ts.getDefaultLibFilePath,

        getScriptFileNames: () => [file],

        getScriptVersion: () => '0',

        getScriptSnapshot(name) {
          const value = ts.sys.readFile(name)

          return value === undefined
            ? undefined
            : ts.ScriptSnapshot.fromString(value)
        }
      })

      try {
        const names =
          service
            .getCompletionsAtPosition(file, cursor, {})
            ?.entries.map(({ name }) => name) ?? []

        for (const key of [
          'width',
          'fontSize',
          'estimate',
          'approved',
          'status'
        ]) {
          assert.ok(names.includes(key), 'Missing field completion: ' + key)
        }

        assert.ok(!names.includes('priority'), 'Another editor owns priority')
        for (const key of keys) {
          assert.ok(names.includes(key), 'Missing computed property: ' + key)
        }

        const access =
          source.indexOf('getSnapshot().zoom') + 'getSnapshot().'.length
        const snapshotNames =
          service
            .getCompletionsAtPosition(file, access, {})
            ?.entries.map((entry) => entry.name) ?? []

        for (const key of snapshotKeys) {
          assert.ok(
            snapshotNames.includes(key),
            'Missing snapshot property: ' + key
          )
        }
      } finally {
        service.dispose()
      }
    },
    {
      prepare: (cwd) =>
        writeFile(
          path.join(cwd, 'main.js'),
          "import { drawTicket } from './property-catalog.ts'\nglobalThis.result = drawTicket(document.body.appendChild(document.createElement('div')))"
        )
    }
  )
})

test('packed Design supports independently authored extensions, annotated settings and inspector record edits', async () => {
  await withConsumer(
    ['sdk/sdk-components', 'sdk/design'],
    'workspace.js',
    async (page) => {
      assert.deepEqual(await page.evaluate(() => globalThis.result), [
        8,
        11,
        { opacity: 0.25, width: 7 }
      ])
    },
    {
      async prepare(cwd) {
        await copyFile(
          new URL('../types/customization.ts', import.meta.url),
          path.join(cwd, 'customization.ts')
        )
        await appendFile(
          path.join(cwd, 'consumer.ts'),
          "\nimport './customization'\n"
        )
        await writeFile(
          path.join(cwd, 'main.js'),
          [
            "import { useExtension, useSettings, useInspector } from './customization.ts'",
            "const host = document.body.appendChild(document.createElement('div'))",
            'globalThis.result = (async () => [await useExtension(host), await useSettings(host), await useInspector(host)])()'
          ].join('\n')
        )
      }
    }
  )
})
