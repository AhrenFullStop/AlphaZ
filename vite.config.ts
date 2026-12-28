import { defineConfig } from 'vite';
import purr from '@purrnet/vite';

export default defineConfig({
  base: '/AlphaZ/',
  plugins: [
    purr({
      tickRate: 30,
      maxPlayers: 2,
      hostMigration: false,
    }),
  ],
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
    target: 'es2022',
  },
  server: {
    port: 5173,
    host: true,
  },
});
