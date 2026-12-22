import React, { useState } from 'react';
import { ALL_ITEMS, economy, housingOf, neighboursOf, storageCapacity, storageCount, storedItems, useEconomy } from '../../gameplay/demoEconomy';
import { HOMES, HOME_IDS, neighbourDef, type HomeId, type Tenure } from '../../gameplay/housing';
import { useSky } from '../../engine/sky/sky';
import { PENDING_ACTIVITIES } from '../../world/buildings/starterHome';
import { roomName } from '../HousingNotices';

/**
 * Homes: where you live, the homes you rent or own, the ones on the market, what is stored in each, and your
 * neighbours. Everything here is the saved game (gameplay/housing.ts, demoEconomy.ts).
 */
const WHERE: Record<HomeId, string> = {
  slum_room: 'In the rooms west of the start point: walk ahead along the lane about 12 m. It is the zinc room on your right with a 7 painted by the door.',
  no12: 'The cream bungalow by the start point, with the No. 12 plaque by its door. The 🏠 icon marks it on the minimap.',
};
const naira = (n: number) => `₦${n.toLocaleString()}`;

export const HomeApp: React.FC = () => {
  const econ = useEconomy();
  const { day } = useSky();
  const housing = housingOf(econ);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);

  const card: React.CSSProperties = { background: 'rgba(255,255,255,0.05)', borderRadius: 10, padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: 4 };
  const label: React.CSSProperties = { fontSize: '0.64rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' };
  const row: React.CSSProperties = { display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 };
  const btn: React.CSSProperties = { minHeight: 40, fontSize: '0.74rem', padding: '6px 10px', flex: '1 1 auto' };
  const say = (ok: boolean, text: string) => { setMsg({ ok, text }); setConfirm(null); };

  const take = (id: HomeId, tenure: Tenure) => {
    const r = economy.takeHome(id, tenure, day);
    say(r.ok, r.ok ? (tenure === 'own' ? `🔑 ${HOMES[id].name} is yours. Paid ${naira(HOMES[id].price)}.` : `🔑 You rent ${HOMES[id].name}. First week paid (${naira(HOMES[id].weeklyRent)}).`) : r.message);
  };
  const payNow = (id: HomeId) => {
    const r = economy.payRent(id, day);
    if (!r.ok) return say(false, r.message);
    const paid = r.value.some((e) => e.kind === 'paid' && e.homeId === id);
    say(paid, paid ? `Rent paid for ${HOMES[id].name}.` : `Not enough money for the rent (${naira(HOMES[id].weeklyRent)}).`);
  };
  const living = housing.livingIn ? HOMES[housing.livingIn] : null;
  const market = HOME_IDS.filter((id) => !housing.tenancies.some((t) => t.homeId === id && t.tenure === 'own'));
  const neighbours = neighboursOf(econ).list;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', color: '#fff', fontSize: '0.78rem', gap: 8, overflowY: 'auto' }} data-testid="homes-app">
      <div>
        <h3 style={{ fontSize: '1rem', fontWeight: 700, color: '#00d67d' }}>Homes</h3>
        <p style={{ fontSize: '0.66rem', color: '#94a3b8' }}>Game day {day} · rent is paid each game week from your wallet · saved with your game</p>
      </div>
      {msg && <div className={msg.ok ? 'shop-receipt' : 'shop-error'} role="status">{msg.text}</div>}

      <div style={card}>
        <span style={label}>Where you live</span>
        {living && housing.livingIn ? (
          <>
            <strong>{living.name} · {living.address}</strong>
            <span style={{ color: '#cbd5e1' }}>{WHERE[housing.livingIn]}</span>
          </>
        ) : (
          <span style={{ color: '#fca5a5' }}>You have no home. Rent the zinc room for {naira(HOMES.slum_room.weeklyRent)} a week below.</span>
        )}
      </div>

      {housing.tenancies.map((t) => {
        const h = HOMES[t.homeId], due = t.paidThrough + 1, kept = storedItems(econ, t.homeId);
        const stored = ALL_ITEMS.filter((i) => (kept[i.id] ?? 0) > 0);
        return (
          <div key={t.homeId} style={card} data-testid={`home-held-${t.homeId}`}>
            <span style={label}>{t.tenure === 'own' ? 'You own' : 'You rent'}</span>
            <strong>{h.name}</strong>
            {t.tenure === 'own' ? (
              <span>✓ Yours: no rent to pay</span>
            ) : t.since === 0 ? (
              <span>First week free from your first day here, then {naira(h.weeklyRent)} a week</span>
            ) : t.overdueSince !== null ? (
              <span style={{ color: '#fca5a5' }}>⚠️ {naira(h.weeklyRent)} overdue since day {t.overdueSince}. Pay by day {t.overdueSince + 3} or you will be moved out.</span>
            ) : (
              <span>Paid up to day {t.paidThrough} · next {naira(h.weeklyRent)} on day {due}</span>
            )}
            <span style={{ color: 'var(--color-text-muted)' }}>
              {t.homeId === 'slum_room' ? 'Trunk' : 'Cupboard'}: {storageCount(econ, t.homeId)} / {storageCapacity(econ, t.homeId)}
              {stored.length > 0 && ` · ${stored.map((i) => `${i.emoji} ${kept[i.id]}`).join('  ')}`}
            </span>
            <div style={row}>
              {housing.livingIn !== t.homeId && <button type="button" className="btn-secondary" style={btn} onClick={() => { const r = economy.liveIn(t.homeId); say(r.ok, r.ok ? `You now live in ${h.name}.` : r.message); }}>🏠 Live here</button>}
              {t.tenure === 'rent' && day > t.paidThrough && t.since !== 0 && <button type="button" className="btn-primary" style={btn} onClick={() => payNow(t.homeId)}>💵 Pay rent {naira(h.weeklyRent)}</button>}
              {t.tenure === 'rent' && <button type="button" className="btn-secondary" style={btn} onClick={() => take(t.homeId, 'own')}>💰 Buy it {naira(h.price)}</button>}
              {confirm === t.homeId ? (
                <button type="button" className="btn-danger" style={btn} onClick={() => { const r = economy.moveOut(t.homeId); say(r.ok, r.ok ? `You moved out of ${h.name}. What was stored there is in your Bag.` : r.message); }}>Confirm: move out</button>
              ) : (
                <button type="button" className="btn-secondary" style={btn} onClick={() => setConfirm(t.homeId)}>🚪 Move out</button>
              )}
            </div>
          </div>
        );
      })}

      <div style={card}>
        <span style={label}>On the market · New Dawn</span>
        {market.filter((id) => !housing.tenancies.some((t) => t.homeId === id)).map((id) => {
          const h = HOMES[id];
          return (
            <div key={id} style={{ borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: 6, display: 'flex', flexDirection: 'column', gap: 2 }} data-testid={`home-market-${id}`}>
              <strong>{h.name} · {h.address}</strong>
              <span style={{ color: '#cbd5e1' }}>{h.blurb}</span>
              <span>Rent {naira(h.weeklyRent)} a week · Buy {naira(h.price)}</span>
              <div style={row}>
                <button type="button" className="btn-primary" style={btn} disabled={econ.balance < h.weeklyRent} onClick={() => take(id, 'rent')}>🔑 Rent</button>
                <button type="button" className="btn-secondary" style={btn} disabled={econ.balance < h.price} onClick={() => take(id, 'own')}>💰 Buy</button>
              </div>
            </div>
          );
        })}
        {market.every((id) => housing.tenancies.some((t) => t.homeId === id)) && <span style={{ color: 'var(--color-text-muted)' }}>You hold every home on the market.</span>}
        <span style={{ color: 'var(--color-text-muted)' }}>Your wallet: {naira(econ.balance)}</span>
      </div>

      <div style={card}>
        <span style={label}>Neighbours · {neighbours.filter((n) => n.answer === 'friend').length} friends</span>
        {neighbours.length === 0 && <span style={{ color: 'var(--color-text-muted)' }}>Nobody has moved in next door yet. You will get a message when someone does.</span>}
        {neighbours.map((n) => {
          const d = neighbourDef(n.id);
          if (!d) return null;
          return (
            <div key={n.id} style={{ display: 'flex', alignItems: 'center', gap: 6, justifyContent: 'space-between' }}>
              <span><strong>{d.name}</strong> · {roomName(n.room)} · {d.tenure === 'own' ? '💰 bought' : '🔑 rents'}</span>
              {n.answer === 'friend' ? <span style={{ color: '#00d67d' }}>🤝 Friends</span>
                : <button type="button" className="btn-secondary" style={{ minHeight: 36, fontSize: '0.72rem' }} onClick={() => economy.answerNeighbour(n.id, 'friend')}>Be friends</button>}
            </div>
          );
        })}
      </div>

      {PENDING_ACTIVITIES.length > 0 && <div style={card}>
        <span style={label}>Not available yet</span>
        {PENDING_ACTIVITIES.map((a) => (
          <span key={a.id} style={{ color: 'var(--color-text-muted)' }}>
            {a.label}: pending ({a.reason})
          </span>
        ))}
      </div>}
      <div style={card}>
        <span style={label}>At home</span>
        <span style={{ color: '#cbd5e1' }}>Sit on the chair or sofa, lie on the bed. At night (19:00 to 05:00), lie on your own bed and choose Sleep till morning: you wake at 06:30, rested.</span>
      </div>
    </div>
  );
};
