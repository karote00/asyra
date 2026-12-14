import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { before, after, test } from 'node:test'
import { execFileSync } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { expect } from '@playwright/test'
import { prepare, finish, withConsumer, root } from './consumer-support.mjs'
import { verifyRoutingIntent } from './routing-consumer.mjs'

import {
  verifyComposition,
  verifyPolicy,
  verifyReactScope,
  verifyReplacement
} from './native-composition.mjs'

before(prepare)
after(finish)

test(
  'staged replacement keeps live permissions and composition',
  { timeout: Infinity },
  verifyReplacement
)

test(
  'React editor providers isolate sibling controls and release destroyed boards',
  { timeout: Infinity },
  verifyReactScope
)

test(
  'policy completion waits for the App to return to selection',
  { timeout: Infinity },
  verifyPolicy
)

for (const development of [true, false]) {
  test(
    'native composition and Canvas lifetime - ' +
      (development ? 'development' : 'production'),
    { timeout: Infinity },
    () => verifyComposition(development)
  )
  test(
    `non-programmer can draw, style, rename, undo and recover the packaged example - ${development ? 'development' : 'production'}`,
    { timeout: Infinity },
    async () => {
      await withConsumer(
        'example',
        async (page) => {
          const frame = page.locator('[data-workspace-host]')

          await frame
            .getByRole('button', { name: 'Rectangle', exact: true })
            .click()
          await page.mouse.move(350, 240)
          await page.mouse.down()
          await page.mouse.move(590, 400)
          await page.mouse.up()
          await expect(frame.getByLabel('Width', { exact: true })).toHaveValue(
            '240'
          )
          await frame
            .getByLabel('Border style', { exact: true })
            .selectOption('dashed')
          await frame.getByRole('button', { name: 'Undo', exact: true }).click()
          await expect(
            frame.getByLabel('Border style', { exact: true })
          ).toHaveValue('solid')
          await frame.getByRole('button', { name: 'Redo', exact: true }).click()
          await frame
            .getByRole('button', { name: 'Hide fill', exact: true })
            .click()
          const title = frame.getByRole('textbox', {
            name: 'Board name',
            exact: true
          })

          await title.fill('Release workshop')
          await title.press('Enter')
          await expect(
            frame.getByRole('status', { name: 'Autosave', exact: true })
          ).toHaveAttribute('data-save-state', 'saved')
          await page.reload()
          await expect(
            frame.getByRole('textbox', { name: 'Board name', exact: true })
          ).toHaveValue('Release workshop')
          await page.mouse.click(440, 300)
          await expect(
            frame.getByLabel('Border style', { exact: true })
          ).toHaveValue('dashed')
          await expect(
            frame.getByRole('button', { name: 'Show fill', exact: true })
          ).toBeVisible()
          await expect(
            frame.getByLabel('Fill hex', { exact: true })
          ).toHaveValue('#ffffff')
          await frame
            .getByRole('button', { name: 'Show fill', exact: true })
            .click()
          const canvas = frame.getByRole('application')

          await canvas.focus()
          await canvas.press('Shift+Digit1')
          const topLeft = await frame
            .getByRole('button', { name: 'Resize top left', exact: true })
            .boundingBox()
          const bottomRight = await frame
            .getByRole('button', { name: 'Resize bottom right', exact: true })
            .boundingBox()

          assert.ok(topLeft && bottomRight)
          const fitted = {
            x: topLeft.x + topLeft.width / 2,
            y: topLeft.y + topLeft.height / 2,
            width: bottomRight.x - topLeft.x,
            height: bottomRight.y - topLeft.y
          }
          const properties = await frame
            .getByRole('complementary', { name: 'Object properties' })
            .boundingBox()
          const viewport = await canvas.boundingBox()

          assert.ok(fitted && properties && viewport)
          assert.ok(fitted.x >= viewport.x + 19)
          assert.ok(fitted.x + fitted.width <= properties.x - 19)
          assert.ok(fitted.y >= viewport.y + 19)
          assert.ok(fitted.height > 160)
          assert.ok(
            Math.abs(
              fitted.x + fitted.width / 2 - (viewport.x + viewport.width / 2)
            ) < 1
          )
          assert.ok(
            Math.abs(
              fitted.y + fitted.height / 2 - (viewport.y + viewport.height / 2)
            ) < 1
          )
          await page.setViewportSize({ width: 320, height: 720 })
          const rectangles = []

          await expect(
            frame.getByRole('button', { name: 'Browse objects', exact: true })
          ).toHaveCount(0)
          await expect(
            frame.getByRole('navigation', {
              name: 'Object navigation',
              exact: true
            })
          ).toHaveCount(0)
          for (const name of ['Drawing tools', 'Zoom controls']) {
            const rectangle = await frame
              .getByRole('navigation', { name, exact: true })
              .boundingBox()

            assert.ok(
              rectangle &&
                rectangle.x >= 0 &&
                rectangle.x + rectangle.width <= 320
            )
            rectangles.push(rectangle)
          }

          for (let a = 0; a < rectangles.length; a++) {
            for (let b = a + 1; b < rectangles.length; b++) {
              const x = rectangles[a],
                y = rectangles[b]

              assert.ok(
                x.x + x.width <= y.x ||
                  y.x + y.width <= x.x ||
                  x.y + x.height <= y.y ||
                  y.y + y.height <= x.y
              )
            }
          }
        },
        { development }
      )
    }
  )

  test(
    `beginner runs the exact JavaScript README quickstart - ${development ? 'development' : 'production'}`,
    { timeout: Infinity },
    async () => {
      await withConsumer(
        'readme',
        async (page) => {
          await page.waitForFunction(() => globalThis.fixture)
          const count = await page.evaluate(async () => {
            const { editor } = globalThis.fixture

            editor.create('note', { text: 'Persisted from README' })
            await editor.flush()

            return editor.getIds().length
          })

          assert.equal(count, 1)
          await page.reload()
          await page.waitForFunction(() => globalThis.fixture)
          assert.equal(
            await page.evaluate(
              () =>
                globalThis.fixture.editor.getNode(
                  globalThis.fixture.editor.getIds()[0]
                ).text
            ),
            'Persisted from README'
          )
        },
        { development }
      )
    }
  )

  test(
    `advanced host actions preserve typed metadata, scoped observations and Undo - ${development ? 'development' : 'production'}`,
    { timeout: Infinity },
    async () => {
      await withConsumer(
        'advanced.js',
        async (page) => {
          await page
            .getByRole('button', { name: 'Add ticket', exact: true })
            .click()
          await page
            .getByRole('button', { name: 'Approve selected', exact: true })
            .click()
          await expect(page.getByLabel('Ticket status')).toHaveText('approved')
          await page.evaluate(() => globalThis.fixture.editor.undo())
          await expect(page.getByLabel('Ticket status')).toHaveText('open')
          const result = await page.evaluate(async () => {
            const { editor } = globalThis.fixture
            const id = editor.getIds()[0]
            const another = editor.create('rectangle')
            let notifications = 0
            const stop = editor.observeNode(another, () => notifications++)
            let invalid = false

            try {
              editor.updateFields('ticket', [id], { estimate: 'invalid' })
            } catch {
              invalid = true
            }

            editor.updateFields('ticket', [id], { estimate: 8 })
            const [copy] = editor.paste(editor.copy([id]))

            await editor.flush()
            stop()

            return {
              invalid,
              notifications,
              fields: editor.getNode(copy, 'ticket').fields
            }
          })

          assert.deepEqual(result, {
            invalid: true,
            notifications: 0,
            fields: { estimate: 8, status: 'open', approved: false }
          })
          await page.reload()
          await page.waitForFunction(() => globalThis.fixture)
          assert.equal(
            await page.evaluate(
              () =>
                globalThis.fixture.editor
                  .getIds()
                  .filter((id) =>
                    globalThis.fixture.editor.getNode(id, 'ticket')
                  ).length
            ),
            2
          )
          await page.evaluate(() => globalThis.fixture.editor.destroy())
          assert.equal(await page.locator('[data-workspace-host]').count(), 0)
          assert.equal(
            await page.evaluate(() => globalThis.fixture.getCleaned()),
            1
          )
        },
        { development }
      )
    }
  )
}

