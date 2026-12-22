/** Loopback-only taxi rehearsal. It neither reads game storage nor controls the game wallet. */
const destination = { area: 'wuse-2', x: -1729.54, z: -1295.53 };

type Motion = {
  vehicleId: string; model: string; revision: string; frame: 'abuja';
  x: number; z: number; yaw: number; speed: number; leg: string;
};
type Ride = { id: string; phase: string; fare: number; motion: Motion | null };
type Estimate = { rideId: string; fare: number; minutes: number; routeM: number };
type Preview = {
  connected: boolean; registered: boolean; busy: boolean; error: string;
  balance: number | null; estimate: Estimate | null; ride: Ride | null;
};

const initial: Preview = {
  connected: false, registered: false, busy: false, error: '',
  balance: null, estimate: null, ride: null,
};
const amount = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
const text = (s: unknown): s is string => typeof s === 'string' && s.length > 0;

function validRide(ride: Ride) {
  const m = ride?.motion;
  return text(ride?.id) && text(ride.phase) && amount(ride.fare) &&
    (m === null || (m && m.frame === 'abuja' && text(m.vehicleId) && text(m.model) &&
      text(m.leg) && text(m.revision) && /^\d+$/.test(m.revision) &&
      [m.x, m.z, m.yaw, m.speed].every(Number.isFinite)));
}

export function createTaxiPreview(request: typeof fetch = fetch, port = 18787) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid local preview port.');
  const base = 'http://127.0.0.1:' + port + '/preview/v1';
  const listeners = new Set<() => void>();
  let state = initial;
  let token = '';
  let quoteKey = '';
  const account = {
    email: 'taxi-' + crypto.randomUUID() + '@test.invalid',
    displayName: 'Taxi Tester', password: crypto.randomUUID(),
  };
  function update(next: Partial<Preview>) {
    state = { ...state, ...next };
    listeners.forEach(listener => listener());
  }

  // Serialize user actions with reads. A late poll must not reinstate a cancelled ride.
  async function run(action: () => Promise<void>) {
    if (state.busy) return;
    update({ busy: true });
    try {
      await action();
      update({ error: '' });
    } catch (error) {
      update({ error: error instanceof Error ? error.message : 'Request failed.' });
    } finally {
      update({ busy: false });
    }
  }

  async function api(path: string, body?: object, key?: string) {
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = 'Bearer ' + token;
    if (key) headers['Idempotency-Key'] = key;
    if (body) headers['Content-Type'] = 'application/json';
    const response = await request(base + path, {
      method: body ? 'POST' : 'GET', body: JSON.stringify(body), headers,
      credentials: 'omit', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(10_000),
    });
    if (response.status === 401 && token) resetSession();
    const data = await response.json();
    if (!response.ok || data?.ok !== true) throw new Error(data?.message || 'Preview server rejected the request.');
    return data;
  }

  function resetSession() {
    token = quoteKey = '';
    update({ ...initial, busy: true, registered: state.registered });
  }

  function accept({ ride, balance }: { ride: Ride | null; balance: number }) {
    if (!amount(balance) || (ride !== null && !validRide(ride))) throw new Error('Invalid ride snapshot.');
    const before = state.ride?.motion;
    if (ride && ride.id === state.ride?.id && before) {
      if (!ride.motion || ride.motion.vehicleId !== before.vehicleId) throw new Error('Vehicle mismatch.');
      if (BigInt(ride.motion.revision) < BigInt(before.revision)) throw new Error('Outdated taxi snapshot.');
    }
    update({ ride, balance, estimate: null });
  }
  async function poll() {
    accept(await api('/taxi/active'));
  }
  return {
    snapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    connect: () => run(async () => {
      if (token) return;
      const result = await api(state.registered ? '/accounts/login' : '/accounts/register', account);
      if (!text(result.token)) throw new Error('Missing test session.');
      token = result.token;
      update({ connected: true, registered: true });
      await poll();
    }),
    disconnect: () => run(async () => {
      if (!token) return;
      try { await api('/accounts/logout', {}); }
      finally { resetSession(); }
    }),
    refresh: () => run(async () => {
      if (token) await poll();
    }),
    quote: () => run(async () => {
      if (!token || state.balance === null || state.ride || state.estimate) return;
      // Retry uncertain delivery with the same key. The destination never changes.
      quoteKey ||= crypto.randomUUID();
      const { rideId, quote } = await api('/taxi/quote', destination, quoteKey);
      if (!text(rideId) || !amount(quote?.fare) || !Number.isFinite(quote.minutes) ||
          !Number.isFinite(quote.routeM) || quote.routeM <= 0) throw new Error('Invalid taxi quote.');
      quoteKey = '';
      update({ estimate: { rideId, fare: quote.fare, minutes: quote.minutes, routeM: quote.routeM } });
    }),
    dispatch: () => run(async () => {
      if (!token || !state.estimate || state.ride) return;
      const { rideId } = state.estimate;
      // If delivery is uncertain, require an active-ride read before further requests.
      update({ estimate: null, balance: null });
      const data = await api('/taxi/dispatch', { rideId });
      if (data.ride?.id !== rideId) throw new Error('Dispatch did not return the requested ride.');
      accept(data);
    }),
    cancel: () => run(async () => {
      if (!token || !state.ride || state.ride.phase === 'paid') return;
      accept(await api('/taxi/cancel', { rideId: state.ride.id }));
    }),
  };
}
