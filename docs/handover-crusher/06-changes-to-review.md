# 6. Changes to review

**Status:** done and working. The owner asked Sulex's side to make these changes in code that is yours. Please read them, and keep, change or
replace them.

| Area | What changed | Full handoff |
|---|---|---|
| Account server, bus, motorcade, traffic, car physics, people walking | Written on the frontend side in commit 3768a7c. Yours to adopt or replace | §2 |
| Prices and speeds | 36 garments, 15 vehicles, walking speeds, touch steering. They need your approval | §3 |
| Estate buildings, shops and clinics | Rooms you can enter, and counters that sell | §6 |
| Crime and rewards | No robbery pays any more; some missions and payments changed | §6 |
| Cash tips | Replaced throwing naira notes, which is an offence | §6 |
| Estate roads | A roundabout and new roads, with their ground, walls and routes | §7 |
| Estate Link junction | Opened onto Ahmadu Bello Way, in both directions | §8 |
| Wuse II road network | 35 map sections and 184.8 km when that report was written; two more sections came with the estate relocation | §9 to §11 |

All sections are in the [full handoff](reference/CRUSHER_HANDOFF_3768a7c.md).

## Faults found there that need you

- **Some rooms are cut off.** The estate's walking area ends at u 26.6. Enter Capital Offices therefore places the player outside its room, and the
  hospital room can only partly be reached. Suggestion: make each room an extension of the walking area.
- **Medicine does nothing.** Clinics sell it, but there is no health system. Its design is yours.
- **Motorcades are not counted in the traffic limit,** which could slow phones down.
- **The server does not check the playable area.** If you add such a check, it has to accept every built section.

## Done when

- You have marked each area as kept, changed or replaced.
- Every fault above has an owner and a decision.