test(
  'expert isolates histories, durably receives ordered publications without echo and preserves invalid replacement',
  { timeout: Infinity },
  async () => {
    await withConsumer('readme', async (page) => {
      await page.waitForFunction(() => globalThis.fixture)
      const result = await page.evaluate(async () => {
        const { editor, createBoard } = globalThis.fixture
        const id = editor.create('note', { text: 'First' })
        let checkpoint
        const publications = new Map()

        const journal = () => ({
          read: async () => ({
            checkpoint,
            records: [...publications.values()].map(
              (publication, sequence) => ({
                sequence: sequence + 1,
                publication
              })
            )
          }),

          initialize: async (value) => {
            checkpoint = globalThis.structuredClone(value)
          },

          append: async (publication) => {
            publications.set(
              publication.publicationId,
              globalThis.structuredClone(publication)
            )
          },

          close: async () => undefined
        })

        const storage = journal()
        const second = await createBoard(
          globalThis.document.querySelector('#second'),
          {
            document: await editor.getDocument(),
            storage,
            ui: { hideUI: true }
          }
        )
        let echo = 0

        second.subscribeDocument(() => echo++)
        let outgoing

        editor.subscribeDocument((publication) => {
          outgoing = publication
        })
        editor.update([id], { text: 'Shared' })
        // The host owns inbound durability before delivering a server message.
        await storage.append(outgoing)
        await second.applyPublication(outgoing)
        await second.undo()
        const received = second.getNode(id).text

        await editor.undo()
        const independent =
          second.getNode(id).text === 'Shared' &&
          editor.getNode(id).text === 'First'
        const invalid = await editor.getDocument()

        invalid.version = 999
        let rejected = false

        try {
          await editor.replaceDocument(invalid)
        } catch {
          rejected = true
        }

        const preserved = editor.getNode(id).text

        await second.destroy()
        globalThis.fixture.second = await createBoard(
          globalThis.document.querySelector('#second'),
          { storage: journal(), ui: { hideUI: true } }
        )
        const recovered = globalThis.fixture.second.getNode(id).text

        return { echo, received, independent, rejected, preserved, recovered }
      })

      assert.deepEqual(result, {
        echo: 0,
        received: 'Shared',
        independent: true,
        rejected: true,
        preserved: 'First',
        recovered: 'Shared'
      })
      const canvas = page
        .locator('[data-workspace-host]')
        .first()
        .getByRole('application')

      const key = async (code, value) => {
        await canvas.dispatchEvent('keydown', {
          code,
          key: value,
          composed: true
        })
        await canvas.dispatchEvent('keyup', {
          code,
          key: value,
          composed: true
        })
      }

      await canvas.focus()
      await key('KeyR', 'ㄐ')
      await expect
        .poll(() => page.evaluate(() => globalThis.fixture.editor.getTool()))
        .toBe('rectangle')
      assert.equal(
        await page.evaluate(() => globalThis.fixture.second.getTool()),
        'select'
      )
      await page.evaluate(() => globalThis.fixture.editor.setReadOnly(true))
      await key('KeyH', 'ㄘ')
      await expect
        .poll(() => page.evaluate(() => globalThis.fixture.editor.getTool()))
        .toBe('hand')
      await key('KeyD', 'ㄎ')
      assert.equal(
        await page.evaluate(() => globalThis.fixture.editor.getTool()),
        'hand'
      )
      await page.evaluate(() => globalThis.fixture.editor.setReadOnly(false))
      await page.evaluate(() => {
        const input = globalThis.document.createElement('input')

        input.setAttribute('aria-label', 'Host input')
        globalThis.document.body.prepend(input)
      })
      await page.getByLabel('Host input').fill('Host typing')
      await page.getByLabel('Host input').press('Backspace')
      assert.equal(
        await page.evaluate(() => globalThis.fixture.editor.getIds().length),
        1
      )
      await page.evaluate(async () => {
        await globalThis.fixture.second.destroy()
        await globalThis.fixture.editor.destroy()
      })
      assert.equal(await page.locator('[data-workspace-host]').count(), 0)
    })
  }
)

