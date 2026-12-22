# Naija Life 3D — Unified Integration Contracts

These contracts are the boundary between Crusher's authoritative systems and Sulex's presentation/assets. Client state may predict or display state, but it cannot authorize financially or security-sensitive outcomes.

## Account and session

- `accountId` is the server-generated stable identifier.
- The existing authoritative server is the only account database and session issuer.
- Clients use the existing revocable bearer session contract; the incoming SQLite token is not a production contract.
- Username, full name, age, location, and state may be UI profile fields, but account identity and authorization come from the server account record.

## Character

- Every character has a stable `characterId`, `accountId`, appearance asset id, and capability manifest.
- Capability manifests declare supported locomotion, vehicle, interaction, and animation actions.
- Every character has an age category. Child assets must declare `ageCategory: child` and `adultOnlyEligible: false`.
- Romance, sexual, adult commerce, and adult mission systems must reject child characters on the server and client.

## Clothing and ownership

- Clothing identifiers are catalog identifiers, not arbitrary asset paths.
- The server owns purchase, ownership, equip, and refund decisions.
- The client may render a catalog preview and optimistically request an action, but must refresh from the authoritative response.

## Vehicles and occupancy

- A vehicle has a stable id, visual asset id, class, physical specification, capability flags, and ownership state.
- Visual assets do not grant ownership, driving permission, speed, police/motorcade role, or passenger access.
- Enter/exit and occupancy are server-authorized. Local occupancy is an interpolation/cache layer.
- Public buses, police vehicles, and motorcade vehicles require explicit role/capability contracts.

## Buildings and world coordinates

- Building entrances and interaction anchors use the shared district id and one world-coordinate frame.
- Anchors must be derived from existing geometry/registries, not independently retyped by UI code.
- District transitions require the existing server-issued authorization and client reconciliation.

## Movement synchronization

- Client sends timestamped position, district, and vehicle context at a bounded cadence.
- Server validates speed, elapsed distance, boundary, occupancy, and transition authorization.
- Server returns accepted position/rejection reason; client reconciles without authorizing an interaction after a rejected update.

## Save data

- Local storage is a cache for resume UX only.
- Server save APIs validate schema, version, account ownership, and optimistic revision.
- Wallet, rewards, inventory, clothing ownership, vehicle/property ownership, mission progress, and secure position are server-owned projections.
- Client-submitted economy fields from the incoming save service are never trusted.

## Economy and missions

- Wallet mutations are server transactions with idempotency keys and ledger/audit records.
- Mission objectives are ordered server records; reaching a waypoint alone cannot create a reward unless it is the authorized final objective.
- Career salary, reward values, eligibility, cooldowns, and failure/recovery are server-owned.

## NPC activities

- NPC activity definitions identify age category, allowed locations, schedule, and interaction capabilities.
- Child NPCs may participate in age-appropriate ambient activities only and are excluded from adult-only gameplay systems.
