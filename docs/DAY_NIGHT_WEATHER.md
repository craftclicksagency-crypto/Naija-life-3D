# Day, night, clouds and weather

**Date:** 19 December 2026. **Asked for by:** the owner. **Status:** built and in both worlds; speed on a phone not measured yet.

## What the player gets

- **Clock.** One game day takes 48 minutes of play (one game minute is two seconds). A new game starts on Day 1 at 10:40, clear. The clock stops while the game is paused and is saved with the game.
- **Sun and moon.** They follow Abuja's December path: sunrise about 06:40, sunset about 18:15. Both worlds share one sun, so it does not jump when the player travels.
- **Night.** Stars, a moon, street lamps, lit windows, headlights and tail lights.
- **Clouds.** They drift, and cover more or less of the sky with the weather.
- **Weather.** Clear, cloudy, rain, thunderstorm and harmattan dust. It changes by itself every 1 to 8 game hours. Rain only follows cloud, wets the roads, and has its own sound; storms bring lightning and thunder.
- **Screens.** The clock and weather show in the status pill. The in-game phone now shows the game's time and day, not the real ones.

## How it works

| Part | File (under `apps/client/src`) |
|---|---|
| Clock, sun, weather and colours as plain numbers, tested alone | `engine/sky/skyCore.ts` |
| The running clock, its save and the screens' hook | `engine/sky/sky.ts` |
| Sky, sun, moon, stars, clouds; the light that comes from the sky | `engine/sky/skyDome.ts` |
| Rain, sound, light pools and lamp glow | `engine/sky/rainfall.ts`, `weatherSound.ts`, `nightGlow.ts` |
| What worlds hand over: lamps, glowing, unlit and wet materials | `engine/sky/nightLights.ts` |
| Puts all of it into a world | `world/sky/WorldSky.tsx` |

**Rule to keep: the number of lights never changes.** Adding one light makes three.js rebuild every lit shader, which freezes a Galaxy S7. Day, night and weather only change values. Night lighting is painted: two draw calls for all lamps and cars together, none by day. Street lamps therefore light the ground but not the people or walls beside them.

## For Crusher

- `sky.state()` gives the minute, day and weather. `useSky()` gives the same to a screen.
- The save has a new optional field, `sky`. Saves without it load as before and start on the first morning.
- The clock runs on each player's device. Multiplayer would need the server to own it.
- Nothing in the game reacts to time or weather yet: shops do not close, traffic and people do not change, and wet roads do not affect grip.

## Looking at it

In development and device-test builds, Settings has "Time and weather (test build)", and the console has `__naijaSky.set(21, 'storm')`. Release builds have neither.

## Not covered

- New Dawn Community has no street lamps, so it is dark at night.
- Uploaded buildings have their windows baked into their pictures, so those windows stay dark.
- Rain stops under a roof only when the camera is under it.
