import preact from '@preact/preset-vite'
import { defineConfig } from 'vite'

export default defineConfig({
  base: './', // Works under any path, such as name.github.io/effective-collective/
  plugins: [preact()],
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
  server: { fs: { allow: ['..'] } }, // The docs are in ../docs
})
