# Additional recovery material — December 21

This extends the original checkpoint, not the game runtime. Source snapshots are review copies, not approved integrations. Do not merge the two SQL sequences. Online charging remains off.

db and pilot use the original bases in the [checkpoint](../docs/CRUSHER_RECOVERY_CHECKPOINT.md). story and motor each use b8e490467968ab469556898b8c05a47604589ad5. index records distinct staged versions from the db worktree. stash, stash-index and stash-new are the tracked, staged and untracked versions from d42b391 relative to b8e4904. Use separate checkouts; strip the final .snapshot suffix only when restoring. The equivalence list below avoids duplicate copies (line endings ignored).

This follow-up adds client and export changes, root lockfiles and sanitized configuration examples omitted from the first commit. Login defaults and connection secrets are removed. No raw backup folders, generated estate bundle, private data, credentials or art were uploaded. The handoff model already matches the integration outfit blob d5dc52c545831a67d5e2d4501d60bf1e795b9a73.

Story: 11/11 tests passed across estate-link, last-delivery and parked-poses. Motor: 5/6 passed with the main checkout’s three dependency supplied to Node because the motor worktree lacks it. Buffered jump consumption failed at character-motor.test.ts:25. No assertions changed. Earlier DB and pilot results do not certify these experiments.

## Equivalent copies

