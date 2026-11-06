/**
 * Reusable service interfaces for places (interaction framework). A place lists the service kinds
 * it offers; each kind has one handler in the client (apps/client/src/gameplay/services.ts) built on
 * the shared gameplay stores (wallet, inventory, travel), so no state is duplicated.
 *
 * Levels: 1 exterior + discovery marker; 2 interactive service (entrance point, service menu,
 * basic actions); 3 fully playable (interior, NPCs, activities, jobs). Only some kinds have a
 * level-2 handler today; the rest declare the interface for future work.
 */
export type ServiceKind = 'banking' | 'healthcare' | 'hotel' | 'food' | 'shopping' | 'recreation' | 'employment' | 'industrial' | 'transport';

export interface ServiceAction {
  id: string;
  label: string;
  /** Price in naira (demo money), when the action costs something. */
  price?: number;
  /** Catalogue item bought (food, shopping). */
  itemId?: string;
}

export interface ServiceMenu {
  kind: ServiceKind;
  title: string;
  /** False: the interface exists but the service is not available yet (level 1). */
  available: boolean;
  actions: ServiceAction[];
  note?: string;
}

export interface ServiceOutcome { ok: boolean; message: string; travelTo?: string }

/** Contract a service handler implements (client). */
export interface ServiceHandler {
  kind: ServiceKind;
  menu(placeId: string): ServiceMenu;
  run(placeId: string, actionId: string): ServiceOutcome;
}
