# NAIJA Life — Frontend Prototype (Milestone 1)

Craftclicks Agency | Adults-Only Nigerian Multiplayer Society Simulator

This repository contains the browser-based 3D frontend client and shared contracts for **NAIJA Life**. Milestone 1 implements a runnable, local 3D movement test prototype in a development test scene.

---

## Workspace Structure
```
naija-life-3d/
├── apps/
│   └── client/             # Vite + React 19 + TypeScript + Three.js / R3F frontend
│       ├── src/
│       │   ├── character/  # Visual character avatar & decoupled presentation
│       │   ├── engine/     # Physics, input handling, and third-person camera
│       │   ├── ui/         # HUD, controls help, quality settings, mobile buttons
│       │   ├── world/      # Development test scene with obstacles and lighting
│       │   ├── App.tsx
│       │   └── main.tsx
│       ├── package.json
│       └── vite.config.ts
├── packages/
│   └── shared/             # Shared TypeScript contracts for multiplayer & inputs
│       └── src/
│           ├── movement.ts
│           ├── character.ts
│           ├── network-messages.ts
│           └── index.ts
├── docs/
│   ├── frontend-milestone-1.md # Milestone 1 features, controls, and verification
│   ├── backend-handoff.md      # Proposed network and movement contracts for Developer 2
│   └── asset-register.md       # Asset licensing and status registry
└── package.json            # Root workspace config
```

---

## Getting Started

### Prerequisites
- Node.js 24 LTS for the game and its SQLite account service (tested on v24.18)
- npm >= 9 (Tested on v11.16)
- Git LFS for large 3D assets. Run `git lfs install` before cloning, or `git lfs pull` in an existing clone to fetch the assets.

### Installation
Run the following from the root directory:
```bash
npm install
```

### Local Development
To launch the client in development mode with hot-reloading:
```bash
npm run dev
```
Or directly in the client workspace:
```bash
cd apps/client
npm run dev
```
Open your browser at `http://localhost:5173`.

### Accounts and mobile builds

The public build opens directly in guest mode. Progress and profile details are saved in the browser on that device. To enable sign-in again, set `VITE_ENABLE_ACCOUNTS=true` when starting Vite or building the game.

The development server includes the account API. It stores users and game saves in `.local/accounts.sqlite` by default. Sign-up reserves usernames case-insensitively on that server, and each account has its own save. Players with a save from before accounts can import it from **Profile**.

After `npm run build`, run `npm start` to serve the game and API together. Use `HOST` and `PORT` to configure the listener and `NAIJA_ACCOUNT_DB` for the database path on a persistent volume. Serve the public game over HTTPS. For iPhone and Android builds, set `VITE_ACCOUNT_API_URL` to the same HTTPS game server before building the web bundle and copying it with Capacitor. Add the native WebView origins used by the builds to `NAIJA_ACCOUNT_ORIGINS` on the server, for example `capacitor://localhost,https://localhost`. Keep one account database behind the shared service so the same username cannot be registered twice.

Take selfie uses the live camera and analyses the photo locally. Camera access works from HTTPS or a localhost development URL. Native builds also need the camera permissions declared in the iOS and Android projects.

### Production Build
To check TypeScript types and compile the client bundle:
```bash
npm run build
```

---

## Controls Overview

### Desktop
- **WASD / Arrows**: Move
- **Shift**: Sprint / Run
- **E / Space**: Contextual action
- **Mouse Drag (Left Button)**: Orbit camera view
- **Mouse Scroll**: Zoom camera
- **R**: Reset character position to spawn point

### Mobile
- **Left Joystick**: Drag thumbstick to move (360 degrees)
- **Right Area**: Touch and drag to look around
- **Sprint Toggle**: Tap to switch between walking and running
- **Action Button ("E")**: Tap to perform contextual action
- **Reset Button (HUD)**: Tap to reset character position

---

## Documentation Links
- [Frontend Milestone 1 Verification](docs/frontend-milestone-1.md)
- [Backend Handoff & Contracts](docs/backend-handoff.md)
- [Asset Register](docs/asset-register.md)
