# NAIJA Life — Prototype Specification
Craftclicks Agency | Version 1.0 | 11 October 2026

## 1. Purpose and decision status
Create an adults-only browser-based multiplayer Nigerian society simulation. Google Antigravity is the development environment. Two developers own frontend and backend respectively. Cash ceiling: ₦1,000,000, assuming developer salaries are funded outside this allocation.

Confirmed direction: player interaction, chatting, social gatherings, fictional-money transfers, realistic-looking people and vehicles, optional ethnicity and religion, careers, politics, crime, marriage and family life. Start in Wuse 2, Abuja. Expand to Lagos, Kaduna, Kano and Port Harcourt.

This document distinguishes the full vision from the scoped closed prototype. Technical choices, economy amounts and capacity targets below are proposals requiring validation. It is a planning specification, not a build prompt or proof that features already exist.

## 2. Full vision and expansion boundaries
Players can run businesses, lead organisations, campaign for elected office, practise professions and form relationships. Political and police authority remain separate from platform administration.
Ethnicity, mixed heritage and religion are optional identities with visibility controls. They do not change ability, morality, criminality or eligibility for careers.
Relationships require mutual agreement. Later family features include proposals, weddings, shared homes, separation, consensual fade-to-black intimacy, optional pregnancy, non-graphic childbirth and NPC children. Pregnancy requires separate agreement. Children remain protected from combat and criminal missions.
Fictional criminal paths, including bandit storylines, use abstract game missions and legal consequences. They are not attributed to real ethnic or religious groups.
A future teenage version has a separate age-appropriate social environment. No explicit sexual scenes are in scope.

## 3. Closed prototype scope
One bounded Wuse 2 area; accounts and saved characters; two base character models; walking, running and camera controls; one sedan; nearby/private text chat; friends, block and report; fictional wallet and transfers; two short starter jobs; food purchase; starter accommodation and guest permissions; one event venue; invitations and RSVP; basic moderator tools.
First establish two connected players. A later 10–20 concurrent-player test is a capacity target, not a performance promise.
No live elections, business ownership, family gameplay, criminal careers, voice chat, cash withdrawal or other cities in this milestone. Those are planned expansions.

## 4. Opening experience
Create account → complete adult-access process → create character → enter starter room → learn movement → choose a job → receive payment → buy food → meet another player → transfer or gift money → attend a gathering → invite a friend home → leave and return with progress intact.
Tutorial can be skipped and reopened. NPCs are visibly labelled. Do not fabricate online users or activity counts.

## 5. Screens and actions
- Welcome: register, sign in, recover access.
- Character creation: name, appearance, clothing, optional cultural/religious identity and privacy; preview and confirm.
- World entry: join assigned world; show connection/loading state. No unrestricted world migration.
- Main view: compact HUD, minimap, tracked objective, context interaction, expandable chat, phone and settings.
- Phone: messages, friends, wallet, jobs, map, events, home, profile, settings.
- Player card: public profile, friend request, permitted message, gift, invite, accepted emote, block/report.
- Wallet: balance, recipient lookup, identity review, amount, confirmation, pending status and receipt.
- Jobs: requirements, payment, acceptance, objective, cancellation terms, completion.
- Events: venue/time, title, description, public/private access, capacity, invite, RSVP, directions, cancellation.
- Home: guest list, invitations, entry permissions, safe guest removal.
- Admin: reports, case notes, actions and audit history. No political-role access.
Menus stop movement input but do not pause the shared world. Mobile controls change between walking and driving.

## 6. Interaction contracts
Nearby chat is spatially scoped. Private messages follow recipient preferences. Blocking prevents direct messages, invitations and friend requests; mute controls nearby chat.
Transfers show recipient unique identity and amount. A server-authorised atomic transaction debits and credits together. Idempotency prevents duplicate payments. Reconnect checks status before offering a retry.
Trade and player employment are later features. Their design requires mutually confirmed offers and reserved-payment cancellation/dispute rules.
Guests cannot decorate, spend, or access storage merely because they can visit. Revoking entry and ending visits moves guests to a safe exit.
For prototype events, use free admission and fictional venue booking fees only. Paid admission and cancellation refunds are deferred until specified.
Server validates rewards, purchases, vehicle access, room entry and relevant movement. Client cannot grant money or ownership.

