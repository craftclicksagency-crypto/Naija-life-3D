import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import cityFleet from './src/world/vehicles/cityFleet.json';
import vehicleManifest from './src/world/vehicles/vehicleManifest.json';
import { VEHICLE_MODELS_ACTIVE } from './src/world/vehicles/vehicleAvailability';
import { clearedVehicles } from './src/gameplay/releaseFleet';
import { createAccountHandler } from '../server/accounts.mjs';

import fs from 'fs';
import type { IncomingMessage, ServerResponse } from 'http';

const accounts = createAccountHandler({
  dbPath: process.env.NAIJA_ACCOUNT_DB || path.resolve(__dirname, '../../.local/accounts.sqlite'),
  allowedOrigins: (process.env.NAIJA_ACCOUNT_ORIGINS ?? '').split(',').map(value => value.trim()).filter(Boolean),
});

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

// Vehicles whose licence is verified (assets/licences/vehicles.json). A release build (--mode release) keeps only
// these in traffic and motorcades (src/gameplay/releaseFleet.ts, F08.1).
const releaseCleared = clearedVehicles(JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../assets/licences/vehicles.json'), 'utf8')));

/** The owner's private Android test app. The only build that may hold models/dev-only (owner, 19 Dec 2026); never published. */
const TEST_APP_MODE = 'android-perf';

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  // Test servers set their own cache folder (VITE_CACHE_DIR): several dev servers sharing node_modules/.vite rebuild it
  // under each other ("Re-optimizing dependencies because vite config has changed"), and a page loading modules at that
  // moment fails ("The game could not load."). Unset, the default folder is used as before.
  ...(process.env.VITE_CACHE_DIR ? { cacheDir: process.env.VITE_CACHE_DIR } : {}),
  define: {
    // the owner's town model is only on the owner's machine (world/town/townPlan.ts)
    __TOWN_MODEL__: JSON.stringify(fs.existsSync(path.resolve(__dirname, 'public/models/dev-only/adzope-town.json'))),
    // likewise the model of New Dawn's rooms (world/community/shanty.ts)
    __SLUM_KIT__: JSON.stringify(fs.existsSync(path.resolve(__dirname, 'public/models/dev-only/slum-kit.glb'))),
    // the owner's building models from Sketchfab exports (the market, the hotel, the penthouse) are only on the owner's machine too: the ids of
    // those present (world/wuse2/modelSites.ts; build-market-el-naija.mjs, build-naijalyfe-hotel.mjs, build-naijalyfe-penthouse.mjs)
    __DEV_ONLY_BUILDINGS__: JSON.stringify((() => { const d = path.resolve(__dirname, 'public/models/dev-only/buildings'); return fs.existsSync(d) ? fs.readdirSync(d).filter((f) => f.endsWith('.glb') && fs.existsSync(path.join(d, 'hq', f))).map((f) => f.slice(0, -4)) : []; })()),
    // and the owner's club interiors (Sketchfab exports): the ids with a model and its walking grid (world/wuse2/interiors/
    // modelInteriors.ts; build-club-interiors.mjs)
    __DEV_ONLY_INTERIORS__: JSON.stringify((() => { const d = path.resolve(__dirname, 'public/models/dev-only/interiors'); return fs.existsSync(d) ? fs.readdirSync(d).filter((f) => f.endsWith('.nav.json') && fs.existsSync(path.join(d, f.replace('.nav.json', '.glb')))).map((f) => f.slice(0, -9)) : []; })()),
    __RELEASE_CLEARED_VEHICLES__: JSON.stringify(releaseCleared),
  },
  plugins: [
    react(),
    {
      name: 'naija-accounts',
      configureServer(server) { server.middlewares.use(accounts); },
      configurePreviewServer(server) { server.middlewares.use(accounts); },
    },
    {
      // Ship the optimised models only. The original uploads remain in the workspace.
      name: 'mobile-public-assets',
      apply: 'build',
      writeBundle({ dir }) {
        if (!dir) return;
        const source = path.resolve(__dirname, 'public');
        // A painted copy's own original (`paintedFrom`, still carrying the maker's badges) is not shipped either.
        const originals = new Set(Object.values(cityFleet).flatMap((vehicle: { source: string; paintedFrom?: { source: string } }) =>
          [vehicle.source, vehicle.paintedFrom?.source].filter((name): name is string => !!name)
            .map(name => path.join(source, 'models', 'vehicles', name))));
        // Intermediate painted copies superseded in F08.1 (plates replaced, badges still on); still in the workspace.
        for (const name of ['Car 4k (game plates)', 'Car D (game plates)'])
          originals.add(path.join(source, 'models', 'vehicles', name + '.glb'));
        for(const name of ['Cloth 1','Cloth 2','Cloth 3','Street Dressing (Cloth) 4','Hoody dress 5','Street Ware 6','Out fit 7','bike cloth','Cloth 9',...Array.from({length:9},(_,i)=>'look'+(i+1))])
          originals.add(path.join(source,'models','outfits',name+'.glb'));
        // Raw character uploads: the game loads only the optimised /models/characters/<id>.glb made from them
        // (characterAssets.ts keeps their names as `source`). white_mesh is an old test mesh.
        for(const name of ['9_Years_Old_Boy_','10_Years_Old_boy_','Boy_13_years','7 Years Old Girl','9 Years Old girl','12 Years Old Girl',
          'Bike Rider','Street guy','Meshy_AI_Zara_20261211_animate','Meshy_AI_Character_2_20261211_animate',
          'Meshy_AI_Ankara_Elegance_20261211_animate','Meshy_AI_Emerald_Grace_20261208_animate','Meshy_AI_Regal_Ankara_Grace_20261209_animate','Meshy_AI_Iron_Sentinel_20261212_animate','Meshy_AI_Minimalist_Portrait_20261214_animate','AK Character','Sulex Character (2)','police','politician','young Hustler','women Character (Mus)','Women Character (christ)','Driver','Mama Chidi','women hustler','Mask Man','Shadow','Streen Runner','Gost','white_mesh'])
          originals.add(path.join(source,'models','characters',name+'.glb'));
        // Output of the developer "export city to GLB" button; the game never loads it.
        originals.add(path.join(source,'models','wuse_2_city.glb'));
        // The first set of car models is withheld from play; only the dev page ?vehiclePreview loads it (Phase 01, 18 Dec 2026).
        if (!VEHICLE_MODELS_ACTIVE)
          for (const [file] of JSON.stringify(vehicleManifest).matchAll(/(?<="file":")\/models\/[^"]+(?=")/g))
            originals.add(path.join(source, file));
        // Models with no verified licence (New Dawn Community's rooms, H03): in no build but the private test app.
        if (mode !== TEST_APP_MODE) originals.add(path.join(source,'models','dev-only'));
        fs.cpSync(source, dir, {
          recursive: true,
          force: false,
          filter: file => !originals.has(file),
        });
      },
    },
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
    copyPublicDir: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          const modulePath = id.replace(/\\/g, '/');
          // The title needs React, so keep it out of the renderer's chunk.
          if (/\/node_modules\/(react|react-dom|scheduler)\//.test(modulePath)) return 'react-vendor';
          if (/\/node_modules\/(three|@react-three\/(fiber|drei))\//.test(modulePath)) return 'three-vendor';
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
}));
