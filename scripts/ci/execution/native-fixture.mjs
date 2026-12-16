import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { fileURLToPath, URL } from 'node:url'
const script =
  'apps/asyra-design/test-data/knowledge-evaluation/native-provider-proxy.mjs'
const state =
  'process.stdout.write(JSON.stringify({home:process.env.CODEX_HOME,cwd:process.cwd()}))'
const history =
  "process.stdout.write(JSON.stringify({ home: process.env.CODEX_HOME }) + '\\n')"
const stdio = ['pipe', 'pipe', 'pipe']
const endpoint = 'http://127.0.0.1:1/v1'
const serverArgs = [
  'app-server',
  ...Object.entries({
    model_provider: 'offline_fixture',
    'model_providers.offline_fixture.name': 'Offline fixed responses',
    'model_providers.offline_fixture.base_url': endpoint,
    'model_providers.offline_fixture.wire_api': 'responses',
    'model_providers.offline_fixture.requires_openai_auth': false,
    'model_providers.offline_fixture.supports_websockets': false,
    'model_providers.offline_fixture.request_max_retries': 0,
    'model_providers.offline_fixture.stream_max_retries': 0
  }).flatMap(([key, value]) => ['-c', key + '=' + JSON.stringify(value)])
]

function regular(file) {
  assert.equal(fs.realpathSync(file), file)
  assert.ok(fs.lstatSync(file).isFile())

  return fs.readFileSync(file, 'utf8')
}

export function nativeFixture(probe, { file, args, options }) {
  assert.equal(file, process.execPath)
  const config = args[1]
  const directory = path.dirname(config)
  const mode = probe.slice(7)

  assert.equal(config, path.join(directory, 'proxy.json'))
  assert.equal(fs.realpathSync(directory), directory)
  assert.equal(path.dirname(directory), path.resolve('tmp'))
  assert.match(
    path.basename(directory),
    new RegExp(
      '^native-proxy-' +
        (mode === 'state' ? 'isolation' : mode) +
        '-[a-zA-Z0-9]{6}$'
    )
  )
  const executable =
    mode === 'history'
      ? path.join(directory, 'native-fixture.mjs')
      : process.execPath

  assert.deepEqual(JSON.parse(regular(config)), {
    executable,
    directory,
    protocol: path.join(directory, 'app.jsonl'),
    nativeProtocol: path.join(directory, 'native.jsonl'),
    processes: path.join(directory, 'processes.jsonl'),
    endpoint
  })
  assert.deepEqual(options, { stdio })
  const input = mode === 'state' ? ['-e', state] : ['app-server']

  assert.deepEqual(args, [path.resolve(script), config, ...input])
  const harness = ['exchange', 'process-client', 'native-preload'].map((name) =>
    fileURLToPath(new URL(name + '.mjs', import.meta.url))
  )

  return {
    file,
    args: [
      '--permission',
      ...harness.concat(args[0], directory).map((f) => '--allow-fs-read=' + f),
      '--allow-fs-write=' + directory,
      '--import',
      harness.at(-1),
      ...args
    ],
    options: { stdio: [...stdio, 'ignore', 'pipe', 'ipc'] },

    nested(request) {
      const home = request.options.env.CODEX_HOME

      assert.equal(fs.realpathSync(home), home)
      if (mode === 'state') {
        assert.equal(path.dirname(home), directory)
        assert.match(path.basename(home), /^native-probe-[a-zA-Z0-9]{6}$/)
      } else {
        assert.equal(home, path.join(directory, 'native-state'))
      }

      const env = { CODEX_HOME: home, HOME: home, TMPDIR: home }

      assert.deepEqual(request, {
        method: 'spawn',
        file: executable,
        args: mode === 'state' ? input : serverArgs,
        options: { cwd: directory, stdio, env }
      })
      if (mode === 'history') {
        assert.equal(
          regular(executable),
          '#!' + process.execPath + '\n' + history + '\n'
        )
      }

      return {
        file,
        args: [
          '--permission',
          ...(mode === 'history'
            ? ['--allow-fs-read=' + executable, executable]
            : []),
          ...request.args
        ],
        options: { cwd: directory, env, stdio }
      }
    }
  }
}
