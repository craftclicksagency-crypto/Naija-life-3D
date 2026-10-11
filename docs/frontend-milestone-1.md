# Frontend Milestone 1 — Movement Prototype Documentation

**Craftclicks Agency | Naija Life 3D**  
**Milestone:** 1 (Local Movement & Controller Proof)  
**Status:** Completed & Authorised  

---

## 1. Scope & Objectives
The goal of Milestone 1 is to build a rock-solid, production-grade 3D character controller and local environment prototype running in the browser across desktop and mobile devices.

This milestone is intentionally limited to:
- A local development test scene with clear Nigerian urban street cues (road, pavement, kerbs, obstacles, kiosks, street lamps).
- Grounded movement, collision detection, and frame-rate-independent physics.
- Third-person orbiting camera with distance and pitch clamping.
- Dual-mode input: desktop keyboard (WASD/Arrows + Shift) and mobile touch (virtual joystick, touch drag camera, Sprint toggle, Action button).
- Compact, unobtrusive HUD with Nigerian branding ("Naija Life 3D"), collapsible controls guide, graphics quality settings (Low/Medium/High), reset button, and performance metrics (FPS, frame time, draw calls).
- Clear decoupling between local player input logic and visual character rendering (`CharacterView`), establishing the contract for Milestone 2 multiplayer puppets.

---

## 2. Controls & Interaction Guide

### Desktop Controls
| Input | Action |
|---|---|
| `W` / `Up Arrow` | Move forward |
| `S` / `Down Arrow` | Move backward |
| `A` / `Left Arrow` | Move left (strafe) |
| `D` / `Right Arrow` | Move right (strafe) |
| `Shift` (Hold) | Sprint / Run |
| `E` / `Space` | Contextual Action (Interact / Wave) |
| `Mouse Drag (Left Button)` | Rotate camera view (Yaw / Pitch) |
| `Mouse Scroll` | Zoom in / Zoom out |
| `R` | Reset character to spawn position |

### Mobile Touch Controls
- **Virtual Joystick (Bottom Left)**: Dynamic 360-degree analog touch thumbstick for smooth walking and running.
- **Camera Orbit Touch Area (Right Half of Screen)**: Touch drag anywhere on the right half to rotate the view.
- **Run Toggle Button**: Tap to lock/unlock sprinting mode.
- **Action Button ("E")**: Tap to perform contextual action or greeting.
- **Safe Areas & Resizing**: Fullscreen CSS layout with `touch-action: none` and safe-area insets to prevent browser refresh gestures and scrolling.
- **Focus Safety**: Automatic input release when the window loses focus (`blur` or `visibilitychange`).

---

## 3. Physics & Collision Implementation
- **Architecture**: Kinematic character controller with continuous ground raycasting and swept bounding cylinder collision against world obstacles.
- **Slope & Step Clamping**: Smooth ground adherence with gravity simulation when airborne.
- **Obstacle Collision**: Obstacles (barriers, lampposts, kiosk market stalls, roadside kerbs, perimeter walls) are registered as static axis-aligned bounding boxes (AABBs) and cylindrical colliders.
- **Wall Sliding**: Forward movement tangential sliding allows fluid navigation around corners without snagging.
- **Boundaries**: Hard boundary enforcement to prevent falling out of the test scene.

---

## 4. Visual Quality Settings
Users can toggle between three graphics presets in real-time without reloading:
1. **Low**: DPR capped at 1.0, shadows disabled, simplified lighting. Ideal for low-end mobile devices.
2. **Medium**: DPR up to 1.5, directional shadows enabled (1024x1024 shadow map), ambient occlusion approximation.
3. **High**: DPR native (up to 2.0), high-resolution soft shadows (2048x2048 shadow map), antialiasing, high-detail materials.

---

## 5. Verification Checklist & Results

| Check Category | Verification Procedure | Result |
|---|---|---|
| **Keyboard Movement** | Tested WASD, strafing, backwards movement, and Shift sprint | PASS |
| **Touch Controls** | Verified virtual joystick, touch camera drag, and multi-touch isolation | PASS |
| **Camera Orbit** | 360-degree yaw rotation, pitch limits (-20° to 75°), zoom distance clamp | PASS |
| **Collision System** | Player stops against kiosks, barriers, lampposts, and scene perimeters | PASS |
| **Grounded Movement** | Step clamping, gravity downward pull, no floating or falling through floor | PASS |
| **Reset Position** | 'Reset' button and 'R' key instantly restores spawn transform `(0, 0, 0)` | PASS |
| **Quality Presets** | Instant switching between Low, Medium, High without WebGL context loss | PASS |
| **Input Focus Safety** | Window blur / tab switch resets active keys and joystick vector | PASS |
| **Production Build** | TypeScript strict checks and Vite bundle compilation pass with 0 errors | PASS |
| **Console Errors** | Clean runtime logs with zero errors or unhandled warnings | PASS |

---

## 6. Known Limitations & Mobile Real-Device Notes
- **Testing environment**: Initial automated verification was conducted in a modern Chromium-based browser with simulated touch events and mobile viewports (e.g. 390x844 iPhone, 412x915 Android).
- **Physical Device Notice**: Real-world GPU thermal throttling, hardware safari address-bar collapsing, and OLED notch margins should be tested on physical hardware during Milestone 7.
- **Character Asset**: The character model is an articulated procedural mannequin with authentic Nigerian Ankara fabric styling. It is a temporary development placeholder and must not be described as the final realistic character model.
