import { consumers, lintIgnores } from './lint-files.mjs'

import tseslint from 'typescript-eslint'
import js from '@eslint/js'
import eslintPluginPrettierRecommended from 'eslint-plugin-prettier/recommended'
import readability from '../eslint-readability.mjs'
import { fileURLToPath } from 'url'
import path from 'path'
const __filename = fileURLToPath(import.meta.url)
const __dirname = path.resolve(path.dirname(__filename), '../..')

const sharedLintConfig = tseslint.config(
  js.configs.recommended,
  {
    languageOptions: {
      parserOptions: {
        tsconfigRootDir: __dirname
      }
    }
  },
  {
    ignores: lintIgnores
  },
  tseslint.configs.recommended,
  tseslint.configs.strict,
  tseslint.configs.stylistic,
  eslintPluginPrettierRecommended,
  ...consumers.map((basePath) => ({
    basePath,
    languageOptions: {
      parserOptions: { tsconfigRootDir: path.resolve(__dirname, basePath) }
    }
  })),
  {
    ...readability,
    ignores: [
      ...(readability.ignores ?? []),
      ...consumers.map((dir) => dir + '/**')
    ]
  },
  {
    ignores: consumers.map((dir) => dir + '/**'),
    rules: { curly: ['error', 'all'] }
  },
  {
    rules: {
      'no-nested-ternary': 'error',
      'no-unassigned-vars': 'off',
      'no-useless-assignment': 'off',
      'preserve-caught-error': 'off'
    }
  },
  {
    files: [
      'apps/**/*.{ts,tsx}',
      'experiments/**/*.{ts,tsx}',
      'create-app/**/*.{ts,tsx}',
      'packages/**/*.{ts,tsx}',
      ...consumers.map((dir) => dir + '/**/*.{ts,tsx}')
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

export default sharedLintConfig
