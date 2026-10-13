# Character creation and clothing: design

This covers body types, face photo and likeness, starter outfits, the wardrobe and the
clothing shop. It also lists the asset and backend requirements. Status is tracked in
`docs/roadmap.md`. Assets are tracked in `docs/asset-register.md`.

Code:

| Part | File |
|---|---|
| Body type registry | `apps/client/src/character/bodyTypes.ts` |
| Outfit catalogue | `apps/client/src/wardrobe/catalogue.ts` |
| Wardrobe rules (local demo) | `apps/client/src/gameplay/demoEconomy.ts` (`buyOutfit`, `selectOutfit`, `clearOutfitSelection`, `setupCharacter`) |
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

- Female is shown on the creation screen as unavailable. Tapping it is **refused with a
  message** ("Female can't be selected yet: no rigged female model has been supplied. Your
  selection is still Male."). The selection never switches silently, and the male model is
  never used to stand in for female.
- `setupCharacter` also rejects an unavailable body type with `body_unavailable`.
- The male character stays the playable fallback. If a profile somehow asks for a body type
  that isn't ready, the renderer loads the male model and logs a warning. This should never
  happen, because the creator refuses it.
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
  - item exists and is for sale,
  - **garment asset exists.**
- **Coming soon.** An outfit whose garment model is missing can't be bought in normal play. The
  Shop shows "Coming soon", the Buy button is disabled, and `buyOutfit` returns `coming_soon`
  without taking money. Today that is every outfit for sale.
- **Dev-only testing.** In a development build, the Wardrobe shows a "DEV: allow test purchases"
  switch (`economy.setCatalogueTesting`). It lets developers test the purchase flow on
  coming-soon outfits. In a production build the switch isn't rendered and the setter does nothing.
- **Payment** is one wallet transaction plus an `OutfitReceipt`. These appear in Wallet and Bag,
  like shop receipts.
- **The Buy button** asks for confirmation first, and is disabled while the request is in
  flight, so you can't pay twice.
- **Selecting** an owned item is free. Selecting an item you don't own returns `not_owned`.
  Clearing the selection leaves no outfit selected.
- **Optional pieces** (cap, hijab) are toggles on the selected outfit. They're free.
- **Changing clothes** never changes the face, body type, skin or likeness. Those live on the
  character profile, not on the outfit.
- **Selected is not the same as visibly worn.** The Wardrobe shows both:
  - *Selected* is the player's choice.
  - *Visibly worn* is what the 3D model actually shows (`visibleOutfit()`).

  An outfit is visibly worn only when its garment asset exists **and** the body model supports
  separate garments. Today neither is true, so it always reads "Visibly worn: the model's
  built-in red suit (garment model not supplied)". The UI never says a selected outfit is worn.

### Server-authoritative requirements (later backend)

| Method & path | Body | Success | Errors |
|---|---|---|---|
| `GET /v1/wardrobe` | — | `{ owned: OwnedOutfit[], selected: SelectedOutfit \| null }` | — |
| `GET /v1/wardrobe/catalogue` | — | `OutfitDefinition[]` with server prices | — |
| `POST /v1/wardrobe/purchase` | `{ outfitId }` + `Idempotency-Key` | `OutfitReceipt` | `unknown_item`, `not_for_sale`, `coming_soon`, `already_owned`, `incompatible_body`, `insufficient_funds` |
| `POST /v1/wardrobe/select` | `{ outfitId \| null, options }` | `SelectedOutfit` | `not_owned`, `incompatible_body`, `unknown_item` |

- **Ownership:** a unique `(characterId, outfitId)` constraint. The purchase inserts the
  ownership row and the ledger debit in one transaction, so a duplicate purchase fails on the
  constraint and is never charged twice.
- **Prices** come from the server catalogue. The client sends only `outfitId`.
- **Starter outfits** are granted by the server when the character is created.
- **Select** is checked against server ownership and body type. Other players only ever see
  the selection the server confirms, and only when its garment asset exists.
- **Coming soon.** The server refuses to sell an outfit whose garment asset isn't published.
  There is no dev bypass on the server.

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
| Preset appearance | Selectable |
| Face photo | Consent, capture or upload, preview, replace, remove and retry all work locally |
| Likeness generation | "Unavailable: no provider connected" |
| Female body | Refused with a message when tapped; the selection stays Male |
| Starter outfits | Selectable; "Visibly worn: the model's built-in red suit" |
| Shop items | "Coming soon" (Buy disabled, no money taken); DEV switch allows test purchases |
| Select, clear | Free; recorded as *selected*, never shown as *worn* |
