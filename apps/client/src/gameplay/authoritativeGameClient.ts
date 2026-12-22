import type { DeliveryJobAttempt, WalletTransaction, HomeState } from '@naija-life/shared';
import { useSyncExternalStore } from 'react';
import { activeLocationId } from '../world/activeLocation';

export interface WorldCheckpoint {
  version: 1;
  revision: number;
  savedAt: number;
  location: string;
  occupied: string | null;
  streetCars: Record<string,{districtId:'abuja-estate'|'wuse-2'; x:number; z:number; yaw:number}>;
  seat: 'driver' | 'front_passenger' | null;
  player: {x:number; z:number; yaw:number};
}

export interface AuthoritativeAccount {
  age?: number;
  location?: string;
  state?: string;
  emailVerified?: boolean;
  id: string;
  email: string;
  displayName: string;
  wallet: number;
  inventory: Record<string, number>;
  wardrobe?: { owned: string[]; selected: string | null };
  profile?: { skinTone: string | null; clothColor: string | null; accessories: { fila: boolean; shades: boolean; chain: boolean }; pillar: string; clout: number; streetHeat: number };
  home: HomeState & { guests?: Record<string, { canEnter: boolean }> };
  jobs: DeliveryJobAttempt[];
}

type ApiResult<T> = { ok: true } & T | ({ ok: false; error: string; message: string } & Partial<T>);
type AcceptedPose = { x: number; z: number; districtId: string; yaw?: number };
type PositionResult = ApiResult<{ acceptedPosition: AcceptedPose; suspicious?: boolean }>;

/** Thin transport for the server-owned gameplay state. It never invents balances or rewards. */
export class AuthoritativeGameClient {
  private static readonly tokenKeys = ['naija-life.auth-token', 'naija-life-3d.account-session'] as const;
  private token: string | null = (() => {
    try {
      for (const key of AuthoritativeGameClient.tokenKeys) {
        const token = sessionStorage.getItem(key);
        if (token) return token;
      }
    } catch { /* storage blocked */ }
    return null;
  })();
  private listeners = new Set<() => void>();
  constructor(private readonly baseUrl = import.meta.env.VITE_GAME_API_URL ?? '') {}

  get authenticated() { return this.token !== null; }
  setToken(token: string | null) {
    this.token = token;
    try {
      for (const key of AuthoritativeGameClient.tokenKeys) {
        if (token) sessionStorage.setItem(key, token);
        else sessionStorage.removeItem(key);
      }
    } catch { /* storage blocked */ }
    this.listeners.forEach((listener) => listener());
  }
  subscribe(listener: () => void) { this.listeners.add(listener); return () => this.listeners.delete(listener); }
  getToken() { return this.token; }
  startPositionSync(getPosition: () => { x: number; z: number; yaw?: number } | null, intervalMs = 1000, getContext: () => { districtId: string; vehicleId?: string | null } = () => ({ districtId: activeLocationId() }), onReconciled: (position: AcceptedPose) => void = () => {}) {
    let stopped = false;
    let inFlight = false;
    const tick = async () => {
      if (stopped || inFlight || !this.authenticated) return;
      const position = getPosition();
      if (!position || !Number.isFinite(position.x) || !Number.isFinite(position.z)) return;
      const token = this.token;
      inFlight = true;
      try {
        const context = getContext();
        const result = await this.updatePosition(position.x, position.z, context.districtId, context.vehicleId ?? null, position.yaw);
        if (!stopped && token === this.token && !result.ok && result.acceptedPosition) onReconciled(result.acceptedPosition);
        if (!result.ok) console.warn('Position sync rejected', result.error);
      } catch { console.warn('Position sync unavailable'); }
      finally { inFlight = false; }
    };
    void tick();
    const timer = setInterval(() => { void tick(); }, intervalMs);
    return () => { stopped = true; clearInterval(timer); };
  }

