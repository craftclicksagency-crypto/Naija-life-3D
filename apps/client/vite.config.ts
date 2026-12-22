import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { fileURLToPath } from 'url';

import fs from 'fs';
import type { IncomingMessage, ServerResponse } from 'http';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Dev-only endpoints that write files are restricted to this machine, so running the
 * dev server on the LAN (npm run dev:lan) never lets other devices write to disk.
 */
function localOnly(req: IncomingMessage, res: ServerResponse): boolean {
  const a = req.socket.remoteAddress ?? '';
  if (a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1') return true;
  res.statusCode = 403;
  res.end('Forbidden: dev write endpoints are local-only');
  return false;
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    {
      name: 'save-glb-plugin',
      configureServer(server) {
        server.middlewares.use('/api/save-glb', (req, res) => {
          if (!localOnly(req, res)) return;
          if (req.method === 'POST') {
            const chunks: any[] = [];
            req.on('data', (chunk) => chunks.push(chunk));
            req.on('end', () => {
              const buffer = Buffer.concat(chunks);
              const rootPath = path.resolve(__dirname, '../../wuse_2_city.glb');
              const publicModelsDir = path.resolve(__dirname, 'public/models');
              const publicPath = path.resolve(publicModelsDir, 'wuse_2_city.glb');

              if (!fs.existsSync(publicModelsDir)) {
                fs.mkdirSync(publicModelsDir, { recursive: true });
              }

              fs.writeFileSync(rootPath, buffer);
              fs.writeFileSync(publicPath, buffer);

              res.setHeader('Content-Type', 'application/json');
              res.statusCode = 200;
              res.end(JSON.stringify({ success: true, size: buffer.length, rootPath, publicPath }));
            });
          } else {
            res.statusCode = 405;
            res.end('Method Not Allowed');
          }
        });
      },
    },
    {
      // Dev-only: serves the street reference photo to ?refView (never part of the build)
      // and saves comparison captures under docs/reference/renders/.
      name: 'reference-compare-plugin',
      configureServer(server) {
        server.middlewares.use('/__reference', (req, res) => {
          const file = path.resolve(__dirname, '../../docs/reference', path.basename(req.url ?? ''));
          if (!fs.existsSync(file)) {
            res.statusCode = 404;
            res.end('Not found');
            return;
          }
          res.setHeader('Content-Type', file.endsWith('.webp') ? 'image/webp' : 'image/png');
          fs.createReadStream(file).pipe(res);
        });
        server.middlewares.use('/api/save-image', (req, res) => {
          if (!localOnly(req, res)) return;
          if (req.method !== 'POST') {
            res.statusCode = 405;
            res.end('Method Not Allowed');
            return;
          }
          const url = new URL(req.url ?? '', 'http://localhost');
          const name = (url.searchParams.get('name') ?? 'capture').replace(/[^\w.-]/g, '_');
          const chunks: Buffer[] = [];
          req.on('data', (chunk) => chunks.push(chunk));
          req.on('end', () => {
            const dir = path.resolve(__dirname, '../../docs/reference/renders');
            fs.mkdirSync(dir, { recursive: true });
            const file = path.resolve(dir, `${name}.png`);
            fs.writeFileSync(file, Buffer.concat(chunks));
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ path: file }));
          });
        });
      },
    },
    {
      // Dev-only: stores canvas recordings posted by src/dev/canvasRecorder.ts
      name: 'save-recording-plugin',
      configureServer(server) {
        server.middlewares.use('/api/save-recording', (req, res) => {
          if (!localOnly(req, res)) return;
          if (req.method !== 'POST') {
            res.statusCode = 405;
            res.end('Method Not Allowed');
            return;
          }
          const url = new URL(req.url ?? '', 'http://localhost');
          const name = (url.searchParams.get('name') ?? 'recording').replace(/[^\w.-]/g, '_');
          const chunks: Buffer[] = [];
          req.on('data', (chunk) => chunks.push(chunk));
          req.on('end', () => {
            const dir = path.resolve(__dirname, '../../docs/recordings');
            fs.mkdirSync(dir, { recursive: true });
            const file = path.resolve(dir, `${name}.webm`);
            fs.writeFileSync(file, Buffer.concat(chunks));
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ path: file }));
          });
        });
      },
    },
  ],
  resolve: {
    alias: {
      '@naija-life/shared': path.resolve(__dirname, '../../packages/shared/src/index.ts'),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'three-vendor': ['three', '@react-three/fiber', '@react-three/drei'],
        },
      },
    },
  },
  server: {
    port: 5173,
    // Local only by default. For phone testing on the same Wi-Fi use `npm run dev:lan`
    // (binds the LAN interfaces; never port-forward this server to the internet).
    host: 'localhost',
    strictPort: true,
  },
});
