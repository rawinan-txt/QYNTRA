import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // Override for side-by-side dev/e2e servers, e.g. GOLDQUANT_API_URL=http://127.0.0.1:8001
    proxy: { '/api': { target: process.env.GOLDQUANT_API_URL ?? 'http://127.0.0.1:8000', changeOrigin: true } },
  },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
})
