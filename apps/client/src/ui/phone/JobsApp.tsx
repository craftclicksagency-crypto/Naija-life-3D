import React, { useState } from 'react';
import { CAREER_PILLARS, type CareerPillar } from '@naija-life/shared';
import { DELIVERY_JOB, economy, jobObjective, jobState, useEconomy } from '../../gameplay/demoEconomy';
import {
  MISSION_DESTINATIONS,
  RECRUIT_COST,
  missions,
  useMissions,
  type CrewArchetype,
  type CrewMemberRole,
  type MissionObjectiveType,
  type MissionTargetPlaceId,
} from '../../gameplay/missions';
import { activeLocation } from '../../world/activeLocation';
import { localPlayerMotion } from '../../engine/playerMotion';
import { vehicleOccupancy } from '../../gameplay/vehicleOccupancy';
import { authoritativeGameClient, useAuthoritativeSession } from '../../gameplay/authoritativeGameClient';

type JobsTab = 'missions' | 'crew' | 'create';
type FactionFilter = 'all' | 'politician' | 'cartel' | 'mogul' | 'celeb_sec';

const STATE_LABEL: Record<ReturnType<typeof jobState>, { text: string; color: string }> = {
  available: { text: 'Available', color: '#94a3b8' },
  accepted: { text: 'Accepted · collect parcel', color: '#f5a623' },
  collected: { text: 'Parcel collected · deliver it', color: '#f5a623' },
  delivered: { text: 'Delivered · paid', color: '#00d67d' },
  cancelled: { text: 'Cancelled', color: '#f87171' },
};

const CREW_ARCHETYPES: Array<{ id: CrewArchetype; label: string }> = [
  { id: 'government-cabinet', label: 'Government Cabinet' },
  { id: 'drug-cartel', label: 'Drug Cartel' },
  { id: 'business-conglomerate', label: 'Business Conglomerate' },
  { id: 'music-entourage', label: 'Music Entourage' },
  { id: 'tactical-squad', label: 'Tactical Squad' },
];

const MEMBER_ROLES: CrewMemberRole[] = [
  'Driver',
  'Bodyguard',
  'Enforcer',
  'Fixer',
  'Campaign Manager',
  'Cartel Runner',
];

/**
 * Jobs, Faction Missions, Crew & Custom Mission Creator.
 * Retains Mama Chidi Parcel Run at the top of Tab 1 so existing job flows remain intact.
 */
