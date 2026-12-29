import os from 'node:os'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

function detectDevLanIp() {
  const nets = os.networkInterfaces()
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      const isV4 = net.family === 'IPv4' || net.family === 4
      if (isV4 && !net.internal) {
        return net.address
      }
    }
  }
  return null
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  envDir: '../',
  define: {
    __DEV_LAN_IP__: JSON.stringify(detectDevLanIp()),
  },
  server: {
    host: true,
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, '')
      },
      '/uploads': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      }
    }
  }
})
