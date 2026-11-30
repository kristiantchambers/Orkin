import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: process.env.VITE_BASE ?? '/',
  plugins: [react()],
  build: {
    chunkSizeWarningLimit: 1500, // salish-water (offline fallback) and maplibre are lazy chunks
    rolldownOptions: {
      output: {
        advancedChunks: {
          groups: [
            { name: 'maplibre', test: /maplibre-gl/ },
            { name: 'charts', test: /recharts|d3-|victory/ },
          ],
        },
      },
    },
  },
});
