# Baseline: game test failures before the Abuja open-world work

Run: `npx playwright test --project="chromium-*"` on 2026-10-23, game code identical to commit 9309eba (only the unused location registry export added). Result: 23 passed, 18 failed, 3 skipped.

02-movement, 03-vehicle and 04-shop were re-run on a clean worktree of 9309eba and fail there with the same errors.

| Failing test (Chromium project) |
|---|
| [chromium-375x812] › 04-shop.spec.ts:8:5 › shop: quantity buttons, basket, checkout, rotate with panels open |
| [chromium-375x812] › 05-restaurant.spec.ts:11:5 › restaurant: takeaway, Bag, dine-in, leftovers |
| [chromium-375x812] › 07-phone-rotate.spec.ts:5:5 › phone panel survives rotation; HUD layout in both orientations |
| [chromium-390x844] › 01-entry-layout.spec.ts:9:5 › entry flow and screen layouts ────────────── |
| [chromium-390x844] › 04-shop.spec.ts:8:5 › shop: quantity buttons, basket, checkout, rotate with panels open |
| [chromium-390x844] › 05-restaurant.spec.ts:11:5 › restaurant: takeaway, Bag, dine-in, leftovers |
| [chromium-390x844] › 07-phone-rotate.spec.ts:5:5 › phone panel survives rotation; HUD layout in both orientations |
| [chromium-640x360] › 01-entry-layout.spec.ts:9:5 › entry flow and screen layouts ────────────── |
| [chromium-640x360] › 02-movement.spec.ts:10:7 › touch movement › joystick + camera drag at the same time, release stops, sprint is faster |
| [chromium-640x360] › 03-vehicle.spec.ts:57:7 › Mercedes p11 enter / exit › walk there by touch, burst taps enter and exit once, controls hide and return |
| [chromium-640x360] › 04-shop.spec.ts:8:5 › shop: quantity buttons, basket, checkout, rotate with panels open |
| [chromium-640x360] › 05-restaurant.spec.ts:11:5 › restaurant: takeaway, Bag, dine-in, leftovers |
| [chromium-640x360] › 07-phone-rotate.spec.ts:5:5 › phone panel survives rotation; HUD layout in both orientations |
| [chromium-812x375] › 01-entry-layout.spec.ts:9:5 › entry flow and screen layouts ────────────── |
| [chromium-812x375] › 02-movement.spec.ts:10:7 › touch movement › joystick + camera drag at the same time, release stops, sprint is faster |
| [chromium-812x375] › 03-vehicle.spec.ts:57:7 › Mercedes p11 enter / exit › walk there by touch, burst taps enter and exit once, controls hide and return |
| [chromium-812x375] › 05-restaurant.spec.ts:11:5 › restaurant: takeaway, Bag, dine-in, leftovers |
| [chromium-812x375] › 07-phone-rotate.spec.ts:5:5 › phone panel survives rotation; HUD layout in both orientations |
