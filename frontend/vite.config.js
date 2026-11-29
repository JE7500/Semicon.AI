
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { fileURLToPath } from 'node:url'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const repoRoot = fileURLToPath(new URL('..', import.meta.url))
  const env = loadEnv(mode, repoRoot, 'SEMICON_')
  return {
  devtools: {
    apply: 'serve',
  },
  plugins: [react()],
  server: {
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8001',
        changeOrigin: true,
        headers: env.SEMICON_API_TOKEN
          ? { Authorization: `Bearer ${env.SEMICON_API_TOKEN}` }
          : {},
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
  }
})
