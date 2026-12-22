import React, { useMemo, useRef, useState } from 'react';
import type { NextStep } from './nextStep';
import { useSky } from '../../engine/sky/sky';
import { skyIcon } from '../SkyChip';

export interface PhoneAppEntry { id: string; name: string; icon: string; color: string; badge?: string }

const APPS_PER_PAGE = 12;

/**
 * Phone home: a Today page (clock, where you are, the story's next step, app search), then swipeable pages of
 * apps with page dots. Layout after the owner's 16 Dec reference; our own dark-glass look, names and icons.
 */
export const PhoneHome: React.FC<{ apps: PhoneAppEntry[]; place: string; step: NextStep; onOpen: (id: string) => void }> = ({ apps, place, step, onOpen }) => {
  // the phone lives in the game: it shows the game's clock, the one the sun follows
  const now = useSky();
  const pager = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(0);
  const [query, setQuery] = useState('');
  const pages = useMemo(() => {
    const out: PhoneAppEntry[][] = [];
    for (let i = 0; i < apps.length; i += APPS_PER_PAGE) out.push(apps.slice(i, i + APPS_PER_PAGE));
    return out;
  }, [apps]);
  const found = query.trim() ? apps.filter((a) => a.name.toLowerCase().includes(query.trim().toLowerCase())) : [];

  const goTo = (i: number) => {
    const el = pager.current;
    if (el) el.scrollTo({ left: i * el.clientWidth, behavior: 'smooth' });
  };
  const onScroll = () => {
    const el = pager.current;
    if (el && el.clientWidth) setPage(Math.round(el.scrollLeft / el.clientWidth));
  };

  return (
    <div className="phone-home">
      <div className="phone-pager" ref={pager} onScroll={onScroll} data-testid="phone-pager">
        <section className="phone-page phone-today" aria-label="Today">
          <div className="phone-time" data-testid="phone-time">{now.time}</div>
          <div className="phone-date">Day {now.day} · {skyIcon(now.weather, now.hour)} {now.name} · {place}</div>
          <div className="phone-step" data-testid="phone-next-step">
            <div className="phone-step-icon" aria-hidden>{step.icon}</div>
            <div className="phone-step-text">
              <div className="ds-kicker">{step.kicker}</div>
              <div className="phone-step-title">{step.title}</div>
              <div className="phone-step-body">{step.body}</div>
            </div>
            <button type="button" className="ds-btn ds-btn-primary phone-step-btn" onClick={() => onOpen(step.app)}>{step.action}</button>
          </div>
          <label className="phone-search">
            <span aria-hidden>🔍</span>
            <input type="search" placeholder="Search apps" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search apps" />
          </label>
          {query.trim() && (
            <div className="ds-list phone-search-results" role="list">
              {found.length === 0 && <div className="ds-empty">No app called “{query.trim()}”.</div>}
              {found.map((a) => (
                <button key={a.id} type="button" role="listitem" className="ds-row" onClick={() => onOpen(a.id)}>
                  <span className="ds-row-icon" style={{ background: a.color }}>{a.icon}</span>
                  <span className="ds-row-title">{a.name}</span>
                  <span className="ds-row-trail" aria-hidden>›</span>
                </button>
              ))}
            </div>
          )}
          {!query.trim() && (
            <button type="button" className="phone-swipe-hint" onClick={() => goTo(1)}>Swipe for your apps ›</button>
          )}
        </section>
        {pages.map((list, i) => (
          <section key={i} className="phone-page" aria-label={`Apps, page ${i + 1} of ${pages.length}`}>
            <div className="phone-grid">
              {list.map((app) => (
                <button key={app.id} type="button" onClick={() => onOpen(app.id)} className="phone-app" aria-label={app.badge ? `${app.name}, ${app.badge}` : app.name}>
                  <div className="phone-app-icon" style={{ ['--app' as string]: app.color } as React.CSSProperties}>{app.icon}</div>
                  {app.badge && <span className="phone-app-badge">{app.badge}</span>}
                  <span className="phone-app-name">{app.name}</span>
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
      <div className="phone-dots" role="tablist" aria-label="Phone pages">
        {[0, ...pages.map((_, i) => i + 1)].map((i) => (
          <button key={i} type="button" role="tab" aria-selected={page === i} aria-label={i === 0 ? 'Today' : `Apps page ${i}`} className={`phone-dot${page === i ? ' on' : ''}`} onClick={() => goTo(i)} />
        ))}
      </div>
    </div>
  );
};
