/**
 * Prototype Domain Contracts for Economy, Jobs, Events, and Moderation
 */

export interface WalletTransaction {
  id: string;
  senderId: string;
  senderName: string;
  recipientId: string;
  recipientName: string;
  amount: number;
  timestamp: number;
  description: string;
  status: 'completed' | 'pending' | 'failed';
}

export interface JobListing {
  id: string;
  title: string;
  employer: string;
  location: string;
  payout: number; // e.g. ₦3,500
  estimatedMinutes: number;
  description: string;
  cancellationTerms: string;
  status: 'available' | 'in_progress' | 'completed';
}

export interface SocietyEvent {
  id: string;
  title: string;
  venue: string;
  dateTime: string;
  description: string;
  isPrivate: boolean;
  capacity: number;
  rsvps: number;
  admissionFee: number; // Fictional fee (₦0 for prototype)
  isUserRsvpd: boolean;
}

export interface HomeGuest {
  id: string;
  guestName: string;
  relationship: 'Friend' | 'Associate' | 'Visitor';
  canEnter: boolean;
  isInsideNow: boolean;
}

export interface ModerationCase {
  id: string;
  reporterName: string;
  targetUser: string;
  category: 'Harassment' | 'Economy Exploit' | 'Impersonation' | 'Griefing';
  description: string;
  timestamp: string;
  status: 'Open' | 'Reviewed' | 'Dismissed';
}

/* ------------------------------------------------------------------------
 * Delivery jobs and shop (gameplay loop v1)
 *
 * In the client demo these run locally (apps/client/src/gameplay/demoEconomy.ts).
 * A backend must re-validate every transition authoritatively; see
 * docs/backend-economy-interfaces.md.
 * ---------------------------------------------------------------------- */

/** Explicit lifecycle of a delivery job attempt. */
export type DeliveryJobState = 'available' | 'accepted' | 'collected' | 'delivered' | 'cancelled';

export interface WorldPoint {
  /** Street-frame coordinates (metres along / across the street). */
  s: number;
  u: number;
  label: string;
}

export interface DeliveryJobDefinition {
  id: string;
  title: string;
  employer: string;
  /** Fictional wage paid once on delivery. */
  wage: number;
  pickup: WorldPoint;
  dropoff: WorldPoint;
  /** Interaction range in metres for collect/deliver. */
  interactRadius: number;
  description: string;
}

export interface DeliveryJobAttempt {
  /** Unique per acceptance; also the payout idempotency key. */
  attemptId: string;
  jobId: string;
  state: Exclude<DeliveryJobState, 'available'>;
  acceptedAt: number;
  collectedAt?: number;
  deliveredAt?: number;
  cancelledAt?: number;
  /** Set exactly once when the wage is credited. */
  payoutTransactionId?: string;
}

export interface ShopItem {
  id: string;
  name: string;
  category: 'food' | 'drink' | 'medicine';
  /** Fictional unit price in naira. */
  price: number;
  emoji: string;
  /** Shown when the player inspects the product on the shelf. */
  description?: string;
}

/** One line of the in-store basket (not yet paid). */
export interface BasketLine {
  itemId: string;
  quantity: number;
}

/** Receipt for a basket paid at the counter (one transaction, several lines). */
export interface OrderReceipt {
  receiptId: string;
  shopId: string;
  lines: { itemId: string; itemName: string; quantity: number; unitPrice: number; lineTotal: number }[];
  total: number;
  balanceAfter: number;
  timestamp: number;
  transactionId: string;
  /** Restaurant orders only. */
  fulfilment?: 'takeaway' | 'dine_in';
  tableId?: string;
}

/** The player's home (demo: one free starter home, local state only). */
export interface HomeState {
  homeId: string;
  ownerId: string;
  address: string;
  /** How the player got it: the old free grant (saves from before 22 Dec 2026), rented or bought. */
  acquiredBy: 'starter_grant' | 'rent' | 'purchase';
  acquiredAt: number;
  lightsOn: boolean;
  /** Item id -> quantity kept in the home (not carried). */
  storage: Record<string, number>;
  storageCapacity: number;
}

/** A paid dine-in order waiting at its assigned table (food is eaten one portion at a time). */
export interface DineInOrder {
  orderId: string;
  receiptId: string;
  tableId: string;
  /** Item id -> portions not yet eaten. */
  remaining: Record<string, number>;
  /** served = at the table; finished = all eaten; packed = leftovers moved to the Bag. */
  status: 'served' | 'finished' | 'packed';
  createdAt: number;
}

export interface PurchaseReceipt {
  receiptId: string;
  shopId: string;
  itemId: string;
  itemName: string;
  quantity: number;
  unitPrice: number;
  total: number;
  balanceAfter: number;
  timestamp: number;
  transactionId: string;
}

export interface InventoryEntry {
  itemId: string;
  name: string;
  emoji: string;
  quantity: number;
}

/** Result of a gameplay action; `error` codes are stable for UI and backend. */
export type ActionResult<T = undefined> =
  | { ok: true; value: T }
  | {
      ok: false;
      error:
        | 'job_already_active'
        | 'job_already_completed'
        | 'invalid_state'
        | 'too_far'
        | 'already_paid'
        | 'invalid_quantity'
        | 'insufficient_funds'
        | 'unknown_item'
        | 'invalid_amount'
        | 'empty_basket'
        | 'already_owned'
        | 'not_owned'
        | 'not_for_sale'
        | 'incompatible_body'
        | 'coming_soon'
        | 'body_unavailable'
        | 'not_enough_items'
        | 'storage_full'
        | 'not_owner';
      message: string;
    };