for (const development of [true, false]) {
  test(
    `React beginner survives Strict Mode, hydration and reload - ${development ? 'development' : 'production'}`,
    { timeout: Infinity },
    async () => {
      await withConsumer(
        'react.js',
        async (page) => {
          await page.waitForFunction(() => globalThis.fixture?.editor)
          assert.equal(await page.evaluate(() => globalThis.fixture.ready), 1)
          await page.evaluate(async () => {
            globalThis.fixture.editor.create('note', {
              text: 'React persisted'
            })
            await globalThis.fixture.editor.flush()
          })
          await page.reload()
          await page.waitForFunction(() => globalThis.fixture?.editor)
          assert.equal(
            await page.evaluate(
              () =>
                globalThis.fixture.editor.getNode(
                  globalThis.fixture.editor.getIds()[0]
                ).text
            ),
            'React persisted'
          )
          await page.evaluate(() => globalThis.fixture.unmount())
          await expect(page.locator('[data-workspace-host]')).toHaveCount(0)
          assert.deepEqual(
            await page.evaluate(() => globalThis.fixture.faults),
            []
          )
        },
        {
          react: true,
          development,

          prepare: async (cwd) => {
            const code =
              "import {createElement,StrictMode} from 'react';import {renderToString} from 'react-dom/server';import {Board} from '@asyra/whiteboard/react';import {createBoard} from '@asyra/whiteboard';process.stdout.write(renderToString(createElement(StrictMode,null,createElement(Board,{options:{storageKey:'react-board'},style:{height:640}}))));"
            const markup = execFileSync(
              process.execPath,
              ['--input-type=module', '-e', code],
              { cwd, encoding: 'utf8', timeout: 10000 }
            )

            assert.ok(markup.includes('height:640px'))
            const html = await readFile(path.join(cwd, 'index.html'), 'utf8')

            await writeFile(
              path.join(cwd, 'index.html'),
              html.replace(
                '<div id="board"></div>',
                '<div id="board">' + markup + '</div>'
              )
            )
          }
        }
      )
    }
  )
}

