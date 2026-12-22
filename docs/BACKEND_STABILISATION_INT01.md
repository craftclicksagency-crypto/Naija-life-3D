# INT-01 backend stabilisation (22 December 2026)

For Sulex and Crusher. What was wrong in the M0–M5 server work, what changed, and what still blocks connecting it.
Requests and answers for the frontend are in `docs/API_INTEGRATION_CONTRACT.md`.

## 1. PostgreSQL could not start from a normal install

- **Cause.** `apps/server/index.mjs` loads `pg`, but no `package.json` declared it.
- **Change.** `pg` `^8.23.1` is a runtime dependency of the root package, where `npm start` runs. The lockfile gains 13
  packages and changes none.
- **Also fixed.** The connection pool had no error listener. A database restart or a dropped idle connection would have
  ended the whole server process. It is now logged and the connection replaced.
- SQLite is still the default store.

## 2. Server errors when two players paid rent at once

- **Cause.** Each action locked its own player's wallet, then waited for the other player. When two players paid each
  other's rent together, each held what the other needed: a deadlock. PostgreSQL ends one after a second, and the action
  was run again at once, three times at most. When all three met a deadlock, the player got a 500.
- **Reproduced on the old code.** 10 runs of six payments: 3 runs with a server error, 46 deadlocks, about 5 seconds a run.
- **No money was lost or doubled.** A failed payment was rolled back whole. The fault was refusing valid payments.
- **Same fault elsewhere.** Mute and report, both ways at once, also deadlocked. The retry had hidden it.

**The fix** (`apps/server/game/locks.mjs`):

1. An action between two players takes both players' locks first, in one fixed order, before it touches any row. Two
   actions can then wait for each other, but never in a circle.
2. Everything that decides the action, such as the rent permission, is read after the locks are held. Before, a permission
   could be taken away between the check and the payment.
3. The wallet lock no longer blocks another player from writing a row that only refers to the account.
4. The retry stays as a safety net, waits a short random time, and is logged.

**Added to shared rent:**

- **No overpayment.** Help for one week never comes to more than that week's rent (`rent_overpaid`, with what is left).
- **Receipts.** One for each player. There were none.

`ACTION_KINDS`, the server's list of actions, left out the 30 M5 actions. It now has all 50. Nothing depended on it.

No migration was needed: 013–017 are unchanged.

## 3. For whoever adds the next two-player action

Add it to `PARTNER` in `locks.mjs`. Without that it is refused at run time, because `requireLocks` finds only one lock.

## 4. What still blocks connecting the server

1. **The server wallet does not cover the whole game.** Restaurant orders, baskets, inventory, clothes, tips, missions
   and several other features spend from the device wallet and have no server action. This is the largest gap.
2. **Possible double charge in the client.** `usePaidAction` makes a new request key after a lost connection. It must keep
   the key (contract, section 2).
3. **Rent help is not set aside for rent.** It goes into the owner's wallet, and the owner can spend it.
4. **Taxi fares stay switched off**, so an online ride cannot finish.
5. **Missing:** vehicle rentals, setting an age after sign-up, reading receipts, chat and live presence.
6. **Before any store switch:** a rehearsal on a copy of the real data, a backup and way back, and the settings
   `NAIJA_ACCOUNT_STORE`, `DATABASE_URL` and `STARTER_ALLOWANCE_NAIRA`.
7. **The Docker image serves only the client.** Nothing yet packages the game server.
