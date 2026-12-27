import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  // The client is in India; tests run in that time zone on every machine.
  test: { env: { TZ: 'Asia/Kolkata' } },
})
