import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import basicSsl from '@vitejs/plugin-basic-ssl'

const useSsl = process.env.VITE_USE_SSL === 'true'

// https://vite.dev/config/
export default defineConfig(async ({ command }) => {
  const whatsappPlugins = command === 'serve'
    ? [(await import('./server/whatsappPlugin.ts')).whatsappApiPlugin()]
    : []

  return {
    plugins: [
      react(),
      tailwindcss(),
      ...(useSsl ? [basicSsl()] : []),
      ...whatsappPlugins,
    ],
    server: {
      host: '0.0.0.0',
      port: 5173,
    },
  }
})