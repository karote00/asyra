import type { UserConfig } from 'vite'
import { scenePlugin } from './server/scene-plugin'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default {
  base: './',
  plugins: [scenePlugin(), react(), tailwindcss()],
  build: { target: 'es2022' },
  optimizeDeps: {
    include: [
      '@asyra/core',
      '@asyra/preset',
      '@asyra/preset/spatial',
      '@asyra/preset/spatial-contract'
    ]
  }
} satisfies UserConfig
