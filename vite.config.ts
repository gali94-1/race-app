import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    // Only this computer can open the app.
    host: 'localhost',
    // Saved runs belong to one exact address, so never switch port silently.
    port: 5173,
    strictPort: true,
  },
})