test(
  'public declarations infer fields and reject invented APIs without private dependencies',
  { timeout: Infinity },
  async () => {
    await withConsumer('readme', async (page, { cwd }) => {
      await page.waitForFunction(() => globalThis.fixture)
      await writeFile(
        path.join(cwd, 'check.ts'),
        `import {createBoard} from '@asyra/whiteboard'
const nodes = [{ id: 'ticket', name: 'Ticket', fields: { estimate: 0, approved: false, status: 'open' } }] as const
const board = await createBoard(globalThis.document.createElement('div'), {nodes})
const id = board.createNode('ticket', {width: 180}, {estimate: 3})
board.updateFields('ticket', [id], {approved: true})
const estimate: number | undefined = board.getNode(id, 'ticket')?.fields.estimate
// @ts-expect-error Wrong scalar type
board.updateFields('ticket', [id], {estimate: 'three'})
// @ts-expect-error Unknown field
board.createNode('ticket', {}, {missing: true})
// @ts-expect-error Unregistered node
board.createNode('unknown')
// @ts-expect-error No private Core access
board.core.save()
// @ts-expect-error Type identity is immutable
board.update([id], {nodeType: 'another'})
board.updateUI({tools:['arrow','select'],inspectorSections:['stroke']})
const dimension = board.getInspectorValue('width')
if(dimension.state==='value'){const numeric:number=dimension.value;void numeric}
// @ts-expect-error Unknown native tool
board.updateUI({tools:['pen-tool']})
// @ts-expect-error Unknown inspector field
board.observeInspectorValue('invented',()=>{})
void estimate
`
      )
      await writeFile(
        path.join(cwd, 'tsconfig.json'),
        JSON.stringify({
          compilerOptions: {
            target: 'ES2022',
            module: 'ESNext',
            moduleResolution: 'Bundler',
            strict: true,
            skipLibCheck: false,
            noEmit: true,
            types: [],
            lib: ['ES2022', 'DOM']
          },
          files: ['check.ts']
        })
      )
      execFileSync(
        process.execPath,
        [path.join(root, 'node_modules/typescript/bin/tsc'), '-p', cwd],
        {
          cwd,
          encoding: 'utf8',
          timeout: 30000,
          stdio: ['ignore', 'pipe', 'pipe']
        }
      )
    })
  }
)