## 7. World layout and accuracy
Exact Wuse 2 boundary is unresolved. Research anchor roads: Adetokunbo Ademola Crescent and Aminu Kano Crescent. These references do not establish an exact connected playable area.
Select a bounded main-road section and adjoining streets only after checking map geometry and photographs.
Required spaces: apartments, shopping area, workplace, gathering venue, garage/transport point and public meeting space.
Location inventory fields: source, capture date, coordinates, dimensions, exterior references, access status, interior references, usage terms, verification status.
Verified road geometry and selected exteriors should be recognisable. Designed interiors must not be described as exact replicas. Use fictional shop identities for player-owned commerce.
Apartments use separate interior instances. They remain linked to the same persistent world identity and economy.

### 7.1 Real-world geography requirement (permanent)
Added 16 October 2026. Applies to every city, starting with Wuse 2, Abuja. Details and current findings: Wuse 2 Geographic Reference Report.

Naija Life 3D is based on authentic Nigerian geography and verifiable real-world information. Before any city geometry is created or replaced:

1. Research the actual district boundaries, roads, intersections, street names and landmarks.
2. Evaluate legally reusable geospatial data, beginning with OpenStreetMap.
3. Record the source, licence, retrieval date and confidence level of every dataset.
4. Verify major roads and landmarks against independent, permitted sources.
5. Use one defined geographic coordinate system with a reproducible conversion to Three.js world coordinates.
6. Preserve real-world geographic relationships (positions, distances, directions, connectivity) wherever feasible.
7. Mark every place as verified, approximate or fictional (gameplay). Never present an approximation as verified.
8. Do not invent real business names, addresses, building details or landmarks. Player-owned and gameplay businesses use fictional identities.
9. Document every gameplay-driven departure from real geography, with its reason.
10. Agree a map-data licensing and attribution plan before importing any map data or assets.

The current playable street is an approximation built from one reference photograph. It is not a verified location and must be labelled that way until it is replaced through this process.

## 8. Proposed economy for testing
All figures are fictional game prices, not Nigerian market quotations.
Starting wallet ₦25,000; free basic starter room; temporary shared/rental tutorial car rather than permanent free ownership.
Short jobs: ₦2,000–₦4,000 over approximately 5–8 minutes. Meals: ₦300–₦700. Local transport: ₦200–₦500. Clothing: ₦2,000–₦6,000. Furniture: ₦5,000–₦15,000. Venue booking: ₦5,000–₦20,000.
Future used car goal around ₦120,000; business setup around ₦180,000. Tune using measured net earnings; no promise of precise hours-to-purchase.
No direct cashout or real-money currency purchases in the prototype.
NPC rewards create money; player transfers redistribute it; selected NPC purchases remove it. Track issuance, spending, failed payments and suspicious reward repetition.
Starter housing persists. Hunger/energy pause offline. Passive businesses and rental-expiry rules are deferred.

## 9. Proposed architecture
Client: React, TypeScript, Vite, Three.js/React Three Fiber. Evaluate physics for character and vehicle requirements in the technical proof.
Live server: Node.js/Colyseus; authoritative action validation and room synchronisation.
Persistence: Supabase Auth and PostgreSQL; database migrations, access policies and restricted transactional functions.
Assets: object storage/CDN, progressive loading, reusable materials and level-of-detail variants.
GitHub: shared source of truth. Antigravity assists local development and verification; it is not the hosting platform.
A persistent world contains scene rooms. City services, messages and later elections span rooms. Private home rooms are not separate economies.
Money and ownership save immediately on successful transactions. Location saves periodically and at transitions. Database-backed state survives room/server restarts. Browser storage holds preferences only.
Never expose privileged database credentials to the client. Verify account identity on server connections and enforce ownership/member permissions.

## 10. Shared data and message requirements
Core entities: account, character, world, wallet, transaction, job assignment, reward claim, friendship, conversation, message, block, home, home invitation, event, RSVP, report, moderator action.
Use stable identifiers and timestamps. Scope world-specific wallets and ownership to world ID.
Define client/server messages for joining, movement input, interaction, vehicle use, local chat and reconnection. Define API contracts for transfers, jobs, invitations and events.
Errors should distinguish insufficient funds, forbidden access, capacity reached, invalid task state, rate limit and connection failure.
Frontend/backend developers agree on contracts before implementation. Version incompatible changes together.