~~~
pilot/apps/client/src/dev/blenderWorldExport.ts = recovery/db/apps/client/src/dev/blenderWorldExport.ts.snapshot
pilot/apps/server/.env.example = recovery/db/apps/server/.env.example.snapshot
pilot/docker-compose.postgres.yml = recovery/db/docker-compose.postgres.yml.snapshot
index/.gitignore = recovery/db/.gitignore.snapshot
index/apps/client/package.json = recovery/db/apps/client/package.json.snapshot
index/apps/client/src/character/GltfCharacter.tsx = recovery/db/apps/client/src/character/GltfCharacter.tsx.snapshot
index/apps/client/src/dev/blenderWorldExport.ts = recovery/db/apps/client/src/dev/blenderWorldExport.ts.snapshot
index/apps/client/src/engine/input/InputManager.ts = recovery/db/apps/client/src/engine/input/InputManager.ts.snapshot
index/apps/client/src/gameplay/missionsCore.ts = recovery/pilot/apps/client/src/gameplay/missionsCore.ts.snapshot
index/apps/client/src/main.tsx = recovery/db/apps/client/src/main.tsx.snapshot
index/apps/client/src/ui/GeoMap.tsx = recovery/pilot/apps/client/src/ui/GeoMap.tsx.snapshot
index/apps/client/src/ui/HelpPanel.tsx = recovery/pilot/apps/client/src/ui/HelpPanel.tsx.snapshot
index/apps/client/src/ui/HomePanels.tsx = recovery/pilot/apps/client/src/ui/HomePanels.tsx.snapshot
index/apps/client/src/ui/MobileControls.tsx = recovery/db/apps/client/src/ui/MobileControls.tsx.snapshot
index/apps/client/src/ui/RestaurantPanels.tsx = recovery/pilot/apps/client/src/ui/RestaurantPanels.tsx.snapshot
index/apps/client/src/ui/ShopPanels.tsx = recovery/pilot/apps/client/src/ui/ShopPanels.tsx.snapshot
index/apps/client/src/ui/map/FullMap.tsx = recovery/pilot/apps/client/src/ui/map/FullMap.tsx.snapshot
index/apps/client/src/ui/phone/JobsApp.tsx = recovery/pilot/apps/client/src/ui/phone/JobsApp.tsx.snapshot
index/apps/client/src/ui/phone/ProfileApp.tsx = recovery/db/apps/client/src/ui/phone/ProfileApp.tsx.snapshot
index/apps/client/src/ui/phone/WalletApp.tsx = recovery/pilot/apps/client/src/ui/phone/WalletApp.tsx.snapshot
index/apps/client/src/ui/phone/WardrobeApp.tsx = recovery/db/apps/client/src/ui/phone/WardrobeApp.tsx.snapshot
index/apps/client/src/world/buildings/MamaChidiShop.tsx = recovery/pilot/apps/client/src/world/buildings/MamaChidiShop.tsx.snapshot
index/apps/client/src/world/wuse2/tiles/GeoTiles.tsx = recovery/pilot/apps/client/src/world/wuse2/tiles/GeoTiles.tsx.snapshot
index/apps/client/vite.config.ts = recovery/db/apps/client/vite.config.ts.snapshot
index/package.json = recovery/db/package.json.snapshot
index/packages/shared/src/movement.ts = recovery/pilot/packages/shared/src/movement.ts.snapshot
stash/.gitignore = recovery/db/.gitignore.snapshot
stash/apps/client/package.json = recovery/db/apps/client/package.json.snapshot
stash/apps/client/src/dev/blenderWorldExport.ts = recovery/db/apps/client/src/dev/blenderWorldExport.ts.snapshot
stash/apps/client/src/engine/input/InputManager.ts = recovery/db/apps/client/src/engine/input/InputManager.ts.snapshot
stash/apps/client/src/gameplay/demoEconomy.ts = recovery/index/apps/client/src/gameplay/demoEconomy.ts.snapshot
stash/apps/client/src/gameplay/interactions.ts = recovery/index/apps/client/src/gameplay/interactions.ts.snapshot
stash/apps/client/src/gameplay/missionsCore.ts = recovery/pilot/apps/client/src/gameplay/missionsCore.ts.snapshot
stash/apps/client/src/main.tsx = recovery/db/apps/client/src/main.tsx.snapshot
stash/apps/client/src/screens/WelcomeScreen.tsx = recovery/index/apps/client/src/screens/WelcomeScreen.tsx.snapshot
stash/apps/client/src/ui/GameplayHUD.tsx = recovery/index/apps/client/src/ui/GameplayHUD.tsx.snapshot
stash/apps/client/src/ui/GeoMap.tsx = recovery/pilot/apps/client/src/ui/GeoMap.tsx.snapshot
stash/apps/client/src/ui/HelpPanel.tsx = recovery/pilot/apps/client/src/ui/HelpPanel.tsx.snapshot
stash/apps/client/src/ui/HomePanels.tsx = recovery/pilot/apps/client/src/ui/HomePanels.tsx.snapshot
stash/apps/client/src/ui/MobileControls.tsx = recovery/db/apps/client/src/ui/MobileControls.tsx.snapshot
stash/apps/client/src/ui/RestaurantPanels.tsx = recovery/pilot/apps/client/src/ui/RestaurantPanels.tsx.snapshot
stash/apps/client/src/ui/ShopPanels.tsx = recovery/pilot/apps/client/src/ui/ShopPanels.tsx.snapshot
stash/apps/client/src/ui/map/FullMap.tsx = recovery/pilot/apps/client/src/ui/map/FullMap.tsx.snapshot
stash/apps/client/src/ui/phone/JobsApp.tsx = recovery/pilot/apps/client/src/ui/phone/JobsApp.tsx.snapshot
stash/apps/client/src/ui/phone/ProfileApp.tsx = recovery/db/apps/client/src/ui/phone/ProfileApp.tsx.snapshot
stash/apps/client/src/ui/phone/WalletApp.tsx = recovery/pilot/apps/client/src/ui/phone/WalletApp.tsx.snapshot
stash/apps/client/src/ui/phone/WardrobeApp.tsx = recovery/db/apps/client/src/ui/phone/WardrobeApp.tsx.snapshot
stash/apps/client/src/world/buildings/MamaChidiShop.tsx = recovery/pilot/apps/client/src/world/buildings/MamaChidiShop.tsx.snapshot
stash/apps/client/vite.config.ts = recovery/db/apps/client/vite.config.ts.snapshot
stash/package-lock.json = recovery/index/package-lock.json.snapshot
stash/package.json = recovery/db/package.json.snapshot
stash/packages/shared/src/movement.ts = recovery/pilot/packages/shared/src/movement.ts.snapshot
stash-index/apps/client/src/dev/blenderWorldExport.ts = recovery/db/apps/client/src/dev/blenderWorldExport.ts.snapshot
stash-index/apps/client/src/main.tsx = recovery/db/apps/client/src/main.tsx.snapshot
stash-index/apps/client/src/world/wuse2/tiles/GeoTiles.tsx = recovery/stash/apps/client/src/world/wuse2/tiles/GeoTiles.tsx.snapshot
stash-index/package-lock.json = recovery/index/package-lock.json.snapshot
~~~
