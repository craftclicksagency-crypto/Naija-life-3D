# Backend Handoff — NAIJA Life (Milestone 1 to Milestone 2)

**Author:** Developer 1 (Frontend Lead)  
**Target Audience:** Developer 2 (Backend Lead)  
**Status:** Ready for Review  
**Package Reference:** `packages/shared`

---

## 1. Overview
In Milestone 1, the frontend established local 3D movement, grounded collision handling, mobile touch controls, and third-person camera mechanics. To prepare for **Milestone 2 (Multiplayer proof with two connected players in Wuse 2)**, the frontend has strictly separated local player input logic from character visual presentation (`CharacterView`).

`CharacterView` requires only:
1. `position: { x, y, z }`
2. `rotationY: number` (yaw in radians)
3. `velocity: { x, y, z }`
4. `animation: 'idle' | 'walk' | 'run' | 'action'`

This allows the same component to render remote players smoothly once server synchronisation messages arrive.

---

## 2. Proposed Shared Contracts (`packages/shared`)

### 2.1 Movement Inputs (`packages/shared/src/movement.ts`)
The client samples inputs at fixed intervals (or per animation frame with delta accumulation) and emits:

```typescript
export interface MovementInput {
  moveX: number;           // -1.0 (left) to 1.0 (right)
  moveZ: number;           // -1.0 (backward) to 1.0 (forward)
  isRunning: boolean;      // Shift key or mobile Run toggle
  actionRequested?: boolean; // Contextual interaction button
  sequence: number;        // Monotonically increasing client tick sequence
  timestamp: number;       // Date.now() on client
}
```

### 2.2 Transform & Presentation State
```typescript
export interface PlayerTransform {
  position: { x: number; y: number; z: number };
  rotationY: number;       // Facing angle in radians
  velocity: { x: number; y: number; z: number };
  isGrounded: boolean;
  animation: 'idle' | 'walk' | 'run' | 'action';
}
```

### 2.3 Network Synchronization Messages (`packages/shared/src/network-messages.ts`)

#### Client to Server
1. `JOIN_ROOM`:
   ```typescript
   {
     roomId: "wuse2_dev_district",
     characterId: string
   }
   ```
2. `PLAYER_INPUT`:
   ```typescript
   {
     input: MovementInput,
     estimatedPosition: { x: number; y: number; z: number } // For server anti-cheat / desync checks
   }
   ```

#### Server to Client
1. `PLAYER_JOINED`:
   ```typescript
   {
     player: CharacterProfile,
     transform: PlayerTransform,
     isSelf: boolean
   }
   ```
2. `PLAYER_MOVED`:
   ```typescript
   {
     characterId: string,
     transform: PlayerTransform,
     lastProcessedSequence: number,
     serverTimestamp: number
   }
   ```
3. `PLAYER_LEFT`:
   ```typescript
   {
     characterId: string,
     reason?: string
   }
   ```
4. `WORLD_STATE_SYNC` (Tick broadcast at 20Hz or 30Hz):
   ```typescript
   {
     tick: number,
     players: Record<string, PlayerTransform>
   }
   ```

---

## 3. Server Authoritative Movement & Reconciliation Strategy
- **Client Prediction**: The client moves immediately using local kinematics so movement feels instant (zero input latency).
- **Server Validation**: The server validates that player velocity does not exceed max walk speed (4.2 m/s) or run speed (8.0 m/s), plus a sensible latency leeway buffer.
- **Interpolation for Remote Players**: Remote players are smoothed using spherical/linear interpolation (`lerp` and `slerp`) over 100ms jitter buffers.

---

## 4. Environment & Coordinate System Agreements
- **Coordinate System**: Three.js right-handed coordinate system (+X right, +Y up, +Z forward towards camera / -Z world north).
- **Scale**: 1 unit = 1 metre.
- **Spawn Point**: Default spawn coordinates are `(0, 0, 0)` facing `rotationY = 0`.
- **World Bounding Bounds**: Test scene boundaries are `[-35, 35]` along X and `[-35, 35]` along Z.

---

## 5. Next Steps for Developer 2
1. Review the types in `packages/shared/src/`.
2. Propose any modifications to the message schema before implementing the Colyseus room handlers.
3. Agree on tick rates (propose 20 Hz for mobile bandwidth conservation).

---

## 6. Starter home: ownership, lights and storage (added after Milestone 1)

