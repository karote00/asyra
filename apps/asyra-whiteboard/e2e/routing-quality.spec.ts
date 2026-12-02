import { expect, test, type Page } from '@playwright/test'
import { readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { assertNoRetraces, readRoute } from './route-assertions'

type Pair = [number, number]
const scenes: {
  name: string
  source: [Pair, Pair]
  target: [Pair, Pair]
  ports: [Pair, Pair]
  obstacle?: [Pair, Pair]
}[] = [
  {
    name: 'centered',
    source: [
      [150, 250],
      [330, 370]
    ],
    target: [
      [750, 500],
      [930, 620]
    ],
    ports: [
      [330, 310],
      [750, 560]
    ]
  },
  {
    name: 'narrow-gap',
    source: [
      [250, 250],
      [450, 450]
    ],
    target: [
      [460, 350],
      [660, 550]
    ],
    ports: [
      [450, 350],
      [460, 450]
    ]
  },
  {
    name: 'obstacle',
    source: [
      [100, 300],
      [220, 440]
    ],
    target: [
      [860, 320],
      [1000, 460]
    ],
    ports: [
      [220, 370],
      [860, 390]
    ],
    obstacle: [
      [420, 240],
      [600, 500]
    ]
  }
]

async function draw(page: Page, tool: string, points: [Pair, Pair]) {
  await page.getByRole('button', { name: tool, exact: true }).click()
  await page.mouse.move(...points[0])
  await page.mouse.down()
  await page.mouse.move(...points[1], { steps: 4 })
  await page.mouse.up()
  if (tool !== 'Arrow') {
    await page.keyboard.press('Escape')
  }
}

for (const dpr of [1, 2]) {
  test.describe(`routing at DPR ${dpr}`, () => {
    test.use({ deviceScaleFactor: dpr })
    for (const scene of scenes) {
      test(scene.name, async ({ page }, info) => {
        await page.goto('/')
        await draw(page, 'Rectangle', scene.source)
        await draw(page, 'Rectangle', scene.target)
        if (scene.obstacle) {
          await draw(page, 'Rectangle', scene.obstacle)
        }

        await draw(page, 'Arrow', scene.ports)
        const points = await readRoute(page)

        assertNoRetraces(points)
        expect(points[0]?.x).toBeCloseTo(scene.ports[0][0], 2)
        expect(points[0]?.y).toBeCloseTo(scene.ports[0][1], 2)
        expect(points.at(-1)?.x).toBeCloseTo(scene.ports[1][0], 2)
        expect(points.at(-1)?.y).toBeCloseTo(scene.ports[1][1], 2)
        await expect(
          page.getByText('Connection blocked', { exact: false })
        ).toHaveCount(0)
        const segments = page.locator('[data-connection-segment]')
        let longest = segments.first(),
          length = 0

        for (const segment of await segments.all()) {
          const box = await segment.boundingBox()

          if (box && Math.max(box.width, box.height) > length) {
            longest = segment
            length = Math.max(box.width, box.height)
          }
        }

        const box = await longest.boundingBox()

        if (!box) {
          throw new Error('Missing route segment')
        }

        if (scene.name === 'obstacle') {
          await longest.dblclick()
          const editor = page.getByRole('textbox', {
            name: 'Edit text',
            exact: true
          })

          await editor.fill('Dependency')
          await editor.press('ControlOrMeta+Enter')
        }

        await page.screenshot({ path: info.outputPath('selected-100.png') })
        await page.keyboard.press('Escape')
        await page.screenshot({ path: info.outputPath('unselected-100.png') })
        let center = { x: box.x + box.width / 2, y: box.y + box.height / 2 }

        if (scene.name === 'centered') {
          center = points[1] ?? center
        } else if (scene.name === 'obstacle') {
          const bottom = Math.max(...points.map((p) => p.y))
          const corners = points.filter((p) => p.y === bottom)

          center = {
            x: corners.reduce((sum, p) => sum + p.x, 0) / corners.length,
            y: bottom
          }
        }

        await page.mouse.move(center.x, center.y)
        await page.keyboard.down('Control')
        const wheel = page.evaluate(
          () =>
            new Promise<number>((resolve) => {
              window.addEventListener(
                'wheel',
                (event) => resolve(event.deltaY),
                { once: true }
              )
            })
        )

        // Chromium's emulated wheel input divides deltas by deviceScaleFactor.
        // Verify the actual CSS-pixel event rather than weakening the zoom oracle.
        await page.mouse.wheel(0, -Math.log(2) * 100 * dpr)
        const emittedWheelDelta = await wheel

        expect(emittedWheelDelta).toBeCloseTo(-Math.log(2) * 100, 4)
        await page.keyboard.up('Control')
        await expect(
          page.getByRole('navigation', { name: 'Zoom controls' })
        ).toContainText('200%')
        await page.screenshot({
          path: info.outputPath('detail-200.png'),
          clip: {
            x: Math.max(0, center.x - 240),
            y: Math.max(0, center.y - 220),
            width: 480,
            height: 440
          }
        })
        const download = page.waitForEvent('download')

        await page
          .getByRole('button', { name: 'Export PNG', exact: true })
          .click()
        await (await download).saveAs(info.outputPath('export.png'))
        const jsonDownload = page.waitForEvent('download')

        await page
          .getByRole('button', { name: 'Export JSON', exact: true })
          .click()
        const seedPath = info.outputPath('board.json')

        await (await jsonDownload).saveAs(seedPath)
        const seed = await readFile(seedPath, 'utf8')

        await writeFile(
          info.outputPath('review.json'),
          JSON.stringify(
            {
              url: page.url(),
              scope: 'e2e/routing-quality.spec.ts',
              command:
                'playwright test e2e/routing-quality.spec.ts --reporter=line --workers=1',
              viewport: page.viewportSize(),
              dpr,
              emittedWheelDelta,
              zoom: [1, 2],
              overlays: ['selected', 'unselected'],
              scene: scene.name,
              route: points,
              ids: Object.keys(JSON.parse(seed).core.props),
              sourceHash: createHash('sha256').update(seed).digest('hex'),
              screenshots: [
                'selected-100.png',
                'unselected-100.png',
                'detail-200.png',
                'export.png'
              ]
            },
            null,
            2
          )
        )
      })
    }
  })
}