test(
  'expert awaits image durability, retries journal failures and drains asynchronous close',
  { timeout: Infinity },
  async () => {
    await withConsumer('readme', async (page) => {
      await page.waitForFunction(() => globalThis.fixture)
      const result = await page.evaluate(async () => {
        const { createBoard } = globalThis.fixture
        let initialize = 0,
          append = 0,
          assetWrites = 0,
          closes = 0
        let fail = true
        let acknowledge, signalPut
        const putStarted = new Promise((resolve) => {
          signalPut = resolve
        })
        const durable = new Promise((resolve) => {
          acknowledge = resolve
        })
        const records = new Map()
        let releaseClose, closeStarted
        const closingStarted = new Promise((resolve) => {
          closeStarted = resolve
        })
        const closeAcknowledged = new Promise((resolve) => {
          releaseClose = resolve
        })
        const board = await createBoard(
          globalThis.document.querySelector('#second'),
          {
            storage: {
              read: async () => ({ checkpoint: null, records: [] }),

              initialize: async () => {
                initialize++
              },

              append: async () => {
                append++
                if (fail) {
                  throw new Error('Storage offline; retry when connected')
                }
              },

              close: async () => {
                closeStarted()
                await closeAcknowledged
                closes++
              }
            },
            assets: {
              get: async (id) => records.get(id),

              put: async (record) => {
                assetWrites++
                signalPut()
                await durable
                records.set(record.id, record)
              },

              close: async () => {
                closes++
              }
            }
          }
        )
        const canvas = globalThis.document.createElement('canvas')

        canvas.width = 16
        canvas.height = 16
        const context = canvas.getContext('2d')

        context.fillStyle = '#2563eb'
        context.fillRect(0, 0, 16, 16)
        const blob = await new Promise((resolve) => canvas.toBlob(resolve))
        const insertion = board.insertImage(blob)

        await putStarted
        const beforeAcknowledgement = board.getIds().length

        acknowledge()
        const id = await insertion
        let failure

        try {
          await board.flush()
        } catch (error) {
          failure = error.message
        }

        const status = board.getSaveStatus()

        fail = false
        await board.flush()
        const savedStatus = board.getSaveStatus()
        const portable = await board.getDocument()
        let disposed = false
        const closing = board.destroy().then(() => {
          disposed = true
        })

        await closingStarted
        const beforeCloseAcknowledgement = disposed

        releaseClose()
        await closing

        return {
          initialize,
          append,
          assetWrites,
          closes,
          beforeAcknowledgement,
          beforeCloseAcknowledgement,
          failure,
          status,
          savedStatus,
          image: portable.assets.length,
          id: Boolean(id)
        }
      })

      assert.equal(result.initialize, 1)
      assert.ok(result.append >= 2)
      assert.equal(result.assetWrites, 1)
      assert.equal(result.closes, 2)
      assert.equal(result.beforeAcknowledgement, 0)
      assert.equal(result.beforeCloseAcknowledgement, false)
      assert.match(result.failure, /Storage offline/)
      assert.match(result.status, /Storage offline/)
      assert.equal(result.savedStatus, 'Saved')
      assert.equal(result.image, 1)
      assert.equal(result.id, true)
    })
  }
)

test(
  'replacement keeps observers, releases old hosts and remains usable after an old provider close error',
  { timeout: Infinity },
  async () => {
    await withConsumer('readme', async (page) => {
      await page.waitForFunction(() => globalThis.fixture)
      const result = await page.evaluate(async () => {
        const { createBoard } = globalThis.fixture
        const board = await createBoard(
          globalThis.document.querySelector('#second'),
          {
            storage: {
              read: async () => ({ checkpoint: null, records: [] }),

              initialize: async () => undefined,

              append: async () => undefined,

              close: async () => {
                throw new Error('Previous store close failed')
              }
            }
          }
        )

        board.create('note', { text: 'Original' })
        const portable = await board.getDocument()
        let notifications = 0

        board.observeIds(() => notifications++)
        let failure

        try {
          await board.replaceDocument(portable)
        } catch (error) {
          failure = error.message
        }

        const id = board.create('rectangle')

        await board.replaceDocument(portable)
        await board.replaceDocument(portable)
        const frames = globalThis.document
          .querySelector('#second')
          .querySelectorAll('[data-workspace-host]').length
        const stages = globalThis.document
          .querySelector('#second')
          .querySelector('[data-workspace-host]').parentElement.parentElement
          .children.length
        const count = board.getIds().length

        await board.destroy()

        return {
          failure,
          id: Boolean(id),
          notifications,
          frames,
          stages,
          count
        }
      })

      assert.match(result.failure, /Previous store close failed/)
      assert.equal(result.id, true)
      assert.ok(result.notifications >= 4)
      assert.equal(result.frames, 1)
      assert.equal(result.stages, 1)
      assert.equal(result.count, 1)
    })
  }
)

