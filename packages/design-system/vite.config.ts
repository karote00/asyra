import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import svgr from 'vite-plugin-svgr'
import dts from 'vite-plugin-dts'
import { resolve } from 'path'
import packageJson from './package.json' with { type: 'json' }

export default defineConfig({
  plugins: [
    tailwindcss(),
    react(),
    svgr({
      svgrOptions: {
        runtimeConfig: false,
        icon: true
      }
    }),
    dts({
      afterDiagnostic(diagnostics) {
        if (diagnostics.length) {
          throw new Error('Library declaration generation failed')
        }
      }
    })
  ],
  build: {
    lib: {
      entry: resolve(import.meta.dirname, './src/index.tsx'),
      name: 'DesignSystem',

      fileName: (format) => `index.${format}.js`
    },
    rolldownOptions: {
      external: [
        ...Object.keys(packageJson.peerDependencies),
        'react/jsx-runtime'
      ],
      output: {
        globals: {
          react: 'React',
          'react/jsx-runtime': 'ReactJSXRuntime',
          'react-dom': 'ReactDOM'
        }
      }
    },
    sourcemap: true,
    emptyOutDir: false
  },
  server: {
    watch: {
      ignored: ['**/dist/**']
    }
  }
})
