# Character creation and clothing: design

This covers body types, face photo and likeness, starter outfits, the wardrobe and the
clothing shop. It also lists the asset and backend requirements. Status is tracked in
`docs/roadmap.md`. Assets are tracked in `docs/asset-register.md`.

Code:

| Part | File |
|---|---|
| Body type registry | `apps/client/src/character/bodyTypes.ts` |
| Outfit catalogue | `apps/client/src/wardrobe/catalogue.ts` |
| Wardrobe rules (local demo) | `apps/client/src/gameplay/demoEconomy.ts` (`buyOutfit`, `equipOutfit`, `unequipOutfit`) |
| Likeness provider adapter | `apps/client/src/likeness/provider.ts` |
| Face photo capture UI | `apps/client/src/likeness/FacePhotoStep.tsx` |
| Creation flow | `apps/client/src/screens/CharacterCreationScreen.tsx` |
| Wardrobe app (phone) | `apps/client/src/ui/phone/WardrobeApp.tsx` |
| Shared types | `packages/shared/src/wardrobe.ts` |

## 1. Body types

| Body type | Status | Model |
|---|---|---|
| Male | **Available** | `naija_citizen_9ja.glb` (Mixamo `mixamorig6`, 65 joints) |
| Female | **Unavailable** | No rigged female model has been supplied. |

Rules:

- Female is shown on the creation screen as unavailable and can't be selected. The male model
  is never used to stand in for female.
- The male character stays the playable fallback. If a profile asks for a body type that
  isn't ready, the game loads the male model and labels it.
- When a female model arrives, set its status to `ready` in `bodyTypes.ts` and
  `characterAssets.ts`. No UI change is needed.

## 2. Face photo and likeness

The flow is optional. Players can always pick **Preset appearance** instead.

1. **Consent.** The player must agree before any camera or file picker opens. The consent text says:
   - The photo is used only to try to build an in-game likeness.
   - In this demo the photo stays on the device and is never uploaded.
   - This is **not** identity or age verification. The 18+ confirmation is separate.
   - The photo can be removed at any time.
2. **Capture or upload.**
   - *Take photo* uses `<input type="file" accept="image/*" capture="user">`, which opens the front camera on phones.
   - *Upload photo* opens the normal file picker.
   - No paid SDK is involved, and no live camera stream is needed.
3. **Checks.**
   - Allowed formats are JPEG, PNG or WebP, up to 10 MB.
   - The image must decode and be at least 256 px on its short side.
   - If a check fails, the player sees a clear message and a **Retry** button.
4. **Preview.** The photo is shown, with **Replace** and **Remove**.
5. **Generate likeness.** This goes through `LikenessProvider`. The default provider is
   `unavailableProvider`, which reports *"Likeness generation is unavailable: no provider is
   connected."* The Generate button is disabled, and the screen offers the preset instead.
   Nothing is faked.

### Provider adapter contract

A provider implements three things:

- `status()` returns `available` or `unavailable` with a reason.
- `generate(photo, bodyTypeId, signal)` returns a `LikenessResult` or a typed error.
  The errors are `unavailable`, `rejected_photo`, `failed`, `cancelled` and `timeout`.
- `deleteAvatar(avatarId)`.

A real provider must run behind the backend and never be called from the browser with
secrets. It must be free or self-hosted to meet the "no paid services" rule.

### Deletion and privacy requirements

These are mandatory for any real provider and backend.

- **Demo (now):** the photo exists only as an in-memory `File` and object URL. *Remove* revokes
  the URL and drops the file. Leaving the creator or reloading also discards it.
- **Source photos:** delete them from all storage, including provider-side copies, as soon as
  generation finishes or fails, and in any case within 24 hours. Never keep them for training.
- **Generated avatars:** the player can delete them at any time from settings. Deletion removes
  the mesh and texture files and the database rows. The character then falls back to the preset.
- **Account deletion** deletes all photos and generated avatars.
- **Logs** never contain image data or face embeddings. Audit records store only ids, timestamps and outcomes.
- **Providers** must contractually agree not to retain or train on uploads. If no provider can
  meet this, likeness stays unavailable.
- **Not verification.** Face data is never used for identity, age or biometric matching.

## 3. Starter outfits

Every body type gets exactly three free starter outfits. They are granted when the character
is created and can't be sold or lost.

| Body type | Id | Outfit | Optional piece |
|---|---|---|---|
| Male | `m_starter_casual` | Casual shirt, trousers and trainers | — |
| Male | `m_starter_ankara` | Ankara shirt and trousers | — |
| Male | `m_starter_kaftan` | Kaftan | Cap |
| Female | `f_starter_casual` | Casual blouse, trousers and trainers | — |
| Female | `f_starter_ankara` | Ankara dress or coordinated set | — |
| Female | `f_starter_long` | Modest long outfit | Hijab |

