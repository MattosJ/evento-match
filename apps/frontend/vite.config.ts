import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      // Evita CORS em desenvolvimento: /api é repassado para a API.
      '/api': 'http://localhost:4000',
    },
  },
});
