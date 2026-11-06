/**
 * Taxi trip state machine (pure; tests/geo/taxi-trip.test.ts). The wallet is passed in, so the
 * payment rules are testable:
 *
 *   quoted → requested (taxi on its way) → boarded (fare charged once) → riding → arrived
 *
 *  - the fare is shown before the request and fixed for the trip;
 *  - nothing is charged until the player boards; cancelling before that is free;
 *  - boarding charges the fare exactly once (keyed by the trip id, so repeated taps cannot double
 *    charge); not enough money fails the trip without charging;
 *  - a ride that cannot finish (the destination becomes unreachable, the area unloads) refunds the
 *    fare in full, once;
 *  - every transition is checked: out-of-order calls are refused and change nothing.
 */
/** Fare and time of one trip (packages/shared/src/transport.ts taxiQuote). */
export interface TaxiQuote { fare: number; km: number; minutes: number; pickupMinutes: number }

export interface TaxiWallet {
  balance(): number;
  /** Charge once per key; a repeated key returns the earlier result without charging again. */
  chargeOnce(key: string, amount: number, description: string): { ok: true } | { ok: false; message: string };
  /** Refund once per key. */
  refund(key: string, amount: number, description: string): void;
}

export type TaxiPhase = 'quoted' | 'requested' | 'boarded' | 'riding' | 'arrived' | 'cancelled' | 'failed' | 'refunded';
export interface TaxiTripState {
  id: string;
  phase: TaxiPhase;
  quote: TaxiQuote;
  destination: { label: string; x: number; z: number; districtId: string };
  routeM: number;
  paid: number;
  message: string;
}

const msg = (s: TaxiTripState, phase: TaxiPhase, message: string, patch: Partial<TaxiTripState> = {}): TaxiTripState => ({ ...s, ...patch, phase, message });

export function quoteTrip(id: string, routeM: number, quote: TaxiQuote, destination: TaxiTripState['destination']): TaxiTripState {
  return { id, phase: 'quoted', quote, destination, routeM, paid: 0, message: `Taxi to ${destination.label}: ₦${quote.fare.toLocaleString()}, about ${quote.minutes} min.` };
}

export const taxi = {
  /** Ask for the taxi (no charge yet). Refused if the player clearly cannot pay. */
  request(s: TaxiTripState, w: TaxiWallet): TaxiTripState {
    if (s.phase !== 'quoted') return s;
    if (w.balance() < s.quote.fare) return msg(s, 'failed', `You need ₦${s.quote.fare.toLocaleString()} for this taxi. Your balance is ₦${w.balance().toLocaleString()}.`);
    return msg(s, 'requested', `Your taxi is on its way (about ${s.quote.pickupMinutes} min).`);
  },
  /** Get in: the fare is charged now, once. */
  board(s: TaxiTripState, w: TaxiWallet): TaxiTripState {
    if (s.phase !== 'requested') return s;
    const r = w.chargeOnce(`taxi:${s.id}`, s.quote.fare, `Taxi to ${s.destination.label}`);
    if (!r.ok) return msg(s, 'failed', r.message);
    return msg(s, 'boarded', `Paid ₦${s.quote.fare.toLocaleString()}. Heading to ${s.destination.label}.`, { paid: s.quote.fare });
  },
  depart(s: TaxiTripState): TaxiTripState {
    return s.phase === 'boarded' ? msg(s, 'riding', `On the way to ${s.destination.label}.`) : s;
  },
  arrive(s: TaxiTripState): TaxiTripState {
    return s.phase === 'riding' ? msg(s, 'arrived', `You have arrived: ${s.destination.label}.`) : s;
  },
  /** Cancel before boarding: free. After boarding the ride runs to the destination. */
  cancel(s: TaxiTripState): TaxiTripState {
    return s.phase === 'quoted' || s.phase === 'requested' ? msg(s, 'cancelled', 'Taxi cancelled. You were not charged.') : s;
  },
  /** The ride cannot be completed: refund the fare, once. */
  abort(s: TaxiTripState, w: TaxiWallet, reason: string): TaxiTripState {
    if (s.phase !== 'boarded' && s.phase !== 'riding') return s;
    if (s.paid > 0) w.refund(`taxi:${s.id}:refund`, s.paid, `Refund: taxi to ${s.destination.label}`);
    return msg(s, 'refunded', `${reason} Your ₦${s.paid.toLocaleString()} fare was refunded.`, { paid: 0 });
  },
};
