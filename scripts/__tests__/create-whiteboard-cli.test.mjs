import { URL } from 'node:url'
import fs from 'node:fs'
import test from 'node:test'
import { checkEditor } from './editor-cli-fixture.mjs'
test('whiteboard announces the configured product after installation', (t) =>
  checkEditor(
    t,
    fs.readFileSync(
      new URL(
        '../../create-app/asyra-whiteboard/bin/index.js',
        import.meta.url
      ),
      'utf8'
    ),
    fs.readFileSync(
      new URL(
        '../../create-app/asyra-whiteboard/package.json',
        import.meta.url
      ),
      'utf8'
    ),
    fs.readFileSync(
      new URL(
        '../../create-app/asyra-whiteboard/template/.env.example',
        import.meta.url
      ),
      'utf8'
    ),
    fs.readFileSync(
      new URL(
        '../../create-app/asyra-whiteboard/template/package.json',
        import.meta.url
      ),
      'utf8'
    )
  ))