In the client demo, the starter home lives in the local demo economy store
(`apps/client/src/gameplay/demoEconomy.ts`: `home`, `toggleLights`, `depositToStorage`,
`withdrawFromStorage`). The shared type is `HomeState` in `packages/shared/src/contracts.ts`.
Everything is on the device only and resets on reload. The UI labels it as local demo state.

### 6.1 Ownership
- Each new character is granted **one free starter home** (`acquiredBy: 'starter_grant'`) in the
  same transaction that creates the character. It has no price, no rent and no ledger entry.
- Keep one ownership row per `(homeId, ownerId)`. Every home action checks ownership on the
  server (`not_owner`). Guests and visitors wait for multiplayer and need their own permission
  model.
- The client never sends an owner id. The server takes it from the session.

### 6.2 Proposed endpoints
| Method & path | Body | Success | Errors |
|---|---|---|---|
| `GET /v1/homes/me` | — | `HomeState` | — |
| `POST /v1/homes/{homeId}/lights` | `{ on: boolean, clientPos? }` | `{ lightsOn }` | `not_owner`, `too_far` |
| `POST /v1/homes/{homeId}/storage/deposit` | `{ itemId, quantity, clientPos? }` + `Idempotency-Key` | `{ inventory, storage }` | `not_owner`, `unknown_item`, `invalid_quantity`, `not_enough_items`, `storage_full`, `too_far` |
| `POST /v1/homes/{homeId}/storage/withdraw` | `{ itemId, quantity, clientPos? }` + `Idempotency-Key` | `{ inventory, storage }` | `not_owner`, `unknown_item`, `invalid_quantity`, `not_enough_items`, `too_far` |

### 6.3 Server validation (same rules the demo enforces)
- **Quantity:** a whole number from 1 to 20 per transfer. Reject fractions, zero, negatives and
  larger amounts.
- **Items:** only known food and drink item ids. Job items, such as the delivery parcel, can't
  be stored.
- **Deposit:** the player must carry at least `quantity`, and storage must stay within capacity
  (60 items in the demo). **Withdraw:** storage must hold at least `quantity`.
- **Position:** within 1.5 m of the cupboard, using the server's position record. The light
  switch is within 1.4 m.
- **Atomic move:** the inventory decrement and the storage increment (or the reverse) are one
  database transaction. Lock both rows (`SELECT … FOR UPDATE`). Total quantity per item
  (inventory + storage) must be unchanged by any transfer; add an invariant check or a test for it.
- **Idempotency:** a repeated `Idempotency-Key` returns the first result and moves nothing.
  The demo client also ignores double taps on the same button.
- **Lights:** these are home state for multiplayer, so visitors see the same lighting. Send the
  desired state (`on`), not a toggle, so repeats are harmless.

### 6.4 Not implemented (animations)
The character has only a walk clip. Sitting on the sofa, lying on the bed and sleeping are
**pending** until sit, lie and sleep clips exist. The Home app lists them as not available
yet. No standing character is ever placed on furniture.

---

## 7. Vehicle occupancy (entry/exit; no driving yet)

Client: `apps/client/src/gameplay/vehicleOccupancy.ts` (local only). For multiplayer, the server
must own occupancy.

- **Instance ids.** Vehicles have stable instance ids (placement keys such as `p11`).
  Enterability is configured per instance. Seats, access points and exit spots are configured
  per type, in the model's local frame.
- **Proposed messages.**
  - Client → server:
    - `vehicle.enter { instanceId, seat? }`
    - `vehicle.exit { instanceId }`
  - Server → room:
    - `vehicle.occupied { instanceId, seat, playerId }`
    - `vehicle.vacated { instanceId, seat, playerId, position, yaw }`
  - Errors: `too_far`, `not_enterable`, `seat_taken`, `already_in_vehicle`, `no_safe_exit`, `busy`.
- **Server validation.**
  - The player is within reach of the access point, using the server's position.
  - The seat is free, and the player is in no other vehicle.
  - One request per player is in flight; repeats are idempotent.
- **Exit placement.**
  - The server runs the same ordered candidate search: bounds, ground level, overlap with
    static colliders *and other players*, and line of sight.
  - It sends the chosen position, which the client applies.
  - With no safe spot, the player stays seated and gets `no_safe_exit`.
- **Lifecycle.** Disconnect, Leave World or respawn vacate the seat, using the same exit search
  or the spawn point.
- **Presentation.** Seated players are hidden, with a nameplate shown on the car, until sitting
  clips exist. Remote clients must not render a standing character inside the cabin.