test(
  'invalid targets, slot failure and cancelled provider startup release the host for retry',
  { timeout: Infinity },
  async () => {
    await withConsumer('readme', async (page) => {
      await page.waitForFunction(() => globalThis.fixture)
      const result = await page.evaluate(async () => {
        const { createBoard } = globalThis.fixture
        const host = globalThis.document.querySelector('#second')
        const errors = []

        try {
          await createBoard(globalThis.document.createElement('div'))
        } catch (error) {
          errors.push(error.message)
        }

        try {
          await createBoard(globalThis.document.querySelector('#board'))
        } catch (error) {
          errors.push(error.message)
        }

        try {
          await createBoard(host, {
            slots: {
              header() {
                throw new Error('Host slot failed')
              }
            }
          })
        } catch (error) {
          errors.push(error.message)
        }

        const controller = new globalThis.AbortController()
        let completeRead,
          startRead,
          closed = 0
        const reading = new Promise((resolve) => {
          startRead = resolve
        })
        const opening = createBoard(host, {
          signal: controller.signal,
          storage: {
            read() {
              startRead()

              return new Promise((resolve) => {
                completeRead = resolve
              })
            },

            initialize: async () => undefined,

            append: async () => undefined,

            close: async () => {
              closed++
            }
          }
        })

        await reading
        controller.abort(new Error('Host cancelled'))
        completeRead({ checkpoint: null, records: [] })
        try {
          await opening
        } catch (error) {
          errors.push(error.message)
        }

        const reopened = await createBoard(host)

        reopened.create('note')
        const count = reopened.getIds().length

        await reopened.destroy()

        return {
          errors,
          closed,
          count,
          frames: host.querySelectorAll('[data-workspace-host]').length
        }
      })

      assert.match(result.errors[0], /Attach/)
      assert.match(result.errors[1], /already owns/)
      assert.match(result.errors[2], /Host slot failed/)
      assert.match(result.errors[3], /Host cancelled|disposed/)
      assert.equal(result.closed, 1)
      assert.equal(result.count, 1)
      assert.equal(result.frames, 0)
    })
  }
)

for (const development of [true, false]) {
  test(
    `AI implements the packaged brief through public typed APIs - ${development ? 'development' : 'production'}`,
    { timeout: Infinity },
    async () => {
      await withConsumer(
        'ai.ts',
        async (page, { cwd }) => {
          const source = await readFile(path.join(cwd, 'scenario.ts'), 'utf8')

          assert.doesNotMatch(
            source,
            /@asyra\/(?:core|preset|asyra-whiteboard)|\/src\/|workspace:/
          )
          await writeFile(
            path.join(cwd, 'tsconfig.json'),
            JSON.stringify({
              compilerOptions: {
                target: 'ES2022',
                module: 'ESNext',
                moduleResolution: 'Bundler',
                strict: true,
                skipLibCheck: false,
                noEmit: true,
                types: [],
                lib: ['ES2022', 'DOM']
              },
              files: ['scenario.ts']
            })
          )
          execFileSync(
            process.execPath,
            [path.join(root, 'node_modules/typescript/bin/tsc'), '-p', cwd],
            {
              cwd,
              encoding: 'utf8',
              timeout: 30000,
              stdio: ['ignore', 'pipe', 'pipe']
            }
          )
          await page
            .getByRole('button', { name: 'Add ticket', exact: true })
            .click()
          await page
            .getByRole('button', { name: 'Approve selected', exact: true })
            .click()
          await expect(page.getByLabel('Review status')).toHaveText(
            'approved - Estimate 5'
          )
          await page.evaluate(() => globalThis.fixture.editor.undo())
          await expect(page.getByLabel('Review status')).toHaveText(
            'open - Estimate 5'
          )
          await page
            .getByRole('button', { name: 'View only', exact: true })
            .click()
          await expect(
            page.getByRole('button', { name: 'Add ticket', exact: true })
          ).toBeDisabled()
          await page
            .getByRole('button', { name: 'Enable editing', exact: true })
            .click()
          const original = await page.evaluate(async () => {
            await globalThis.fixture.editor.flush()
            const doc = await globalThis.fixture.saveCopy()

            return {
              version: doc.version,
              ids: globalThis.fixture.editor.getIds()
            }
          })

          assert.equal(original.version, 1)
          await page.reload()
          await page.waitForFunction(() => globalThis.fixture)
          assert.deepEqual(
            await page.evaluate(() => globalThis.fixture.editor.getIds()),
            original.ids
          )
          await page.evaluate(() =>
            globalThis.fixture.editor.select(globalThis.fixture.editor.getIds())
          )
          await expect(page.getByLabel('Review status')).toHaveText(
            'open - Estimate 5'
          )
          await page.screenshot({ path: path.join(cwd, 'ai-ticket.png') })
          await page.evaluate(() => globalThis.fixture.dispose())
          assert.equal(
            await page.evaluate(() => globalThis.fixture.cleanups),
            1
          )
          assert.deepEqual(
            await page.evaluate(() => globalThis.fixture.failures),
            []
          )
        },
        { development }
      )
    }
  )
}

