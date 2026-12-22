import React, { useCallback, useEffect, useRef, useState } from 'react';
import { tapProps } from './touchTap';
import { localPlayerMotion } from '../engine/playerMotion';
import { DELIVERY_JOB, activeDineIn, basketCount, basketTotal, economy, jobObjective, useEconomy } from '../gameplay/demoEconomy';
import { Interactable, OpenPanel, nearbyInteractables } from '../gameplay/interactions';
import { worldToStreet } from '../world/streetlife/layout';
import { isInside } from '../world/buildings/enterable';
import { MAMA_CHIDI } from '../world/buildings/mamaChidi';
import { RESTAURANT } from '../world/buildings/restaurant';
import { authoritativeGameClient } from '../gameplay/authoritativeGameClient';

interface Props {
  playerX: number;
  playerZ: number;
  /** False while any menu/panel is open: no prompts, keys ignored. */
  enabled: boolean;
  onOpenPanel: (panel: OpenPanel) => void;
}

const KEYS = ['E', 'F'] as const;

const dist = (x: number, z: number, p: { s: number; u: number }) => {
  const st = worldToStreet(x, z);
  return Math.hypot(st.s - p.s, st.u - p.u);
};

/**
 * Contextual interactions from the registry (E = first, F = second; touch buttons
 * on phones) plus feedback toasts. Also returns an unpaid basket to the shelves
 * when the player walks out of the shop.
 */
export const InteractionPrompt: React.FC<Props> = ({ playerX, playerZ, enabled, onOpenPanel }) => {
  const econ = useEconomy();
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const busy = useRef(false);

  const show = useCallback((ok: boolean, text: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ ok, text });
    toastTimer.current = setTimeout(() => setToast(null), 4500);
  }, []);
  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    []
  );

  // Leaving the shop with an unpaid basket puts the items back (nothing is charged).
  const { s, u } = worldToStreet(playerX, playerZ);
  const inside = isInside(MAMA_CHIDI, s, u, 0.1);
  const wasInside = useRef(inside);
  useEffect(() => {
    if (wasInside.current && !inside && basketCount(economy.get()) > 0) {
      economy.clearBasket();
      show(true, 'You left the shop: basket items were put back. Nothing was paid.');
    }
    wasInside.current = inside;
  }, [inside, show]);

  // Leaving the restaurant mid-meal packs the uneaten dine-in food into the Bag.
  const inRestaurant = isInside(RESTAURANT, s, u, 0.1);
  const wasInRestaurant = useRef(inRestaurant);
  useEffect(() => {
    if (wasInRestaurant.current && !inRestaurant) {
      const order = activeDineIn(economy.get());
      if (order) void (async () => {
        if (authoritativeGameClient.authenticated) {
          const result = await authoritativeGameClient.packRestaurant(order.orderId);
          if (result.ok) {
            const packed = Object.values(order.remaining).reduce((sum, count) => sum + count, 0);
            economy.applyServerPackedRestaurant(order.orderId);
            economy.applyServerInventoryHome(result.inventory, economy.get().home.storage);
            if (packed > 0) show(true, `You left ${RESTAURANT.name}: ${packed} uneaten portion${packed === 1 ? ' was' : 's were'} packed into your Bag.`);
          }
        } else {
          const r = economy.packLeftovers();
          if (r.ok && r.value > 0) show(true, `You left ${RESTAURANT.name}: ${r.value} uneaten portion${r.value === 1 ? ' was' : 's were'} packed into your Bag.`);
        }
      })();
    }
    wasInRestaurant.current = inRestaurant;
  }, [inRestaurant, show]);

  const list: Interactable[] = enabled ? nearbyInteractables(playerX, playerZ, econ).slice(0, KEYS.length) : [];

  const latest = useRef({ list, playerX, playerZ, enabled });
  latest.current = { list, playerX, playerZ, enabled };
  useEffect(() => {
    if (!authoritativeGameClient.authenticated) return undefined;
    return authoritativeGameClient.startPositionSync(() => ({ x: latest.current.playerX, z: latest.current.playerZ }));
  }, []);

  const run = useCallback(
    async (i: Interactable) => {
      if (busy.current) return; // one action at a time (double taps, key repeat)
      busy.current = true;
      // Validate against the live position, not the ≤10 Hz HUD snapshot: a player who has just
      // walked up to a door could otherwise be judged out of reach.
      const { x, z } = localPlayerMotion.position;
      try {
        const outcome = await i.run(x, z);
        if (outcome.toast) show(outcome.toast.ok, outcome.toast.text);
        if (outcome.open) onOpenPanel(outcome.open);
      } finally {
        setTimeout(() => (busy.current = false), 250);
      }
    },
    [onOpenPanel, show]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      const { list: current, enabled: on } = latest.current;
      if (!on) return;
      const idx = KEYS.indexOf(e.key.toUpperCase() as (typeof KEYS)[number]);
      if (idx >= 0 && current[idx]) run(current[idx]);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [run]);

  return (
    <>
      {list.length > 0 && (
        <div className="interact-dock ui-interactive">
          {list.map((i, idx) => (
            <button key={i.id} type="button" data-testid={`interact-${i.id}`} className={`interact-btn ${idx > 0 ? 'secondary' : ''}`} {...tapProps(() => run(i))}>
              <kbd className="desktop-only">{KEYS[idx]}</kbd> {i.icon} {i.label(econ)}
            </button>
          ))}
        </div>
      )}
      {toast && (
        <div className={`gameplay-toast ${toast.ok ? 'ok' : 'err'}`} role="status">
          {toast.text}
        </div>
      )}
    </>
  );
};

