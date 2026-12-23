import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  build: { rolldownOptions: { input: ['index.html', 'about.html', 'privacy.html'] } },
  resolve: { alias: { '@': path.resolve(import.meta.dirname, './src') } },
})