test(
  'React cancels a pending mount without a stale ready callback and remounts after teardown',
  { timeout: Infinity },
  async () => {
    await withConsumer(
      'react-lifecycle.js',
      async (page) => {
        await page.waitForFunction(() => globalThis.fixture?.started)
        await page.evaluate(() => {
          globalThis.fixture.unmount()
          globalThis.fixture.finish()
        })
        await page.waitForFunction(() => globalThis.fixture.closed === 1)
        assert.equal(await page.evaluate(() => globalThis.fixture.ready), 0)
        await expect(page.locator('[data-workspace-host]')).toHaveCount(0)
        await page.evaluate(() => {
          globalThis.fixture.started = false
          globalThis.fixture.mount()
        })
        await page.waitForFunction(() => globalThis.fixture.started)
        await page.evaluate(() => globalThis.fixture.finish())
        await page.waitForFunction(() => globalThis.fixture.ready === 1)
        await page.evaluate(() => globalThis.fixture.unmount())
        await page.waitForFunction(() => globalThis.fixture.closed === 2)
        assert.deepEqual(
          await page.evaluate(() => globalThis.fixture.errors),
          []
        )
        await expect(page.locator('[data-workspace-host]')).toHaveCount(0)
      },
      { react: true, development: true }
    )
  }
)

for (const development of [true, false]) {
  test(
    `React honors host cancellation during startup and after readiness - ${development ? 'development' : 'production'}`,
    { timeout: Infinity },
    async () => {
      await withConsumer(
        'react-lifecycle.js',
        async (page) => {
          await page.waitForFunction(() => globalThis.fixture?.started)
          await page.evaluate(() => {
            globalThis.fixture.cancel()
            globalThis.fixture.finish()
          })
          await expect
            .poll(() => page.evaluate(() => globalThis.fixture.closed))
            .toBe(1)
          assert.equal(await page.evaluate(() => globalThis.fixture.ready), 0)
          await expect(page.locator('[data-workspace-host]')).toHaveCount(0)
          await page.evaluate(() => {
            globalThis.fixture.unmount()
            globalThis.fixture.started = false
            globalThis.fixture.mount()
          })
          await page.waitForFunction(() => globalThis.fixture.started)
          await page.evaluate(() => globalThis.fixture.finish())
          await page.waitForFunction(() => globalThis.fixture.ready === 1)
          await page.evaluate(() => globalThis.fixture.cancel())
          await expect
            .poll(() => page.evaluate(() => globalThis.fixture.closed))
            .toBe(2)
          await expect(page.locator('[data-workspace-host]')).toHaveCount(0)
          await page.evaluate(() => globalThis.fixture.unmount())
          assert.deepEqual(
            await page.evaluate(() => globalThis.fixture.errors),
            []
          )
        },
        { react: true, development }
      )
    }
  )
}

test(
  'installed editor supports direct connectors and in-place endpoint editing',
  { timeout: Infinity },
  async () => {
    await withConsumer('readme', async (page) => {
      await page.waitForFunction(() => globalThis.fixture)
      await page.evaluate(async () => {
        const { editor } = globalThis.fixture
        const source = await editor.create('rectangle', {
          x: 300,
          y: 240,
          width: 180,
          height: 120
        })

        await editor.create('note', { x: 650, y: 240, width: 180, height: 120 })
        await editor.select([source])
      })
      const frame = page.locator('[data-workspace-host]')
      const origin = await page.locator('[data-workspace-host]').boundingBox()

      assert.ok(origin)
      await frame
        .getByRole('button', { name: 'Connect from right', exact: true })
        .hover()
      await page.mouse.down()
      await page.mouse.move(origin.x + 650, origin.y + 300, { steps: 5 })
      await page.mouse.up()
      assert.equal(
        await page.evaluate(() => globalThis.fixture.editor.getIds().length),
        3
      )
      const endpoint = frame.getByRole('button', {
        name: 'Move arrow end',
        exact: true
      })
      const before = await endpoint.boundingBox()

      assert.ok(before)
      await endpoint.hover()
      await page.mouse.down()
      await page.mouse.move(origin.x + 650, origin.y + 450, { steps: 5 })
      const moved = await endpoint.boundingBox()

      assert.ok(moved)
      assert.equal(moved.y - before.y, 150)
      await expect(frame.locator('[data-drawing-preview]')).toHaveCount(0)
      await page.keyboard.press('Escape')
      await page.mouse.up()
      assert.deepEqual(await endpoint.boundingBox(), before)
      await page.evaluate(() => globalThis.fixture.editor.flush())
      await page.reload()
      await expect(
        frame.getByRole('status', { name: 'Board objects' })
      ).toContainText('3 objects')
      await page.mouse.click(origin.x + 565, origin.y + 300)
      assert.deepEqual(await endpoint.boundingBox(), before)
    })
  }
)

