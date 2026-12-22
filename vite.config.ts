import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

function taskifyLocalSyncHubPlugin() {
  return {
    name: 'taskify-local-sync-hub',
    apply: 'serve' as const,
    configureServer(server: any) {
      const { createLocalSyncHub } = require('./scripts/local-sync-hub.cjs');
      const { scanInstalledDesktopApps } = require('./scripts/list-desktop-apps.cjs');
      const hub = createLocalSyncHub({ port: 8765 });
      let hubInfo: any = null;
      void hub.start().then((info: any) => {
        hubInfo = info;
      });

      server.middlewares.use('/api/sync-info', (_req: any, res: any) => {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.end(JSON.stringify(hubInfo || hub.getInfo()));
      });

      server.middlewares.use('/api/desktop-apps', async (req: any, res: any) => {
        const remote = req.socket?.remoteAddress || '';
        const isLoopback = remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1';
        if (!isLoopback) {
          res.statusCode = 403;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ apps: [] }));
          return;
        }
        try {
          const force = typeof req.url === 'string' && req.url.includes('refresh=1');
          const apps = await scanInstalledDesktopApps({ force });
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ apps }));
        } catch {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ apps: [] }));
        }
      });

      server.httpServer?.once('close', () => {
        hub.stop();
      });
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    taskifyLocalSyncHubPlugin(),
  ],
  resolve: {
    alias: {
      '@features': path.resolve(__dirname, './features'),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom'],
          'vendor-motion': ['framer-motion'],
          'vendor-db': ['dexie', 'dexie-react-hooks'],
          'vendor-icons': ['lucide-react'],
        },
      },
    },
    chunkSizeWarningLimit: 800,
  },
  server: {
    port: 5173,
    host: true,
  },
});
