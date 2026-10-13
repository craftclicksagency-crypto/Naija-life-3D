import React, { useState } from 'react';
import { DELIVERY_JOB, economy, jobObjective, jobState, useEconomy } from '../../gameplay/demoEconomy';

const STATE_LABEL: Record<ReturnType<typeof jobState>, { text: string; color: string }> = {
  available: { text: 'Available', color: '#94a3b8' },
  accepted: { text: 'Accepted · collect parcel', color: '#f5a623' },
  collected: { text: 'Parcel collected · deliver it', color: '#f5a623' },
  delivered: { text: 'Delivered · paid', color: '#00d67d' },
  cancelled: { text: 'Cancelled', color: '#f87171' },
};

/**
 * Jobs app: one delivery job driven by the demo economy store. Collection and
 * delivery happen in the world (proximity + interaction); there is no instant
 * "complete" shortcut.
 */
export const JobsApp: React.FC = () => {
  const econ = useEconomy();
  const state = jobState(econ);
  const objective = jobObjective(econ);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const accept = () => {
    const r = economy.acceptJob();
    setMessage(r.ok ? { ok: true, text: "Job accepted. Head to Mama Chidi's shop to collect the parcel." } : { ok: false, text: r.message });
  };
  const cancel = () => {
    const wasCollected = econ.job?.state === 'collected';
    const r = economy.cancelJob();
    setConfirmCancel(false);
    setMessage(
      r.ok
        ? { ok: true, text: wasCollected ? 'Job cancelled. The parcel was returned to Mama Chidi; no wage was paid.' : 'Job cancelled. Nothing was charged and no wage was earned.' }
        : { ok: false, text: r.message }
    );
  };

  const canAccept = state === 'available' || state === 'cancelled';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', color: '#fff', fontSize: '0.8rem' }}>
      <div style={{ marginBottom: '8px' }}>
        <h3 style={{ fontSize: '1rem', fontWeight: 700, color: '#00d67d' }}>Wuse 2 Job Board</h3>
        <p style={{ fontSize: '0.68rem', color: '#f5a623' }}>Local demo jobs · fictional wages on this device only</p>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', flex: 1, overflowY: 'auto' }}>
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

        <div style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid var(--color-border)', borderRadius: 12, padding: 12, opacity: 0.55 }}>
          <div style={{ fontWeight: 700 }}>Boutique inventory assistant</div>
          <div style={{ fontSize: '0.68rem', color: 'var(--color-text-muted)' }}>Not available in this demo</div>
        </div>
      </div>
    </div>
  );
};