No garment assets exist yet, so every outfit has `asset.status = 'missing'`. 3D previews are
enabled only for outfits with status `ready`. Until then the UI says "3D preview unavailable:
garment model not supplied" and shows a flat swatch.

Clothes are never restricted by tribe, religion or cultural heritage. The heritage field on the
profile has no effect on what you can own or wear. The only restriction is technical: a garment
must be built for your body type.

## 4. Wardrobe and clothing shop

The Wardrobe phone app has three tabs:

- **Starter:** free outfits for your body type.
- **Owned:** starter outfits plus anything you bought.
- **Shop:** items for sale, paid in fictional game money.

Rules, enforced in the demo store:

- **Buying** gives ownership once. Buying an owned item returns `already_owned` and charges nothing.
- **Checks before charging:**
  - price from the catalogue,
  - balance,
  - body-type compatibility,
  - item exists and is for sale.
- **Payment** is one wallet transaction plus an `OutfitReceipt`. These appear in Wallet and Bag,
  like shop receipts.
- **The Buy button** asks for confirmation first, and is disabled while the request is in
  flight, so you can't pay twice.
- **Equipping** an owned item is free. Equipping an item you don't own returns `not_owned`.
  Unequipping returns to the model's default clothing.
- **Optional pieces** (cap, hijab) are toggles on the equipped outfit. They're free.
- **Changing clothes** never changes the face, body type, skin or likeness. Those live on the
  character profile, not on the outfit.
- **What equipping does now:** it records your choice. The 3D character doesn't change until a
  garment model for that outfit exists. The UI says so.

### Server-authoritative requirements (later backend)

| Method & path | Body | Success | Errors |
|---|---|---|---|
| `GET /v1/wardrobe` | — | `{ owned: OwnedOutfit[], equipped: EquippedOutfit \| null }` | — |
| `GET /v1/wardrobe/catalogue` | — | `OutfitDefinition[]` with server prices | — |
| `POST /v1/wardrobe/purchase` | `{ outfitId }` + `Idempotency-Key` | `OutfitReceipt` | `unknown_item`, `not_for_sale`, `already_owned`, `incompatible_body`, `insufficient_funds` |
| `POST /v1/wardrobe/equip` | `{ outfitId \| null, options }` | `EquippedOutfit` | `not_owned`, `incompatible_body`, `unknown_item` |

- **Ownership:** a unique `(characterId, outfitId)` constraint. The purchase inserts the
  ownership row and the ledger debit in one transaction, so a duplicate purchase fails on the
  constraint and is never charged twice.
- **Prices** come from the server catalogue. The client sends only `outfitId`.
- **Starter outfits** are granted by the server when the character is created.
- **Equip** is checked against server ownership and body type. Other players only ever see
  the equipped outfit the server confirms.

## 5. Body and garment compatibility

The current model can't swap clothes. `naija_citizen_9ja.glb` is a **single baked skinned
mesh**: body, head and an armoured suit all in one. There is no separate body to dress. The
project does not promise clothing swaps on this mesh. Outfit choices are recorded, and the
current look stays as it is.

### Requirements for a base body

- One skeleton per body type, rigged in a T-pose or A-pose and exported as glTF 2.0 binary.
  Male uses Mixamo `mixamorig6` (65 joints). A new body type should use the same Mixamo naming
  so the existing animation clips retarget.
- The body is split into separate skinned meshes: `Head`, `Body`, `Hands`, `Feet`. The head
  stays unchanged when clothes change, which preserves face and likeness.
- Each body mesh has region groups or vertex masks (`torso`, `upper_arms`, `forearms`,
  `thighs`, `shins`, `feet`) so garments can hide covered skin and avoid poke-through.
- Scale is 1 unit = 1 m, the character faces +Z, and the feet sit at y = 0.
- **Mobile budget:** at most 25k triangles for the base body. Textures 1024² WebP, up to
  2048² for the head.

### Requirements for a garment asset

- Skinned to the **same skeleton** as its body type: same bone names and the same bind pose.
  It is checked on load and rejected if it doesn't match.
- Declares `bodyTypeId`, `slot` (`full`, `top`, `bottom`, `footwear`, `headwear`) and the body
  regions it hides.
- One material where possible, at most 2. At most 8k triangles per garment, textures at most 1024².
- Free licence (CC0, CC-BY with credit, or made for the project), recorded in the asset register.
- Optional pieces (cap, hijab) are separate headwear meshes, so they can be toggled.

## 6. What is honest to show today

| Feature | State shown in the UI |
|---|---|
| Male body | Selectable and playable |
| Female body | "Unavailable: rigged model not supplied" |
| Preset appearance | Selectable |
| Face photo | Consent, capture or upload, preview, replace, remove and retry all work locally |
| Likeness generation | "Unavailable: no provider connected" |
| Starter outfits | Selectable as a choice; "3D preview unavailable: garment model not supplied" |
| Buy, equip, unequip | Work against the local demo wallet; the look stays the same until garments exist |