  taxiQuote(destination: {area:string; x:number; z:number},key = crypto.randomUUID()) {
    return this.request<{rideId:string;quote:{fare:number; minutes:number; routeM:number}}>('/v1/taxi/quote',
      {method:'POST',headers:{'Idempotency-Key':key},body:JSON.stringify(destination)});
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<ApiResult<T>> {
    const headers = new Headers(init.headers);
    headers.set('content-type', 'application/json');
    const sessionToken = this.token;
    if (sessionToken) headers.set('authorization', `Bearer ${sessionToken}`);
    const response = await fetch(`${this.baseUrl}${path}`, { ...init, headers });
    const value = await response.json() as ApiResult<T>;
    if (response.status === 401 && !value.ok && value.error === 'unauthenticated' && sessionToken === this.token) this.setToken(null);
    if (!response.ok && value.ok) throw new Error(`Game API returned ${response.status}`);
    return value;
  }

  async register(email: string, password: string, displayName: string) { const result = await this.request<{ token: string; account: AuthoritativeAccount }>('/v1/accounts/register', { method: 'POST', body: JSON.stringify({ email, password, displayName }) }); if (result.ok) this.setToken(result.token); return result; }
  async login(email: string, password: string) { const result = await this.request<{ token: string; account: AuthoritativeAccount }>('/v1/accounts/login', { method: 'POST', body: JSON.stringify({ email, password }) }); if (result.ok) this.setToken(result.token); return result; }
  async logout() { try { return await this.request<{ message: string }>('/v1/accounts/logout', { method: 'POST', body: '{}' }); } finally { this.setToken(null); } }
  verifyEmail(token: string) { return this.request<{ emailVerified: boolean }>('/v1/accounts/verify-email', { method: 'POST', body: JSON.stringify({ token }) }); }
  requestPasswordRecovery(email: string) { return this.request<{ message: string; debugToken?: string }>('/v1/accounts/password-recovery', { method: 'POST', body: JSON.stringify({ email }) }); }
  resetPassword(token: string, password: string) { return this.request<{ message: string }>('/v1/accounts/password-reset', { method: 'POST', body: JSON.stringify({ token, password }) }); }
  deleteAccount(password: string) { return this.request<{ message: string }>('/v1/accounts', { method: 'DELETE', body: JSON.stringify({ password }) }).then((result) => { if (result.ok) this.setToken(null); return result; }); }
  updateAccount(details: Pick<Partial<AuthoritativeAccount>, 'displayName' | 'age' | 'location' | 'state'>) {
    return this.request<{ account: AuthoritativeAccount }>('/v1/accounts/profile', { method: 'POST', body: JSON.stringify(details) });
  }
  requestDeletedRecovery(email: string) {
    return this.request<{ message: string }>('/v1/accounts/recover-deleted/request', { method: 'POST', body: JSON.stringify({ email }) });
  }
  recoverDeleted(token: string) {
    return this.request<{ message: string }>('/v1/accounts/recover-deleted', { method: 'POST', body: JSON.stringify({ token }) });
  }
  session() { return this.request<{ account: AuthoritativeAccount }>('/v1/session'); }
  profile() { return this.request<{ profile: AuthoritativeAccount['profile'] }>('/v1/profile'); }
  setAppearance(skinTone: string | null | undefined, clothColor: string | null | undefined, key = crypto.randomUUID()) { return this.request<{ profile: AuthoritativeAccount['profile'] }>('/v1/profile/appearance', { method: 'POST', headers: { 'Idempotency-Key': key }, body: JSON.stringify({ skinTone, clothColor }) }); }
  setAccessory(kind: 'fila' | 'shades' | 'chain', equipped: boolean, key = crypto.randomUUID()) { return this.request<{ profile: AuthoritativeAccount['profile'] }>('/v1/profile/accessory', { method: 'POST', headers: { 'Idempotency-Key': key }, body: JSON.stringify({ kind, equipped }) }); }
  setPillar(pillar: string, key = crypto.randomUUID()) { return this.request<{ profile: AuthoritativeAccount['profile'] }>('/v1/profile/pillar', { method: 'POST', headers: { 'Idempotency-Key': key }, body: JSON.stringify({ pillar }) }); }
  checkpoint() {
    return this.request<{checkpoint:WorldCheckpoint; account:AuthoritativeAccount; transactions:WalletTransaction[];
      dineIn: import('@naija-life/shared').DineInOrder | null}>('/v1/checkpoint');
  }
  saveCheckpoint(revision: number, resume = false, key = crypto.randomUUID()) {
    return this.request<{checkpoint:WorldCheckpoint; taxiRefund?:{balance:number;transaction:WalletTransaction}}>('/v1/checkpoint', {method:'POST',
      headers:{'Idempotency-Key':key},body:JSON.stringify({version:1,revision,resume})});
  }
  updatePosition(x: number, z: number, districtId = activeLocationId(), vehicleId: string | null = null, yaw?: number): Promise<PositionResult> { return this.request<{ acceptedPosition: { x: number; z: number; districtId: string }; suspicious?: boolean }>('/v1/position', { method: 'POST', body: JSON.stringify({ x, z, districtId, yaw, ...(vehicleId ? { vehicleId } : {}) }) }); }
  prepareDistrictTransition(toDistrict: string, fromDistrict = activeLocationId()) { return this.request<{ fromDistrict: string; toDistrict: string }>('/v1/position/transition', { method: 'POST', body: JSON.stringify({ fromDistrict, toDistrict }) }); }
  authorizeVehicle(action: 'enter' | 'exit', vehicleId: string, x?: number, z?: number, districtId = activeLocationId(), seat = 'driver', key = crypto.randomUUID()) { return this.request<{ vehicleId: string }>('/v1/vehicles/occupancy', { method: 'POST', headers: {'Idempotency-Key':key}, body: JSON.stringify({ action, vehicleId, seat, x, z, districtId }) }); }
  wallet() { return this.request<{ balance: number; transactions: WalletTransaction[] }>('/v1/wallet'); }
  transfer(recipientId: string, amount: number, key = crypto.randomUUID()) { return this.request<{ transactionId: string; balance: number }>('/v1/wallet/transfer', { method: 'POST', headers: { 'Idempotency-Key': key }, body: JSON.stringify({ recipientId, recipientName: recipientId, amount }) }); }
  inventory() { return this.request<{ inventory: Record<string, number> }>('/v1/inventory'); }
  checkout(lines: Array<{ itemId: string; quantity: number }>, key = crypto.randomUUID()) { return this.request<{ receipt: import('@naija-life/shared').OrderReceipt }>('/v1/shops/mama-chidi/checkout', { method: 'POST', headers: { 'Idempotency-Key': key }, body: JSON.stringify({ lines }) }); }
  restaurantOrder(fulfilment: 'takeaway' | 'dine_in', lines: Array<{ itemId: string; quantity: number }>, key: string = crypto.randomUUID()) { return this.request<{ receipt: import('@naija-life/shared').OrderReceipt; inventory: Record<string, number>; dineIn?: import('@naija-life/shared').DineInOrder }>('/v1/restaurants/iya-bisi/orders', { method: 'POST', headers: { 'Idempotency-Key': key }, body: JSON.stringify({ fulfilment, lines }) }); }
  eatRestaurant(orderId: string, itemId: string, key = crypto.randomUUID()) { return this.request<{ itemId: string; left: number; finished: boolean }>(`/v1/restaurants/dine-in/${encodeURIComponent(orderId)}/eat`, { method: 'POST', headers: { 'Idempotency-Key': key }, body: JSON.stringify({ itemId }) }); }
  packRestaurant(orderId: string, key = crypto.randomUUID()) { return this.request<{ packed: boolean; inventory: Record<string, number> }>(`/v1/restaurants/dine-in/${encodeURIComponent(orderId)}/pack`, { method: 'POST', headers: { 'Idempotency-Key': key }, body: '{}' }); }
  consume(itemId: string, key = crypto.randomUUID()) { return this.request<{ itemId: string; left: number }>(`/v1/inventory/${encodeURIComponent(itemId)}/consume`, { method: 'POST', headers: { 'Idempotency-Key': key }, body: '{}' }); }
  home() { return this.request<{ home: HomeState }>('/v1/home'); }
  setHomeLights(on: boolean, key = crypto.randomUUID()) { return this.request<{ lightsOn: boolean }>('/v1/home/lights', { method: 'POST', headers: { 'Idempotency-Key': key }, body: JSON.stringify({ on }) }); }
  buyOutfit(outfitId: string, key = crypto.randomUUID()) { return this.request<{ outfitId: string; price: number; balance: number; wardrobe: { owned: string[]; selected: string | null } }>('/v1/wardrobe/buy', { method: 'POST', headers: { 'Idempotency-Key': key }, body: JSON.stringify({ outfitId }) }); }
  selectOutfit(outfitId: string) { return this.request<{ wardrobe: { owned: string[]; selected: string | null } }>('/v1/wardrobe/select', { method: 'POST', body: JSON.stringify({ outfitId }) }); }
  setHomeGuestPermission(guestId: string, canEnter: boolean) { return this.request<{ guestId: string; canEnter: boolean }>(`/v1/home/guests/${encodeURIComponent(guestId)}`, { method: 'POST', body: JSON.stringify({ canEnter }) }); }
  moveHomeStorage(action: 'deposit' | 'withdraw', itemId: string, quantity: number, key = crypto.randomUUID()) { return this.request<{ itemId: string; carried: number; stored: number; inventory: Record<string, number>; storage: Record<string, number> }>(`/v1/home/storage/${action}`, { method: 'POST', headers: { 'Idempotency-Key': key }, body: JSON.stringify({ itemId, quantity }) }); }
  jobs() { return this.request<{ jobs: DeliveryJobAttempt[] }>('/v1/jobs'); }
  acceptJob(jobId: string, key = crypto.randomUUID()) { return this.request<{ job: DeliveryJobAttempt }>('/v1/jobs/' + encodeURIComponent(jobId) + '/accept', { method: 'POST', headers: { 'Idempotency-Key': key } }); }
  jobAction(attemptId: string, action: 'collect' | 'deliver' | 'cancel', key = crypto.randomUUID()) { return this.request<{ job: DeliveryJobAttempt; balance: number }>(`/v1/jobs/attempts/${encodeURIComponent(attemptId)}/${action}`, { method: 'POST', headers: { 'Idempotency-Key': key } }); }
  careers() { return this.request<{ careers: Array<{ id: string; title: string; salary: number; qualificationXp: number }>; employment: unknown; progression: { careerXp: number; reputation: number } }>('/v1/careers'); }
  applyCareer(career: string, key = crypto.randomUUID()) { return this.request<{ employment: unknown }>('/v1/employment/apply', { method: 'POST', headers: { 'Idempotency-Key': key }, body: JSON.stringify({ career }) }); }
  collectSalary(key = crypto.randomUUID()) { return this.request<{ balance: number; employment: unknown }>('/v1/employment/collect-salary', { method: 'POST', headers: { 'Idempotency-Key': key }, body: '{}' }); }
  ownership() { return this.request<{ ownership: unknown[]; catalog: unknown[] }>('/v1/ownership'); }
  purchaseOwnership(itemId: string, key = crypto.randomUUID()) { return this.request<{ ownership: unknown; balance: number }>('/v1/ownership/purchase', { method: 'POST', headers: { 'Idempotency-Key': key }, body: JSON.stringify({ itemId }) }); }
  missions() { return this.request<{ missions: unknown[]; progression: { careerXp: number; reputation: number } }>('/v1/missions'); }
  acceptMission(missionId: string, key = crypto.randomUUID()) { return this.request<{ job: unknown; mission: unknown }>(`/v1/missions/${encodeURIComponent(missionId)}/accept`, { method: 'POST', headers: { 'Idempotency-Key': key }, body: '{}' }); }
  advanceMission(attemptId: string, x: number, z: number, districtId: string, key = crypto.randomUUID()) { return this.request<{ job: unknown; completed: boolean; balance: number }>(`/v1/missions/attempts/${encodeURIComponent(attemptId)}/advance`, { method: 'POST', headers: { 'Idempotency-Key': key }, body: JSON.stringify({ x, z, districtId }) }); }
}

export const authoritativeGameClient = new AuthoritativeGameClient();
export const useAuthoritativeSession = () => useSyncExternalStore(authoritativeGameClient.subscribe.bind(authoritativeGameClient), () => authoritativeGameClient.getToken(), () => null);
