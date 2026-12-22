# Missing animations and audio

18 Dec 2026. What the game lacks, in the order the phases need it. "First" means needed for the first Hustler chapter.

## Animation

### What exists

- Every character except `red_rider` has a walk (1.0 s) and a run (0.6 s). `red_rider` has one real walk, which also plays faster as its
  run; its only other clip is a duplicate. Seven clips without movement were deleted on 18 Dec.
- Eight female models have a second walk, `Walking_Woman`. `amara`, `zara` and `ankara_elegance` have `open_door` (5.2 s).
- In the files but never played: `Sit_and_Drink` (11.2 s, `taxi_driver`) and `Sit_Cross_Legged` (9.5 s, `zara`).
- One-off clips: a spin jump (`kareem`), two stage walks (`musician_star`), and `Idle_6`, which was rejected by eye.
- The game has states for idle, wave, dance, give cash, sit down, seated idle, stand up and action. Almost every character shows
  the same standing pose for all of them. 39 settings name clips that do not exist.

### What to supply

In place, 30 frames a second, on the 52-joint Mixamo-style skeleton (for example the one in `young_hustler`), no root movement.
Loops must start and end on the same pose. Send GLB or FBX with the clip named as below, plus its source and licence.

| Clip name | Length | Loop | Priority | Used for |
|---|---|---|---|---|
| `Idle` | 3–6 s | Yes | First | Every character standing |
| `Sit_Down` | 1–1.5 s | No | First | Sofa, restaurant, bench |
| `Seated_Idle` | 3–6 s | Yes | First | The same, and passengers |
| `Stand_Up` | 1–1.5 s | No | First | The same |
| `Talk_A`, `Talk_B` | 3–5 s | Yes | First | Mama Chidi, conversations |
| `Wave` | 1.5–2 s | No | First | Greeting |
| `Carry_Box_Idle`, `Carry_Box_Walk` | 2–4 s / 1 s | Yes | First | Mama Chidi's delivery |
| `Pick_Up`, `Put_Down` | 1–1.5 s | No | First | Delivery, shopping |
| `Hand_Over` | 1.5–2 s | No | First | Replaces `GiveCash`: money, parcels |
| `Lie_Down`, `Sleep`, `Get_Up` | 1.5–2 s / 4–6 s / 1.5–2 s | Sleep only | First | Waking up at home |
| `Phone_Use` | 3–5 s | Yes | First | Opening the phone |
| `Eat_Seated`, `Drink_Standing` | 2–4 s | No | Phase 03 | Restaurant, bought food |
| `Drive_Idle`, `Passenger_Idle` | 3–6 s | Yes | Phase 04 | Drivers and passengers; hands at the wheel |
| `Ride_Motorbike` | 3–6 s | Yes | Phase 04 | The three motorcycles |
| `Enter_Car`, `Exit_Car` | 1.5–2.5 s | No | Phase 04 | Boarding. Cars have no opening doors, so no door pull |
| `Cook`, `Wash`, `Shower` | 3–5 s | Yes | Phase 03 | Home needs |
| `Jump`, `Fall`, `Land` | 0.3–1 s | Fall only | Later | Movement |
| `Dance_A`, `Dance_B` | 6–12 s | Yes | Later | VIP Lounge, events |
| `Hands_Up`, `Threaten`, `Flinch` | 1–4 s | Mixed | Later | Street threat and ambush scenes |

That is 34 clips. Children and the 10 other skeletons get retargeted copies; they need no separate files unless a check fails.

**Mixamo** is an acceptable source: Adobe's FAQ allows its characters and animations in commercial games
(https://helpx.adobe.com/creative-cloud/faq/mixamo-faq.html, confirmed by the owner on 18 Dec 2026). Ship the clips inside the
game's own files. Do not publish or hand out the raw downloads.

## Audio

### What exists

There is no audio file in the game. Car horns, the five NaijaBeats music loops, the gunshot and the cash chime are generated in code.
Horns are placed in the world and fade with distance; the gunshot is not. Volume control and positional sound already work.

### What to supply

Effects: mono WAV, 48 kHz, 16 or 24 bit. Ambience and music: stereo. Loops must be seamless. The build will need compressed copies
that play on both Android and iPhone; that choice is open until device tests. Send the source, author and licence with every file.

| Sound | Variations | Type | Priority |
|---|---|---|---|
| Footsteps: asphalt, concrete, earth, tile | 4 each, walk and run | Effect | First |
| Estate by day (birds, distant voices, far traffic) | 1 loop, 60 s or more | Ambience | First |
| Wuse II by day (traffic, horns far away, voices) | 1 loop, 60 s or more | Ambience | First |
| Night (insects, distant music) | 1 loop, 60 s or more | Ambience | First |
| Home, shop and restaurant interiors (fan, fridge, cutlery) | 1 loop each | Ambience | First |
| Generator | Start, loop, stop | Positional | First |
| Interface: tap, confirm, cancel, error, open, close | 1 each | Interface | First |
| Phone: ring, message, notification | 1 each | Interface | First |
| Money received, payment made | 1 each | Interface | First |
| Door open and close, light switch, tap water | 1–2 each | Positional | First |
| Pick up, put down, till, plastic bag | 2 each | Positional | First |
| Car engine: idle, low, high | 1 loop each for saloon, SUV, bus, motorcycle | Positional | Phase 04 |
| Tyres: roll, brake, skid; car door; collision | 2 each | Positional | Phase 04 |
| Police siren | 1 loop | Positional | Phase 04 |
| Rain, thunder, wind | 1 loop each, 3 thunder | Ambience | With weather |
| Bus stop and market voices in Nigerian English, Pidgin, Hausa, Igbo, Yoruba | Short loops, no readable private speech | Positional | Phase 05 |
| Short greetings and reactions for NPCs | 3–5 each, male, female, child | Positional | Phase 05 |
| Story cues: task done, task failed, chapter title | 1 each | Interface | Phase 03 |
| Music for the menu and the NaijaBeats app | Owner's original tracks or a written licence | Music | Phase 07 |

### Licence rules

- Only original recordings, or sounds with a licence that allows commercial games and distribution inside an app.
- Voice recordings need the speaker's written agreement. A child's voice needs a parent's as well.
- No commercial songs, radio, films, real sirens taken from videos, or places of worship recorded without permission.
- No non-commercial licences. Credit lines, where required, go in the Help panel.
- Each file gets a row in `docs/asset-register.md` before it enters the game.

### Work on our side once files arrive

A sound bank that loads on demand, limits on simultaneous sounds, footsteps tied to the surface and the stride, separate volume for
ambience, effects, interface and music, and the gunshot made positional. None of this exists yet.