test(
  'installed editor routes an image connection and keeps pinch inside its canvas',
  { timeout: Infinity },
  async () => {
    await withConsumer('readme', async (page, { cwd }) => {
      await page.waitForFunction(() => globalThis.fixture)
      const arrowId = await page.evaluate(async () => {
        const { editor } = globalThis.fixture
        const canvas = globalThis.document.createElement('canvas')

        canvas.width = 180
        canvas.height = 120
        const context = canvas.getContext('2d')

        context.fillStyle = '#2563eb'
        context.fillRect(0, 0, 180, 120)
        context.fillStyle = '#bfdbfe'
        context.fillRect(40, 20, 40, 100)
        const blob = await new Promise((resolve) => canvas.toBlob(resolve))
        const source = await editor.insertImage(blob)

        editor.update([source], { x: 300, y: 240, width: 180, height: 120 })
        const target = editor.create('rectangle', {
          x: 650,
          y: 240,
          width: 180,
          height: 120
        })
        const arrow = editor.create('arrow', {
          start: { targetId: source, u: 0.5, v: 0 },
          end: { targetId: target, u: 0, v: 0.5 },
          text: 'Related'
        })

        editor.select([arrow])

        return arrow
      })
      const frame = page.locator('[data-workspace-host]')
      const origin = await page.locator('[data-workspace-host]').boundingBox()

      assert.ok(origin)
      const routeSegment = await frame
        .locator('[data-connection-segment]')
        .first()
        .boundingBox()

      assert.ok(routeSegment)
      await page.mouse.click(origin.x + 900, origin.y + 500)
      await page.mouse.click(
        routeSegment.x + routeSegment.width / 2,
        routeSegment.y + routeSegment.height / 2
      )
      await expect(
        frame.getByRole('button', { name: 'Move arrow end', exact: true })
      ).toBeVisible()
      await page.screenshot({ path: path.join(cwd, 'smart-image-route.png') })
      const png = await page.evaluate(() =>
        globalThis.fixture.editor.exportPng()
      )

      await writeFile(
        path.join(cwd, 'smart-routing-export.png'),
        Buffer.from(png.split(',')[1], 'base64')
      )
      await verifyRoutingIntent(page, arrowId)
      const toolbar = frame.getByRole('navigation', { name: 'Drawing tools' })
      const before = await toolbar.boundingBox()

      assert.equal(
        await frame.getByRole('application').evaluate((element) => {
          const event = new globalThis.WheelEvent('wheel', {
            bubbles: true,
            cancelable: true,
            ctrlKey: true,
            deltaY: -100 * Math.log(1.5),
            clientX: 600,
            clientY: 400
          })

          element.dispatchEvent(event)

          return event.defaultPrevented
        }),
        true
      )
      await expect(
        frame.getByRole('navigation', { name: 'Zoom controls' })
      ).toContainText('150%')
      assert.deepEqual(await toolbar.boundingBox(), before)
      const cover = await page.evaluate((arrow) => {
        const { editor } = globalThis.fixture
        const id = editor.create('rectangle', {
          x: 350,
          y: 180,
          width: 500,
          height: 300
        })

        editor.select([arrow])

        return id
      }, arrowId)
      const blocked = frame
        .getByRole('status')
        .filter({ hasText: 'Connection blocked' })

      await expect(blocked).toBeVisible()
      await page.screenshot({ path: path.join(cwd, 'blocked-connection.png') })
      await page.evaluate((id) => globalThis.fixture.editor.remove([id]), cover)
      await expect(blocked).toHaveCount(0)
    })
  }
)
