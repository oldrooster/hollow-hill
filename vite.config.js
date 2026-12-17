import { defineConfig } from 'vite';
import { attachWorlds } from './server/worlds.js';

// Lets players meet while developing too, through the same code the real server uses.
const multiplayer = {
  name: 'multiplayer',
  configureServer: ({ httpServer }) => { if (httpServer) attachWorlds(httpServer); },
  configurePreviewServer: ({ httpServer }) => { attachWorlds(httpServer); },
};

export default defineConfig(({ command }) => ({
  base: './', // relative asset paths, so dist/ works from any folder or sub-path
  plugins: [multiplayer],
  // Marks each build, so a page left open through an update doesn't join a world that has changed.
  define: { __BUILD__: JSON.stringify(command === 'build' ? Date.now().toString(36) : 'dev') },
  server: { host: true, port: 5173 },
  preview: { host: true, port: 4173 },
  build: { chunkSizeWarningLimit: 900 },
}));
