# Interactive location framework

## Levels

| Level | What it means | In Wuse II today |
|---|---|---|
| 1 · Exterior | Visible building, name and category where verified, discovery marker | Pharmacy (marker + "coming soon") |
| 2 · Interactive service | Interaction point at the entrance, service menu, basic actions | Kiosk, suya spot, ATM, taxi rank |
| 3 · Fully playable | Interior, NPCs, detailed activities, jobs and missions | — (Abuja Estate's shop, restaurant and home are the existing level-3 examples) |

## Pieces

- **Places registry:** what a place is, its level and its services (`placesRegistry.ts`).
- **Service contracts (`packages/shared/src/services.ts`):**
  - `ServiceKind`: banking, healthcare, hotel, food, shopping, recreation, employment, industrial, transport;
  - `ServiceMenu` / `ServiceAction` (with price and item);
  - `ServiceOutcome` (with an optional travel destination);
  - `ServiceHandler { menu, run }`.
- **Handlers (`apps/client/src/gameplay/services.ts`):** one per kind, built on the shared stores; no duplicated state.
  - **shopping / food:** buy catalogue items through `economy.servicePurchase`, which records one wallet transaction, a receipt and the items in the bag. Stock is per vendor, from the existing catalogue only.
  - **banking:** demo wallet balance and mini statement; no money moves; no real bank.
  - **transport:** taxi to any other playable district (₦500 through `economy.payForService`), then travel.
  - **healthcare, hotel, recreation, employment, industrial:** the interface is declared and the menu says "later phase".
- **Interaction points:** `registerInteractable({ location, at, radius, run })`. Each place registers one at its site, and `run` opens the `ServicePanel` (`OpenPanel { kind: 'service', placeId }`). Interactables without a `location` belong to Abuja Estate, so its shop, restaurant, home, job and car points are unchanged.
- **Markers:** a post, a coloured beacon and a ground ring per place (Wuse II).

## Adding a service-enabled place

1. Add a `PlaceRecord`: with a source if it is real, or `fictional: true` with a generic name.
2. Give it a site: a building association or a point.
3. Register the interactable in the district's world module.
4. Add stock or behaviour to the handler of its service kind.
