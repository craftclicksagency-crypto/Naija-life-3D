# Naija Life 3D — Frontend Prototype (Milestone 1)

Craftclicks Agency | Adults-Only Nigerian Multiplayer Society Simulator

This repository contains the browser-based 3D frontend client and shared contracts for **Naija Life 3D**. Milestone 1 implements a runnable, local 3D movement test prototype in a development test scene.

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
- Node.js >= 18 (Tested on v24.18)
- npm >= 9 (Tested on v11.16)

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
