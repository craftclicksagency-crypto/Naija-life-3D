# F08.2-B.2 benchmark tables (18 Dec 2026)

Old = previous near/far models, new = four levels. Mean of two runs. Never mix the two sets. Desktop GPU, dev server; the
phone sizes are viewports on this computer, not Android hardware.

## Used for conclusions

"first run" = no disturbance reported. CLEAN REPEAT = repeated after a disturbance.

| Vehicle | Viewport | N | Set | FPS old → new (each run) | p50 ms | p95 ms | p99 ms | First view ms | Triangles | Draw calls | GPU est. MB | GLB MB per run |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| police_one | desktop-1600x720 | 5 | first run | 71.3 → 84.2 (75.3/67.4 → 74.3/94.1) | 13.1 → 11.7 | 20.8 → 16.9 | 24.8 → 20.8 | 421 → 421 | 239689 → 46361 | 20 → 10 | 88 → 47 | 4.15 → 3.52 |
| police_one | desktop-1600x720 | 20 | first run | 51.3 → 66.3 (43.4/59.3 → 56.6/76) | 20.1 → 15.2 | 25.1 → 21.6 | 27.9 → 25.9 | 459 → 459 | 1027008 → 174676 | 86 → 39 | 88 → 47 | 4.15 → 3.52 |
| police_one | portrait-390x844 | 5 | first run | 116.0 → 145.2 (110.9/121.1 → 144/146.3) | 8.5 → 6.5 | 12.4 → 10.3 | 13.8 → 12.1 | 442 → 402 | 235772 → 49637 | 20 → 11 | 88 → 47 | 4.15 → 3.52 |
| police_one | portrait-390x844 | 20 | first run | 61.8 → 103.9 (61.4/62.1 → 95.4/112.4) | 16.5 → 9.4 | 19.9 → 14.1 | 21.4 → 16.0 | 385 → 397 | 1003189 → 190463 | 83 → 40 | 88 → 47 | 4.15 → 3.52 |
| police_one | landscape-812x375 | 5 | first run | 122.5 → 174.1 (110.4/134.6 → 174.9/173.3) | 7.6 → 5.5 | 13.4 → 9.3 | 15.5 → 11.5 | 396 → 370 | 239035 → 30321 | 20 → 8 | 88 → 38 | 4.15 → 3.52 |
| police_one | landscape-812x375 | 20 | first run | 67.4 → 129.1 (70.3/64.5 → 118.2/139.9) | 15.1 → 7.3 | 18.9 → 11.8 | 20.9 → 15.1 | 383 → 376 | 1023560 → 102636 | 85 → 28 | 88 → 47 | 4.15 → 3.52 |
| sport_gt | desktop-1600x720 | 5 | first run | 90.9 → 97.1 (84.6/97.3 → 95.7/98.4) | 10.9 → 10.1 | 14.5 → 14.0 | 16.1 → 16.2 | 419 → 373 | 175575 → 36766 | 21 → 10 | 87 → 46 | 4.12 → 3.14 |
| sport_gt | desktop-1600x720 | 20 | first run | 65.5 → 85.3 (71.8/59.3 → 82.6/87.9) | 15.1 → 11.3 | 19.8 → 16.7 | 21.4 → 19.9 | 441 → 417 | 728369 → 126702 | 87 → 34 | 87 → 46 | 4.12 → 3.14 |
| sport_gt | portrait-390x844 | 5 | first run | 136.2 → 158.2 (131.8/140.6 → 137.2/179.2) | 7.0 → 5.9 | 11.3 → 10.2 | 13.5 → 12.6 | 440 → 391 | 160055 → 34995 | 20 → 9 | 87 → 46 | 4.12 → 3.14 |
| sport_gt | portrait-390x844 | 20 | first run | 81.7 → 118.1 (85.7/77.7 → 118.5/117.7) | 12.5 → 8.1 | 15.7 → 11.4 | 17.5 → 14.2 | 488 → 465 | 681664 → 132754 | 83 → 36 | 87 → 46 | 4.12 → 3.14 |
| sport_gt | landscape-812x375 | 5 | first run | 145.0 → 196.9 (145.1/144.9 → 189.4/204.3) | 6.8 → 4.8 | 9.2 → 7.7 | 11.5 → 9.9 | 479 → 430 | 176314 → 18722 | 21 → 7 | 87 → 37 | 4.12 → 3.14 |
| sport_gt | landscape-812x375 | 20 | first run | 80.2 → 156.8 (77.4/83 → 154.9/158.6) | 12.3 → 6.0 | 16.4 → 9.5 | 18.8 → 11.8 | 433 → 463 | 725815 → 72777 | 86 → 26 | 87 → 46 | 4.12 → 3.14 |
| city_car | desktop-1600x720 | 5 | first run | 93.5 → 103.9 (101/86 → 107.4/100.4) | 10.4 → 9.6 | 14.9 → 12.6 | 16.1 → 14.8 | 468 → 408 | 166119 → 35925 | 20 → 9 | 87 → 46 | 4.30 → 3.40 |
| city_car | desktop-1600x720 | 20 | first run | 61.2 → 87.3 (62.5/59.9 → 77.4/97.3) | 15.9 → 11.2 | 20.9 → 15.8 | 22.6 → 18.9 | 437 → 432 | 696051 → 123726 | 87 → 34 | 87 → 46 | 4.30 → 3.40 |
| city_car | portrait-390x844 | 5 | CLEAN REPEAT | 116.4 → 141.1 (118.8/114 → 143.8/138.3) | 8.3 → 6.7 | 12.3 → 9.9 | 13.8 → 12.0 | 484 → 428 | 153132 → 34208 | 20 → 9 | 87 → 46 | 4.30 → 3.40 |
| city_car | portrait-390x844 | 20 | CLEAN REPEAT | 62.8 → 93.7 (62.7/62.9 → 88.9/98.5) | 16.2 → 10.3 | 19.1 → 14.9 | 22.2 → 19.9 | 436 → 474 | 655135 → 127784 | 83 → 35 | 87 → 46 | 4.30 → 3.40 |
| city_car | landscape-812x375 | 5 | first run | 136.1 → 199.8 (134.1/138 → 202.7/197) | 6.9 → 4.7 | 11.7 → 7.7 | 13.5 → 10.1 | 387 → 375 | 166047 → 18289 | 21 → 7 | 87 → 37 | 4.30 → 3.40 |
| city_car | landscape-812x375 | 20 | first run | 85.2 → 161.2 (88.2/82.2 → 145.6/176.8) | 11.8 → 5.8 | 15.3 → 9.7 | 17.3 → 12.8 | 380 → 374 | 690725 → 67975 | 86 → 25 | 87 → 46 | 4.30 → 3.40 |

## Disturbed, kept as evidence, not used

Another session saved `apps/client/src/gameplay/taxiDriver.ts` at 13:04:53, and the dev server pushed the change into the
page that was being measured. This run is faster than its clean repeat, so the difference is ordinary drift of this
computer at least as much as the disturbance.

| Vehicle | Viewport | N | Set | FPS old → new (each run) | p50 ms | p95 ms | p99 ms | First view ms | Triangles | Draw calls | GPU est. MB | GLB MB per run |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| city_car | portrait-390x844 | 5 | DISTURBED | 131.0 → 155.3 (117.7/144.3 → 145.1/165.5) | 7.5 → 6.1 | 11.0 → 9.8 | 13.0 → 11.8 | 554 → 394 | 153400 → 34706 | 20 → 9 | 87 → 46 | 4.30 → 3.40 |
| city_car | portrait-390x844 | 20 | DISTURBED | 83.6 → 125.8 (82.4/84.7 → 115.1/136.4) | 11.8 → 7.6 | 16.3 → 12.1 | 18.4 → 14.3 | 415 → 404 | 653581 → 128216 | 83 → 35 | 87 → 46 | 4.30 → 3.40 |
