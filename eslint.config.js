import cadence from './scripts/ci/test-cadence.json' with { type: 'json' }
import { browserTests } from './scripts/ci/pull-request-policy.cjs'
import tseslint from 'typescript-eslint'
import js from '@eslint/js'
import eslintPluginPrettierRecommended from 'eslint-plugin-prettier/recommended'
import readability from './scripts/eslint-readability.mjs'
import { fileURLToPath } from 'url'
import path from 'path'
import { existsSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

export const sharedLintConfig = tseslint.config(
  js.configs.recommended,
  {
    languageOptions: {
      parserOptions: {
        tsconfigRootDir: __dirname
      }
    }
  },
  {
    ignores: [
      // Generated outputs are a lint policy. Git visibility cannot hide authored code.
      '**/dist/**',
      '**/coverage/**',
      '**/tmp/**',
      '**/.turbo/**',
      '**/.next/**',
      '**/.artifacts/**',
      '**/.app-data/**',
      '**/test-results/**',
      '**/playwright-report/**',
      '**/target/**',
      'apps/*/distribution/**',
      'apps/*/visual-review-records/**',
      'apps/asyra-framework-site/out/**',
      '.ci-workspace-results/**',
      '.worktrees/**',
      '.context-rag/**',
      '.yarn/**',
      '.pnp.*',
      'create-app/*/template/**',
      '.claude/**/*',
      'docs/**/*',
      'tools/flow-inspector/workspace/generated/**/*',
      'tools/flow-inspector/workspace/workspace-bundle.data.js',
      '**/*.md',
      '**/*.mdx',
      '**/next-env.d.ts'
    ]
  },
  tseslint.configs.recommended,
  tseslint.configs.strict,
  tseslint.configs.stylistic,
  eslintPluginPrettierRecommended,
  readability,
  {
    rules: {
      curly: ['error', 'all'],
      'no-nested-ternary': 'error',
      'no-unassigned-vars': 'off',
      'no-useless-assignment': 'off',
      'preserve-caught-error': 'off'
    }
  },
  {
    files: [
      'apps/**/*.{ts,tsx}',
      'create-app/**/*.{ts,tsx}',
      'packages/**/*.{ts,tsx}'
    ],
    rules: {
      // Disable ESLint formatting rules that conflict with Prettier
      // indent: ['error', 2, { SwitchCase: 1 }], // Disabled - handled by Prettier
      // quotes: ['error', 'single'], // Disabled - handled by Prettier
      'no-console': 'warn',
      '@typescript-eslint/no-empty-object-type': 'off',
      'no-unused-vars': 'off',
      '@typescript-eslint/no-useless-constructor': 'off',
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          vars: 'all',
          args: 'none',
          varsIgnorePattern: '^_',
          argsIgnorePattern: '^_',
          ignoreRestSiblings: true,
          caughtErrors: 'none'
        }
      ],
      '@typescript-eslint/consistent-generic-constructors': 'off',
      '@typescript-eslint/no-inferrable-types': [
        'error',
        {
          ignoreProperties: true
        }
      ]
    }
  },
  {
    files: ['tools/flow-inspector/src/**/*.jsx'],
    languageOptions: {
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: {
        fetch: 'readonly',
        window: 'readonly',
        crypto: 'readonly',
        AbortController: 'readonly',
        TextEncoder: 'readonly',
        URLSearchParams: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly'
      }
    }
  },
  {
    files: ['**/enum.ts'],
    rules: {
      'no-unused-vars': 'off'
    }
  },
  {
    // Manifest-pinned historical evidence must retain its original bytes.
    files: [
      'apps/asyra-fieldscope/src/domain/__tests__/fixtures/pre-p5b-source/**/*.ts'
    ],
    rules: {
      curly: 'off',
      '@stylistic/padding-line-between-statements': 'off',
      '@stylistic/lines-between-class-members': 'off',
      'readability/object-function-spacing': 'off',
      'prettier/prettier': 'off'
    }
  },
  {
    files: [
      'scripts/**/*.{js,mjs,cjs}',
      'create-app/**/*.js',
      'tools/**/*.cjs'
    ],
    languageOptions: {
      globals: {
        console: 'readonly',
        process: 'readonly',
        require: 'readonly',
        __dirname: 'readonly',
        __filename: 'readonly',
        Buffer: 'readonly',
        structuredClone: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        module: 'readonly'
      }
    }
  },
  {
    files: ['tools/flow-inspector/inspectors/**/*.cjs'],
    rules: {
      '@typescript-eslint/no-require-imports': 'off',
      'no-redeclare': 'off',
      'no-useless-escape': 'off',
      'prettier/prettier': 'off'
    }
  }
)

// Standalone consumer snapshots own their lint rules. Keep them in the root
// scan without applying repository-only formatting or importing Git ignores.
const consumers = [
  'fixtures/adoption-priority-consumer',
  'fixtures/app-update-text-consumer',
  'fixtures/app-update-text-cross-version',
  'fixtures/app-update-text-subsequent'
]
const consumerLint = []

const ignoreOnly = (config) =>
  config.ignores &&
  Object.keys(config).every((key) => ['ignores', 'name'].includes(key))

for (const basePath of consumers) {
  const directory = path.resolve(__dirname, basePath)

  if (existsSync(directory)) {
    const { default: rules } = await import(
      pathToFileURL(path.join(directory, 'eslint.config.js'))
    )

    consumerLint.push(
      ...rules
        .filter((config) => !ignoreOnly(config))
        .map((config) => ({ ...config, basePath }))
    )
  }
}

export default [
  {
    ignores: [
      '**/e2e/**',
      '**/*.browser.spec.*',
      '**/*.browser-test.*',
      '**/playwright*.config.*',
      '**/__tests__/playwright-*.mjs',
      ...cadence.browserChecks.supportFiles,
      ...cadence.browserChecks.localTests,
      'scripts/__tests__/production-artifacts.browser.test.mjs',
      ...browserTests
    ]
  },
  ...sharedLintConfig.map((config) =>
    ignoreOnly(config)
      ? config
      : {
          ...config,
          ignores: [
            ...(config.ignores ?? []),
            ...consumers.map((dir) => dir + '/**')
          ]
        }
  ),
  ...consumerLint
]