/** Active delivery: next action and live distance (separate from the test route). */
export const JobTracker: React.FC<{ playerX: number; playerZ: number; onOpenJobs: () => void }> = ({ playerX, playerZ, onOpenJobs }) => {
  const econ = useEconomy();
  const objective = jobObjective(econ);
  const state = econ.job?.state ?? 'available';
  if (state === 'delivered') {
    return (
      <button type="button" className="glass-panel hud-job" onClick={onOpenJobs} aria-live="polite">
        <span className="hud-job-head">✅ DELIVERY COMPLETE · ₦{DELIVERY_JOB.wage.toLocaleString()} PAID</span>
        <span>Open Jobs to see your next operation.</span>
      </button>
    );
  }
  if (!objective) {
    return (
      <button type="button" className="glass-panel hud-job" onClick={onOpenJobs} aria-live="polite">
        <span className="hud-job-head">📦 STARTER JOB · ₦{DELIVERY_JOB.wage.toLocaleString()}</span>
        <span>Accept a parcel run and complete your first paid session.</span>
        <span className="hud-job-dist">Tap to open Jobs</span>
      </button>
    );
  }
  const d = objective.target ? dist(playerX, playerZ, objective.target) : null;
  return (
    <button type="button" className="glass-panel hud-job" onClick={onOpenJobs} aria-live="polite">
      <span className="hud-job-head">📦 DELIVERY · ₦{DELIVERY_JOB.wage.toLocaleString()}</span>
      <span>{objective.text}</span>
      {d !== null && <span className="hud-job-dist">{d <= DELIVERY_JOB.interactRadius ? 'Here — press E / tap the button' : `${d.toFixed(0)} m away`}</span>}
    </button>
  );
};

/** Unpaid basket reminder while shopping. */
export const BasketChip: React.FC = () => {
  const econ = useEconomy();
  const count = basketCount(econ);
  if (count === 0) return null;
  return (
    <div className="glass-panel hud-basket" role="status">
      🧺 Basket: {count} item{count === 1 ? '' : 's'} · ₦{basketTotal(econ).toLocaleString()} <span style={{ color: '#f5a623' }}>unpaid · pay at the counter</span>
    </div>
  );
};
