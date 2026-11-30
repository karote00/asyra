import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { createBundle } from '../../../../scripts/developer-agent-bundle.mjs'
import { installDesign } from '../../__tests__/first-install.mjs'
import { requirements } from './cases.mjs'

const root = fileURLToPath(new URL('../../../../', import.meta.url))
const archives = process.argv.slice(2).map((file) => path.resolve(file))

if (archives.length !== 2) {
  throw new Error('Supply the candidate Canvas and Design tarballs.')
}

const scratch = path.join(root, 'tmp')

await fs.mkdir(scratch, { recursive: true })
const run = await fs.mkdtemp(path.join(scratch, 'design-cold-start-'))
const cache = path.join(run, 'npm-cache')
const plugin = createBundle(root).directory
const skill = path.join('skills', path.basename(plugin))
const receipt = {}

for (const file of archives) {
  receipt[path.basename(file)] =
    'sha512-' +
    createHash('sha512')
      .update(await fs.readFile(file))
      .digest('base64')
}

await fs.writeFile(
  path.join(run, 'archives.json'),
  JSON.stringify(receipt, null, 2)
)
const versions = {}

for (const name of [
  'react',
  'react-dom',
  '@types/react',
  '@types/react-dom',
  'vite',
  'typescript'
]) {
  versions[name] = JSON.parse(
    await fs.readFile(
      path.join(root, 'node_modules', name, 'package.json'),
      'utf8'
    )
  ).version
}

for (const [id, prompt] of Object.entries(requirements)) {
  const cwd = path.join(run, id)

  await fs.mkdir(path.join(cwd, 'src'), { recursive: true })
  await fs.writeFile(
    path.join(cwd, 'package.json'),
    JSON.stringify(
      {
        name: 'drawing-product',
        private: true,
        type: 'module',
        scripts: { build: 'tsc --noEmit && vite build' },
        dependencies: {
          react: versions.react,
          'react-dom': versions['react-dom']
        },
        devDependencies: Object.fromEntries(
          Object.entries(versions).filter(
            ([name]) => !['react', 'react-dom'].includes(name)
          )
        )
      },
      null,
      2
    )
  )
  execFileSync(
    'npm',
    ['install', '--ignore-scripts', '--no-audit', '--no-fund'],
    {
      cwd,
      env: { ...process.env, npm_config_cache: cache }
    }
  )
  const files = archives.map((file) => path.basename(file))

  for (const [index, file] of archives.entries()) {
    await fs.copyFile(file, path.join(cwd, files[index]))
  }

  await installDesign(cwd, files, cache)
  for (const file of files) {
    await fs.unlink(path.join(cwd, file))
  }

  await fs.writeFile(
    path.join(cwd, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: {
        target: 'ES2022',
        module: 'ESNext',
        moduleResolution: 'bundler',
        jsx: 'react-jsx',
        strict: true,
        noEmit: true,
        typeRoots: ['./node_modules/@types']
      },
      include: ['src']
    })
  )
  await fs.writeFile(
    path.join(cwd, 'index.html'),
    '<div id="root"></div><script type="module" src="/src/main.tsx"></script>\n'
  )
  await fs.writeFile(
    path.join(cwd, 'src/main.tsx'),
    "import { createRoot } from 'react-dom/client'\nimport App from './App'\ncreateRoot(document.getElementById('root')!).render(<App />)\n"
  )
  await fs.writeFile(
    path.join(cwd, 'src/App.tsx'),
    'export default function App() { return <main /> }\n'
  )
  execFileSync('npm', ['run', 'build'], {
    cwd,
    env: { ...process.env, npm_config_cache: cache }
  })
  await fs.rm(path.join(cwd, 'dist'), { recursive: true })
  await fs.writeFile(path.join(cwd, 'REQUEST.txt'), prompt + '\n')
  await fs.copyFile(
    path.join(root, 'apps/asyra-framework-site/public/llms.txt'),
    path.join(cwd, 'llms.txt')
  )
  await fs.cp(path.join(plugin, skill), path.join(cwd, skill), {
    recursive: true
  })
}

process.stdout.write(run + '\n')