export const JobsApp: React.FC = () => {
  const econ = useEconomy();
  const token = useAuthoritativeSession();
  const mState = useMissions();
  const state = jobState(econ);
  const objective = jobObjective(econ);
  const [tab, setTab] = useState<JobsTab>('missions');
  const [filter, setFilter] = useState<FactionFilter>('all');
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [opNotice, setOpNotice] = useState<{ ok: boolean; text: string } | null>(null);

  // Crew state
  const [crewName, setCrewName] = useState(mState.crew.name);
  const [crewArchetype, setCrewArchetype] = useState<CrewArchetype>(mState.crew.archetype);
  const [recruitName, setRecruitName] = useState('');
  const [recruitRole, setRecruitRole] = useState<CrewMemberRole>('Enforcer');

  // Custom mission builder state
  const [customTitle, setCustomTitle] = useState('');
  const [customCategory, setCustomCategory] = useState<CareerPillar>('cartel');
  const [customObjType, setCustomObjType] = useState<MissionObjectiveType>('heist-kidnap');
  const [customPlaceId, setCustomPlaceId] = useState<MissionTargetPlaceId>('aminu-kano');
  const [customMember, setCustomMember] = useState(mState.crew.members[0]?.name ?? 'Solo');
  const [customReward, setCustomReward] = useState(15000);

  const accept = async () => {
    if (token) {
      const r = await authoritativeGameClient.acceptJob(DELIVERY_JOB.id);
      if (r.ok) { economy.applyServerJob(r.job); setMessage({ ok: true, text: "Job accepted. Head to Mama Chidi's shop to collect the parcel." }); }
      else setMessage({ ok: false, text: r.message });
      return;
    }
    setMessage({ ok: false, text: 'Sign in to accept server jobs.' });
  };
  const cancel = async () => {
    const wasCollected = econ.job?.state === 'collected';
    const r = token && econ.job ? await authoritativeGameClient.jobAction(econ.job.attemptId, 'cancel') : { ok: false as const, message: 'Sign in to cancel server jobs.' };
    setConfirmCancel(false);
    setMessage(
      r.ok
        ? (() => { economy.applyServerJob(r.job); return { ok: true, text: wasCollected ? 'Job cancelled. The parcel was returned to Mama Chidi; no wage was paid.' : 'Job cancelled. Nothing was charged and no wage was earned.' }; })()
        : { ok: false, text: r.message }
    );
  };

  const canAccept = state === 'available' || state === 'cancelled';
  const activeMission = missions.activeMission();
  const filteredMissions = mState.missions.filter((m) => {
    if (filter === 'all') return true;
    if (filter === 'celeb_sec') return m.category === 'celebrity' || m.category === 'security';
    return m.category === filter;
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', color: '#fff', fontSize: '0.8rem', gap: 8 }}>
      <div>
        <h3 style={{ fontSize: '1rem', fontWeight: 700, color: '#00d67d' }}>Wuse 2 Job &amp; Ops Board</h3>
        <p style={{ fontSize: '0.68rem', color: '#94a3b8' }}>Street gigs, Faction Ops, Crews &amp; Custom Missions</p>
      </div>

      {/* Tabs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
        <button
          type="button"
          data-testid="tab-faction-missions"
          onClick={() => setTab('missions')}
          style={{
            minHeight: 44,
            padding: '6px 4px',
            borderRadius: 10,
            border: tab === 'missions' ? '1px solid #00d67d' : '1px solid rgba(255,255,255,0.12)',
            background: tab === 'missions' ? 'rgba(0, 214, 125, 0.18)' : 'rgba(255,255,255,0.04)',
            color: '#fff',
            fontWeight: 700,
            fontSize: '0.68rem',
            cursor: 'pointer',
          }}
        >
          📦 Missions
        </button>
        <button
          type="button"
          data-testid="tab-crew"
          onClick={() => setTab('crew')}
          style={{
            minHeight: 44,
            padding: '6px 4px',
            borderRadius: 10,
            border: tab === 'crew' ? '1px solid #00d67d' : '1px solid rgba(255,255,255,0.12)',
            background: tab === 'crew' ? 'rgba(0, 214, 125, 0.18)' : 'rgba(255,255,255,0.04)',
            color: '#fff',
            fontWeight: 700,
            fontSize: '0.68rem',
            cursor: 'pointer',
          }}
        >
          🤝 My Crew ({mState.crew.members.length})
        </button>
        <button
          type="button"
          data-testid="tab-create-mission"
          onClick={() => setTab('create')}
          style={{
            minHeight: 44,
            padding: '6px 4px',
            borderRadius: 10,
            border: tab === 'create' ? '1px solid #00d67d' : '1px solid rgba(255,255,255,0.12)',
            background: tab === 'create' ? 'rgba(0, 214, 125, 0.18)' : 'rgba(255,255,255,0.04)',
            color: '#fff',
            fontWeight: 700,
            fontSize: '0.68rem',
            cursor: 'pointer',
          }}
        >
          🛠️ Create Op
        </button>
      </div>

      {opNotice && (
        <div
          role="status"
          style={{
            padding: '8px 10px',
            borderRadius: 8,
            fontSize: '0.72rem',
            background: opNotice.ok ? 'rgba(0, 214, 125, 0.14)' : 'rgba(239, 68, 68, 0.16)',
            border: `1px solid ${opNotice.ok ? 'rgba(0, 214, 125, 0.4)' : 'rgba(239, 68, 68, 0.45)'}`,
            color: opNotice.ok ? '#86efac' : '#fca5a5',
          }}
        >
          {opNotice.text}
        </div>
      )}

      {tab === 'missions' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', flex: 1, overflowY: 'auto' }}>
          {/* Active Faction/Custom Operation Card */}
          {activeMission && (() => {
            const cur = missions.currentObjective();
            const stepIdx = cur?.index ?? 0;
            return (
              <div
                data-testid="active-mission-card"
                style={{
                  background: 'rgba(251, 191, 36, 0.12)',
                  border: '1px solid rgba(251, 191, 36, 0.45)',
                  borderRadius: 12,
                  padding: 10,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ fontSize: '0.68rem', fontWeight: 800, color: '#fcd34d' }}>
                  ⚡ ACTIVE OPERATION · {cur ? `Step ${cur.index + 1}/${cur.total} · ${cur.dest.label}` : MISSION_DESTINATIONS[activeMission.targetPlaceId].label}
                </div>
                <div style={{ fontWeight: 800, fontSize: '0.84rem' }}>{activeMission.title}</div>
                {activeMission.objectives.length > 0 && (
                  <ol style={{ margin: '2px 0', paddingLeft: 18, fontSize: '0.7rem', lineHeight: 1.45, color: '#cbd5e1' }}>
                    {activeMission.objectives.map((st, idx) => (
                      <li
                        key={st.id}
                        style={{
                          color: idx < stepIdx ? '#00d67d' : idx === stepIdx ? '#fcd34d' : '#64748b',
                          fontWeight: idx === stepIdx ? 700 : 400,
                        }}
                      >
                        {idx < stepIdx ? '✓ ' : idx === stepIdx ? '▶ ' : '○ '}
                        {st.label}
                      </li>
                    ))}
                  </ol>
                )}
                {mState.activeProgress?.carriedItem && (
                  <div style={{ fontSize: '0.68rem', color: '#86efac', fontWeight: 700 }}>
                    📦 Carrying: {mState.activeProgress.carriedItem.label}
                  </div>
                )}
                <div style={{ display: 'flex', gap: 6 }}>
                  {cur &&
                  (cur.step.kind === 'interact_objective' ||
                    cur.step.kind === 'collect_item' ||
                    cur.step.kind === 'deliver_item' ||
                    cur.step.kind === 'stage_perform') ? (
                    <button
                      type="button"
                      className="btn-primary"
                      data-testid="complete-mission-btn"
                      style={{ flex: 1, minHeight: 44, fontSize: '0.74rem', fontWeight: 800 }}
                      onClick={() => {
                        const p = localPlayerMotion.position;
                        const districtId = activeLocation.get().id;
                        const inVehicle = Boolean(vehicleOccupancy.get().occupied);
                        const r =
                          cur.step.kind === 'stage_perform'
                            ? missions.recordEvent({
                                type: 'stage_complete',
                                objectiveId: cur.step.id,
                                districtId,
                                x: p.x,
                                z: p.z,
                              })
                            : missions.recordEvent({
                                type: 'interact',
                                objectiveId: cur.step.id,
                                districtId,
                                x: p.x,
                                z: p.z,
                                inVehicle,
                              });
                        setOpNotice(
                          r.ok
                            ? { ok: true, text: r.message ?? 'Objective completed!' }
                            : { ok: false, text: r.message },
                        );
                      }}
                    >
                      {cur.step.kind === 'collect_item'
                        ? '📦 '
                        : cur.step.kind === 'deliver_item'
                          ? '🤝 '
                          : cur.step.kind === 'stage_perform'
                            ? '🎤 '
                            : '🎯 '}
                      {cur.step.actionLabel ?? 'Complete Objective'}
                    </button>
                  ) : (
                    <div
                      data-testid="mission-step-hint"
                      style={{
                        flex: 1,
                        minHeight: 44,
                        display: 'flex',
                        alignItems: 'center',
                        padding: '6px 10px',
                        borderRadius: 8,
                        background: 'rgba(255,255,255,0.06)',
                        color: '#e2e8f0',
                        fontSize: '0.7rem',
                        fontWeight: 600,
                      }}
                    >
                      {cur?.step.kind === 'enter_vehicle'
                        ? '🚗 Board an escort vehicle in-world to advance'
                        : cur?.step.kind === 'formation'
                          ? '🚘 Pull into formation beside the Candidate car at staging'
                          : cur?.step.kind === 'escort_convoy'
                            ? '🛡️ Escort the Candidate convoy across the Estate Link'
                            : cur?.step.kind === 'park_in_bay'
                              ? '🅿️ Park and stop inside the marked escort bay'
                              : `📍 Follow waypoint to ${cur?.dest.label ?? 'destination'}`}
                    </div>
                  )}
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ minHeight: 44, padding: '0 10px', fontSize: '0.72rem' }}
                    onClick={() => missions.cancelActiveMission()}
                  >
                    Abort
                  </button>
                </div>
              </div>
            );
          })()}

          {/* Mama Chidi Parcel Run (Preserved intact) */}
          <div
            style={{
              background: state === 'accepted' || state === 'collected' ? 'rgba(0, 135, 81, 0.18)' : 'rgba(255, 255, 255, 0.04)',
              border: `1px solid ${state === 'accepted' || state === 'collected' ? '#00d67d' : 'var(--color-border)'}`,
              borderRadius: '12px',
              padding: '12px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.84rem' }}>{DELIVERY_JOB.title}</div>
                <div style={{ fontSize: '0.68rem', color: 'var(--color-text-muted)' }}>{DELIVERY_JOB.employer}</div>
              </div>
              <span style={{ background: 'rgba(0, 214, 125, 0.2)', color: '#00d67d', padding: '2px 8px', borderRadius: 6, fontWeight: 800, height: 'fit-content' }}>
                ₦{DELIVERY_JOB.wage.toLocaleString()}
              </span>
            </div>
            <div style={{ fontSize: '0.7rem', fontWeight: 700, color: STATE_LABEL[state].color, margin: '6px 0' }}>● {STATE_LABEL[state].text}</div>
            <p style={{ fontSize: '0.72rem', color: '#cbd5e1', marginBottom: 6 }}>{DELIVERY_JOB.description}</p>
            <ol style={{ fontSize: '0.7rem', color: '#cbd5e1', paddingLeft: 18, marginBottom: 8, lineHeight: 1.5 }}>
              <li style={{ color: state !== 'available' && state !== 'cancelled' ? '#00d67d' : undefined }}>Accept the job here</li>
              <li style={{ color: state === 'collected' || state === 'delivered' ? '#00d67d' : undefined }}>Collect at {DELIVERY_JOB.pickup.label}</li>
              <li style={{ color: state === 'delivered' ? '#00d67d' : undefined }}>Deliver to {DELIVERY_JOB.dropoff.label}</li>
            </ol>
            <div style={{ fontSize: '0.66rem', color: '#f5a623', marginBottom: 8 }}>
              Cancelling never costs money. Cancel after collecting and the parcel goes back to Mama Chidi; the wage is forfeited.
            </div>

            {objective && <div style={{ fontSize: '0.72rem', color: '#fff', marginBottom: 8 }}>Next: {objective.text}</div>}

            {canAccept && (
              <button type="button" className="btn-primary" onClick={accept} style={{ width: '100%', minHeight: 44 }}>
                {state === 'cancelled' ? 'Accept again' : 'Accept job'}
              </button>
            )}
            {(state === 'accepted' || state === 'collected') && !confirmCancel && (
              <button type="button" className="btn-secondary" onClick={() => setConfirmCancel(true)} style={{ width: '100%', minHeight: 44 }}>
                Cancel job…
              </button>
            )}
            {confirmCancel && (
              <div role="alertdialog" style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.4)', borderRadius: 8, padding: 10 }}>
                <div style={{ fontWeight: 700, marginBottom: 4 }}>Cancel this delivery?</div>
                <div style={{ fontSize: '0.7rem', color: '#fecaca', marginBottom: 8 }}>
                  {econ.job?.state === 'collected'
                    ? `You will not be paid the ₦${DELIVERY_JOB.wage.toLocaleString()} wage and the parcel will be returned.`
                    : 'No money is charged. You can accept the job again later.'}
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button type="button" className="btn-secondary" onClick={() => setConfirmCancel(false)} style={{ flex: 1, minHeight: 44 }}>
                    Keep job
                  </button>
                  <button type="button" className="btn-danger" onClick={cancel} style={{ flex: 1, minHeight: 44 }}>
                    Cancel job
                  </button>
                </div>
              </div>
            )}
            {state === 'delivered' && (
              <div style={{ textAlign: 'center', color: '#00d67d', fontWeight: 700, padding: 6, background: 'rgba(0,214,125,0.1)', borderRadius: 6 }}>
                ✓ Delivered · ₦{DELIVERY_JOB.wage.toLocaleString()} paid once (receipt in Wallet)
              </div>
            )}
            {message && (
              <div role="status" style={{ marginTop: 8, fontSize: '0.72rem', color: message.ok ? '#00d67d' : '#f87171' }}>
                {message.text}
              </div>
            )}
          </div>

          {/* Faction Filters */}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {(
              [
                { id: 'all', label: 'All Ops' },
                { id: 'politician', label: '🏛️ Govt' },
                { id: 'cartel', label: '🕶️ Cartel' },
                { id: 'mogul', label: '💎 Mogul' },
                { id: 'celeb_sec', label: '🎤/🛡️ VIP' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                style={{
                  minHeight: 44,
                  padding: '4px 10px',
                  borderRadius: 8,
                  border: filter === f.id ? '1px solid #00d67d' : '1px solid rgba(255,255,255,0.12)',
                  background: filter === f.id ? 'rgba(0, 214, 125, 0.16)' : 'rgba(255,255,255,0.04)',
                  color: '#fff',
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* Faction & Custom Missions List */}
          {filteredMissions.map((m) => {
            const spec = CAREER_PILLARS[m.category];
            const dest = MISSION_DESTINATIONS[m.targetPlaceId];
            const isActive = mState.activeMissionId === m.id;
            const prerequisite = m.requiresMissionId ? mState.missions.find((candidate) => candidate.id === m.requiresMissionId) : null;
            const locked = !!m.requiresMissionId && (prerequisite?.completedCount ?? 0) < 1;
            return (
              <div
                key={m.id}
                style={{
                  background: 'rgba(14, 21, 30, 0.85)',
                  border: isActive ? '1px solid #fcd34d' : locked ? '1px solid rgba(148,163,184,0.2)' : '1px solid rgba(255,255,255,0.08)',
                  borderRadius: 12,
                  padding: 10,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 6 }}>
                  <div>
                    <div style={{ fontSize: '0.66rem', color: '#94a3b8' }}>
                      {spec.badge} {spec.label} · {dest.label} {m.isCustom ? '· ★ CUSTOM' : ''}
                    </div>
                    {m.campaignOrder && (
                      <div style={{ fontSize: '0.62rem', color: '#fcd34d', fontWeight: 800, marginBottom: 2 }}>
                        ABUJA RISING · MISSION {m.campaignOrder}/5
                      </div>
                    )}
                    <div style={{ fontWeight: 800, fontSize: '0.82rem' }}>{m.title}</div>
                  </div>
                  <span style={{ color: '#00d67d', fontWeight: 800, fontSize: '0.78rem', whiteSpace: 'nowrap' }}>
                    ₦{m.rewardNaira.toLocaleString()}
                  </span>
                </div>
                <div style={{ fontSize: '0.68rem', color: '#cbd5e1' }}>
                  +{m.cloutDelta} ⭐ Clout
                  {m.heatDelta !== 0 ? ` · ${m.heatDelta > 0 ? `+${m.heatDelta}` : m.heatDelta} 🔥 Heat` : ''}
                  {m.completedCount > 0 ? ` · Done ${m.completedCount}×` : ''}
                </div>
                {locked && (
                  <div style={{ fontSize: '0.68rem', color: '#94a3b8', background: 'rgba(148,163,184,0.08)', borderRadius: 7, padding: '6px 8px' }}>
                    🔒 Complete the previous Abuja Rising operation to unlock this mission.
                  </div>
                )}
                {!isActive && !locked && (
                  <button
                    type="button"
                    className="btn-primary"
                    data-testid={`start-mission-${m.id}`}
                    style={{ minHeight: 44, fontSize: '0.74rem', fontWeight: 700 }}
                    onClick={() => {
                      const r = missions.startMission(m.id);
                      if (!r.ok) setOpNotice({ ok: false, text: r.message });
                      if (r.ok) setOpNotice({ ok: true, text: `Started "${m.title}" — follow nav to ${dest.label}!` });
                    }}
                  >
                    ▶ Start Mission
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {tab === 'crew' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, flex: 1, overflowY: 'auto' }}>
          <div style={{ background: 'rgba(255,255,255,0.04)', borderRadius: 12, padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.72rem' }}>
              Organization / Team Name
              <input
                className="form-input"
                value={crewName}
                onChange={(e) => setCrewName(e.target.value)}
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.72rem' }}>
              Organization Archetype
              <select
                className="form-input"
                value={crewArchetype}
                onChange={(e) => setCrewArchetype(e.target.value as CrewArchetype)}
              >
                {CREW_ARCHETYPES.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="btn-secondary"
              style={{ minHeight: 44, fontWeight: 700 }}
              onClick={() => {
                missions.updateCrew({ name: crewName, archetype: crewArchetype });
                setOpNotice({ ok: true, text: `Updated team "${crewName}"!` });
              }}
            >
              Save Team Profile
            </button>
          </div>

          <div style={{ background: 'rgba(255,255,255,0.04)', borderRadius: 12, padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ fontWeight: 700, fontSize: '0.74rem' }}>Recruit Team Member</div>
            <input
              className="form-input"
              data-testid="recruit-member-name"
              placeholder="e.g. Chinedu Sniper"
              value={recruitName}
              onChange={(e) => setRecruitName(e.target.value)}
            />
            <select
              className="form-input"
              value={recruitRole}
              onChange={(e) => setRecruitRole(e.target.value as CrewMemberRole)}
            >
              {MEMBER_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn-primary"
              data-testid="recruit-member-btn"
              style={{ minHeight: 44, fontWeight: 800 }}
              onClick={() => {
                const r = missions.recruitTeamMember({ name: recruitName, role: recruitRole });
                if (!r.ok) {
                  setOpNotice({ ok: false, text: r.message });
                  return;
                }
                setRecruitName('');
                setOpNotice({ ok: true, text: `Recruited ${r.member.name} (${r.member.role})! +15 ⭐ Clout.` });
              }}
            >
              ➕ Recruit Team Member (₦{RECRUIT_COST.toLocaleString()})
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#94a3b8' }}>
              Active Roster ({mState.crew.members.length})
            </div>
            {mState.crew.members.map((mem) => (
              <div
                key={mem.id}
                style={{
                  background: 'rgba(14, 21, 30, 0.85)',
                  border: '1px solid rgba(255,255,255,0.08)',
                  borderRadius: 10,
                  padding: '8px 10px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <div>
                  <div style={{ fontWeight: 700 }}>{mem.name}</div>
                  <div style={{ fontSize: '0.68rem', color: '#94a3b8' }}>{mem.role}</div>
                </div>
                <span style={{ color: '#00d67d', fontWeight: 800, fontSize: '0.74rem' }}>Skill {mem.skill}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'create' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: 1, overflowY: 'auto' }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.72rem' }}>
            Mission Title
            <input
              className="form-input"
              data-testid="custom-mission-title"
              placeholder="e.g. Aminu Kano Midnight Drop"
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
            />
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.72rem' }}>
              Faction
              <select
                className="form-input"
                value={customCategory}
                onChange={(e) => setCustomCategory(e.target.value as CareerPillar)}
              >
                {(Object.values(CAREER_PILLARS)).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.badge} {c.label}
                  </option>
                ))}
              </select>
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.72rem' }}>
              Objective
              <select
                className="form-input"
                value={customObjType}
                onChange={(e) => setCustomObjType(e.target.value as MissionObjectiveType)}
              >
                <option value="delivery">Delivery</option>
                <option value="escort">Escort</option>
                <option value="heist-kidnap">Heist / Kidnap</option>
                <option value="rally-show">Rally / VIP Show</option>
              </select>
            </label>
          </div>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.72rem' }}>
            Target Location
            <select
              className="form-input"
              value={customPlaceId}
              onChange={(e) => setCustomPlaceId(e.target.value as MissionTargetPlaceId)}
            >
              {Object.values(MISSION_DESTINATIONS).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label} ({d.districtId})
                </option>
              ))}
            </select>
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.72rem' }}>
              Assigned Member
              <select
                className="form-input"
                value={customMember}
                onChange={(e) => setCustomMember(e.target.value)}
              >
                {mState.crew.members.map((m) => (
                  <option key={m.id} value={m.name}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.72rem' }}>
              Reward (₦5k–₦30k)
              <input
                className="form-input"
                type="number"
                min={5000}
                max={30000}
                step={1000}
                value={customReward}
                onChange={(e) => setCustomReward(Number(e.target.value) || 15000)}
              />
            </label>
          </div>
          <button
            type="button"
            className="btn-primary"
            data-testid="create-custom-mission-btn"
            style={{ minHeight: 44, fontWeight: 800, marginTop: 4 }}
            onClick={() => {
              const r = missions.createCustomMission({
                title: customTitle,
                category: customCategory,
                objectiveType: customObjType,
                targetPlaceId: customPlaceId,
                assignedMemberName: customMember,
                rewardNaira: customReward,
                autoStart: true,
              });
              if (!r.ok) {
                setOpNotice({ ok: false, text: r.message });
                return;
              }
              setCustomTitle('');
              setTab('missions');
              setOpNotice({
                ok: true,
                text: `Published & started "${r.mission.title}"! Navigate to ${MISSION_DESTINATIONS[r.mission.targetPlaceId].label}.`,
              });
            }}
          >
            🚀 Publish &amp; Start Custom Mission
          </button>
        </div>
      )}
    </div>
  );
};
