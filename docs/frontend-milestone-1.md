# Frontend Milestone 1 — Movement & Game Interface Documentation

**Craftclicks Agency | Naija Life 3D**  
**Architecture:** Browser-based Web Game (React, TypeScript, Vite, Three.js, React Three Fiber)  
**Milestone:** 1 (Local Movement, Core Game Screens, In-Game Smartphone, and UI Preview)  
**Status:** Completed & Authorised  

---

## 1. Scope & Architectural Clarification
Naija Life 3D is a **browser-based web game**, not a downloadable desktop application or cloud-streamed binary. The React interface built here is the actual game user interface running directly in the browser on desktop and mobile.

Milestone 1 covers:
1. **Local 3D Movement Scene**: Kinematic character controller, ground snapping, obstacle collision, and third-person camera in a development test strip.
2. **Opening Experience & Core Screens**:
   - **Welcome Screen**: 18+ adult access certification gate, Sign In, Registration, Account Recovery, and Instant Demo Access.
   - **Character Creation Screen**: Citizen name, gender identity, melanin tones, attire styles (Ankara tunic, urban streetwear, agbada), Fila headwear, cultural identity selection, and privacy controls with a live interactive 3D avatar preview.
   - **World Entry Screen**: District selection (Wuse 2, Abuja active; Lagos, Port Harcourt, and Kano listed as expansion roadmap), progress loading indicator, and district entry.
3. **In-Game HUD & Navigation**:
   - Header status bar with citizen profile and role title.
   - Fictional prototype cash balance display (starting wallet: ₦25,000).
   - Minimap radar compass showing the road strip and player heading needle.
   - Current goal/objective tracker.
   - Contextual interaction prompt (`[E] Interact`).
   - Nearby spatial chatbox.
   - **"Leave World" Action**: Formally replaces "Quit". Cleanly disconnects the player from the active simulation and returns to the Welcome Screen.
4. **In-Game Smartphone (AbujaOS 1.0)**:
   - High-fidelity smartphone shell with status bar (MTN 5G, 14:45, battery).
   - **Wallet App**: ₦25,000 balance, recipient lookup, P2P transfer form, confirmation modal, transaction history, and instant receipts.
   - **Jobs App**: Short starter gigs (*Wuse 2 Urgent Dispatch Delivery* - ₦3,500, *Boutique Attendant* - ₦2,800), terms, cancellation rules, and wage payout claiming into wallet balance.
   - **Events App**: Wuse 2 gatherings (*Rooftop Sundowner Mixer*, *Art & Fashion Showcase*), capacity counters, and free RSVP toggles.
   - **Messages App**: Simulated direct messages from Wuse 2 contacts.
   - **Home App**: Starter apartment access permissions, guest list management, and emergency safe guest eviction to the ground exit.
   - **Citizen ID App**: Official resident profile with adult-verified standing.
5. **Social & Administrative Modals**:
   - **Player Card Modal**: Citizen profile lookup, direct transfer prompt, friend request, apartment invitation, and block/report actions.
   - **Admin Moderation Modal**: Prototype incident queue, case review, warning/mute enforcement, and audit trail for Developer 2 review.
6. **Separate UI-Preview Mode**:
   - A persistent developer toolbar (`DevNavToolbar`) at the top of the viewport allowing testers to immediately preview and test any screen or smartphone app without needing to repeat the full flow every time.

---

## 2. Controls & Interaction Guide

### Desktop Controls
| Input | Action |
|---|---|
| `W` / `Up Arrow` | Move forward (camera-relative) |
| `S` / `Down Arrow` | Move backward |
| `A` / `Left Arrow` | Move left (strafe) |
| `D` / `Right Arrow` | Move right (strafe) |
| `Shift` (Hold) | Sprint / Run |
| `E` / `Space` | Contextual Action / Wave |
| `Mouse Drag (Left Button)` | Rotate camera view (Yaw / Pitch) |
| `Mouse Scroll` | Zoom in / Zoom out |
| `R` | Reset character to spawn position |
| `📱 HUD Button` | Toggle In-Game Smartphone |
| `💬 HUD Button` | Toggle Nearby Spatial Chat |
| `🚪 Leave World` | Exit simulation to Welcome Screen |

### Mobile Touch Controls
- **Virtual Joystick (Bottom Left)**: 360-degree analog thumbstick for walking and running.
- **Camera Touch Area (Right Half)**: Dragging anywhere on the right half rotates the view.
- **Run Toggle Button**: Tap to lock/unlock sprinting mode.
- **Action Button ("E")**: Tap to perform contextual action or greeting.
- **Touch Isolation**: Fullscreen CSS with `touch-action: none` and safe-area margins preventing browser scrolling, gestures, or address bar collapse.
- **Focus Safety**: Automatic input release when the window loses focus (`blur` or `visibilitychange`). Menus halt movement inputs while the 3D world continues rendering.

---

## 3. Visual & Aesthetic Standards
- **Aesthetic Direction**: GTA 6 is used solely as an artistic reference for realistic atmosphere, Nigerian urban textures, and vibrant lighting—without promising AAA computational parity on low-end mobile devices.
- **Color Palette & Typography**: Nigerian national emerald green (`#008751` / `#00d67d`), gold accents (`#f5a623`), deep obsidian canvas (`#080b0f`), with Google Fonts `Syne` and `Outfit`.
- **Placeholder Transparency**: Character models and scene buildings are explicitly tagged as prototype placeholders with Ankara fabric styling, ensuring zero misrepresentation before high-fidelity rigged models are imported.

---

## 4. Verification Checklist & Results

| Check Category | Verification Procedure | Result |
|---|---|---|
| **Production Build** | `npm run build` executed across all workspaces | **PASS** — Compiled with 0 errors |
| **Console Integrity** | Monitored browser console at runtime | **PASS** — Zero errors or unhandled exceptions |
| **Welcome Flow** | Tested 18+ adult certification gate and instant demo bypass | **PASS** — Clean authentication state flow |
| **Character Creator** | Tested live 3D preview, melanin pickers, and cultural identity | **PASS** — Real-time updates with OrbitControls |
| **World Entry Gate** | Checked Wuse 2 district loading bar and transition | **PASS** — Synchronised loading and entry |
| **In-Game HUD** | Verified Header, ₦25k balance, Minimap, and Goals | **PASS** — Responsive HUD with clear layout |
| **Leave World** | Clicked 🚪 Leave World, verified confirmation dialog | **PASS** — Returned cleanly to Welcome Screen |
| **Smartphone Apps** | Tested Wallet transfer, Job completion, and Event RSVP | **PASS** — Full interactive flows with state updates |
| **Player Card & Admin** | Tested report case review and citizen card actions | **PASS** — Verified modal overlays and audit logs |
| **Movement Scene** | Tested WASD, collision against barriers/kiosks, and camera | **PASS** — Smooth grounded kinematic motion |
| **UI Preview Toolbar** | Tested direct switching between 3D World and all screens | **PASS** — Instant test preview mode operational |