## 11. Asset inventory
- Two compatible rigged adult base characters with limited hair/skin/clothing options.
- Idle, walk, run, sit, greet and dance animations.
- One sedan with independent wheels, collision and vehicle audio.
- Road/junction/pavement kit plus verified street layout.
- Selected customisable exteriors and reusable background buildings.
- Apartment, food shop, workplace and venue interiors.
- Furniture, trees, lights, fences, street signs and parked-vehicle props.
- Licensed footsteps, ambience and vehicle effects.
Generated images are visual references, not GLB models or animation assets.
Asset register: creator/source, exact licence, purchase proof where applicable, commercial/modification/redistribution conditions, format, scale, rig, textures, optimisation and verification.
Do not purchase before checking compatibility in a test scene. No invented asset URLs or unlicensed music.

## 12. Team workflow
Frontend owns rendering, controls, screens, animation integration, interiors and mobile performance.
Backend owns identity, multiplayer, persistence, transactions, permissions, jobs and moderation records.
Both own contracts and end-to-end checks.
Repository areas: client, server, shared, database migrations, documentation.
Use feature branches, reviewed merges and frequent integration. Keep credentials outside source control. Record decisions and milestone results in documentation.
Antigravity receives one milestone at a time after planning is complete; require runnable code and verifiable results. Mock functionality must be explicitly labelled.

## 13. Cash allocation
Planning envelopes, not supplier quotes:
Assets/adaptation ₦300,000; tools ₦100,000; prototype infrastructure ₦150,000; location references ₦100,000; testing/specialist help ₦150,000; contingency ₦200,000.
Total ₦1,000,000. Hosting coverage duration is not yet estimated. Verify actual costs before commitments. Founder hours are tracked separately. Do not spend contingency routinely.

## 14. Milestones and acceptance
M1 Movement proof: representative character and vehicle operate in a simple scene; test phone controls and rendering.
M2 Multiplayer proof: two browsers join, move, see each other, leave and reconnect. Server rejects invalid inputs.
M3 Identity/persistence: separate accounts retain correct characters; restart server and verify progress.
M4 Social/economy: chat permissions work; transfers handle retries, concurrent sends and insufficient funds without duplication; one reward per completion.
M5 Homes/events: entry permissions work; revoke invitations; enforce event capacity; cancellation state is clear.
M6 Wuse 2 integration: verified selected map, two distinct jobs, driving, food, venue and apartment form a complete session.
M7 Closed testing: measured phone frame times/memory, connection recovery, reports, server load and player comprehension. Expand capacity only after measurement.

## 15. Expansion roadmap
Business: inventory, employees, wages, player orders and expenses.
Family: consensual relationships, weddings, shared accounts/property, pregnancy, childbirth and NPC parenting.
Civic: fictional parties, elections, council approvals, treasury/project records; lawful police mechanics and fictional crime.
City: district-by-district Lagos, Kaduna, Kano and Port Harcourt expansion.
Entertainment/social: sports, performances and carefully scoped voice features.
Each expansion requires its own acceptance criteria and budget. No unrestricted player punishment or administrative authority through elected roles.

## 16. Open decisions before implementation
Weekly developer availability; exact map boundary and reference collection; model/animation sources; hosting costs and duration; first phone test devices; adult-access assurance and operator privacy/moderation process; joint ownership of shared contracts; milestone spending approvals within the agreed budget.
No delivery date is committed until availability and technical proof are established.

## 17. Reference links
Technical proposal checked against:
- https://www.antigravity.google/docs/ide/overview/
- https://docs.colyseus.io/
- https://docs.colyseus.io/state
- https://r3f.docs.pmnd.rs/next/advanced/scaling-performance
- https://supabase.com/docs/guides/database/postgres/row-level-security
Location references:
- https://www.gtbank.com/locate/atms/adetokunbo-ademola-wuse-2
- Waze listings for Aminu Kano Crescent and Adetokunbo Ademola Crescent, Abuja.
These sources support the tools and reference locations, not project cost or exact map fidelity.

