# Social life, households, shared activities and the tailor on the server (roadmap M5)

Status, 22 December 2026: built and tested on disposable databases. Not committed, not switched on for players, and
the client is not wired to it yet. Online charging stays off (the live store is still SQLite, decision D2).

This is Crusher's side of MAC M5:
- interface I-13 (social and household);
- interface I-14 (business);
- interface I-16 (shared activities, without live presence);
- the master design's progression path.

It uses the M1 action framework. Every change is a game action (`POST /api/game/actions`), stored once per request
key and run under the player's lock. Work touching two players takes both
players' locks first, in a fixed order (`apps/server/game/locks.mjs`, INT-01).

## Privacy and safety rules

- **Public name only.** Another player only ever sees a player's public name (their username). Full name, age,
  location, state, email and account id are never returned about another player.
- **Family-safe mode** hides a player from search and turns off romance.
- **Search.** `discoverable: false` hides a player from search; friends still see each other.
- **Friend requests.** `friendRequests: nobody` turns off friend requests.
- **Age groups.**
  - Adults (18+) and players under 18 never become friends, share a home or start an activity together.
  - **An account whose age is not known connects with nobody** (owner, 22 Dec 2026): no friend requests, home shares or
    activities with any player, adult or under 18, until its age is established. A request it already had cannot be
    accepted. Non-player neighbours stay open.
  - Romance needs an adult player outside family-safe mode.
- **Declining costs nothing.** Declining a friend, a neighbour's "Be friends?" or a companion is recorded, and nothing
  else changes: no money, no ledger entry, no achievement, and no job is affected.
- **Block.**
  - Ends the friendship, open requests, home shares and open activity invitations.
  - Stops every invitation both ways.
  - The blocked player cannot find the blocker.
  - An activity already under way continues, each player on their own.
- **Mute** hides a player's messages (for the client's chat, when it exists).
- **Report** stores a category, an optional note and context for later review. There is no moderator tool yet.

## Actions

| Group | Actions |
|---|---|
| Profile | `profile.set {familySafe?, discoverable?, friendRequests?}` |
| Friends | `friend.invite {username}`, `friend.answer {requestId, accept}`, `friend.cancel {requestId}`, `friend.remove {username}` |
| Safety | `player.block`, `player.unblock`, `player.mute`, `player.unmute` (each `{username}`), `player.report {username, category, note?, context?}` |
| Characters | `npc.answer {npcId, answer}`: neighbours `friend`/`declined`; companions `dating`/`declined`/`ended` |
| Home sharing | `home.share {homeId, username, permissions?}`, `home.share_answer {shareId, accept}`, `home.share_update {shareId, permissions}`, `home.share_end {shareId}`, `home.help_rent {shareId, amount}` |
| Shared activity | `activity.invite {username}`, `activity.answer {activityId, accept}`, `activity.collect`, `activity.deliver`, `activity.leave` (each `{activityId}`) |
| Tailor | `business.open`, `business.fabric {yards}`, `business.hire`, `business.dismiss`, `order.take`, `order.deliver {orderId}`, `order.cancel {orderId}` |
| Achievements | `achievement.choose {achievementId}`, `achievement.clear` |

Read routes:
- `GET /api/game/social`
- `GET /api/game/players/<username>` (public card)
- `GET /api/game/activities`
- `GET /api/game/business`
- `GET /api/game/progress`

The neighbours and companions are the game's own lists, read from `housing.ts` and `romanceCore.ts`.

## Sharing a home

- You can share a home you rent or own (M4) with a friend.
- Each permission (enter, decorate, help with rent) is granted explicitly. All are off unless given, and only the
  owner can change them.
- The guest accepts or declines. The guest can leave and the owner can revoke at any time.
- A share ends by itself when the owner leaves the home or is moved out.
- **Help with rent.** A guest with that permission moves money to the owner in one action: two ledger entries with ids
  from the action, and a receipt for each player. The owner's next rent step can use it. All the help for one week
  never comes to more than that week's rent (`rent_overpaid`, INT-01). The least is ₦100, or what is left if smaller.
- **Two players at once.** Both players' locks are taken before anything else, so two players helping each other wait
  their turn and cannot deadlock (INT-01; docs/BACKEND_STABILISATION_INT01.md).

## The parcel run for two

- A player invites a friend. The friend has 10 real minutes to accept.
- Each player collects and delivers their own parcel and is paid the parcel job's wage (₦3,500) exactly once. The
  payment is one ledger entry with the fixed id `tx_shared_<activity>_<account>`, so retries, lost replies and two
  server processes cannot pay it twice.
- Either player can leave at any time. The one who leaves is not paid; the other can still finish.

## The tailor's business

- **Opening.** Opening the workbench is a deed (`business:tailor`) and costs ₦20,000.
- **Fabric** is ₦1,200 a yard. **An assistant** is paid ₦800 per completed order; there are at most two. These
  opening values were approved by the owner on 22 Dec 2026 and stay configurable in `business.mjs` (`TAILOR`,
  `GARMENTS`).
- **Orders.**
  - The repeat customer (Mrs Bello, fictional, approved by the owner) orders the wardrobe's native wear in turn: Senator, Ankara, Emerald,
    Regal lace, Politician.
  - Taking an order reserves its fabric and a workbench place: one place, plus one per assistant.
  - The garment is ready after its sewing hours on the game clock (M4). Sleep moves the clock on.
  - Delivering settles once: one ledger entry (the price less the assistants' wage) and one receipt with the breakdown
    (price, fabric yards and value, assistants, wage, net, profit).
  - Cancelling releases the reservation.
  - An assistant cannot be dismissed while the workbench is full.

## Achievements

These are paths finished without romance, a degree or property. The player can choose one to work towards. The server
recognises an achievement only from its own records, once, and never takes it away.
- **Trusted courier:** 10 parcels delivered, counting solo runs and runs for two.
- **Master tailor:** 5 tailoring orders delivered.

## Files

New:
- `tools/reconcile/migrations/017_social_business.sql`. Additive only. The DB lane's `player_profiles` (appearance)
  is left alone; social settings have their own table.
- `apps/server/game/social.mjs`
- `apps/server/game/shared.mjs`
- `apps/server/game/business.mjs`
- `apps/server/game/achievements.mjs`
- `tools/reconcile/social-business.test.mjs`
- `tools/reconcile/migration-chain.test.mjs`: 013–017 over existing players.

Changed:
- `apps/server/game/actions.mjs`: the M5 kinds and read routes, and the deadlock retry.
- `apps/server/accountsPostgres.mjs`: requires 013–017.
- `tools/reconcile/auth-cutover.test.mjs`: the chain default is now 017.

## Not included, and known limits

- **Client screens and wiring (Sulex):** social, home sharing, the activity, the tailor's workbench and progress.
- **Live multiplayer (DB-06):** presence, movement sync, chat. The run for two works by invitation and turns; the
  players do not yet see each other in the world.
- **Photos.** There are no photos on the server, so the MAC "photos" control has nothing to act on yet.
- **Moderation.** No moderator tool to review reports.
- **Construction** needs plot and terrain rules from the owner.
- **Still open:** parcel runs check no real position yet (no anchor checks).
- **No route sets an age.** An account of unknown age stays unconnected until an age-setting step exists (Sulex and
  Crusher: account screen and service).
