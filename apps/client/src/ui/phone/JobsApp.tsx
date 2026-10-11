import React, { useState } from 'react';
import { JobListing } from '@naija-life/shared';

interface JobsAppProps {
  onJobCompleted: (payout: number, title: string) => void;
}

export const JobsApp: React.FC<JobsAppProps> = ({ onJobCompleted }) => {
  const [jobs, setJobs] = useState<JobListing[]>([
    {
      id: 'job_dispatch_01',
      title: 'Wuse 2 Urgent Dispatch Delivery',
      employer: 'Abuja Express Couriers',
      location: 'Aminu Kano Crescent → Adetokunbo Ademola',
      payout: 3500,
      estimatedMinutes: 6,
      description: 'Collect document parcel from Mama Chidi kiosk and drop off at the commercial transit stop.',
      cancellationTerms: 'Cancel anytime without penalty during prototype testing.',
      status: 'available',
    },
    {
      id: 'job_boutique_02',
      title: 'Fashion Boutique Inventory Assistant',
      employer: 'Wuse 2 Fashion House',
      location: 'Adetokunbo Ademola Crescent',
      payout: 2800,
      estimatedMinutes: 8,
      description: 'Assist in checking Ankara print textiles and stacking boutique stock shelves.',
      cancellationTerms: 'Unfinished hours will not pay out partial wages.',
      status: 'available',
    },
  ]);

  const [activeJobId, setActiveJobId] = useState<string | null>(null);

  const handleAccept = (jobId: string) => {
    setActiveJobId(jobId);
    setJobs((prev) =>
      prev.map((j) => (j.id === jobId ? { ...j, status: 'in_progress' } : j))
    );
  };

  const handleCancel = (jobId: string) => {
    setActiveJobId(null);
    setJobs((prev) =>
      prev.map((j) => (j.id === jobId ? { ...j, status: 'available' } : j))
    );
  };

  const handleComplete = (job: JobListing) => {
    setActiveJobId(null);
    setJobs((prev) =>
      prev.map((j) => (j.id === job.id ? { ...j, status: 'completed' } : j))
    );
    onJobCompleted(job.payout, job.title);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', color: '#fff', fontSize: '0.8rem' }}>
      <div style={{ marginBottom: '10px' }}>
        <h3 style={{ fontSize: '1rem', fontWeight: 700, color: '#00d67d' }}>Wuse 2 Job Board</h3>
        <p style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>
          Starter freelance and part-time tasks in Abuja.
        </p>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', flex: 1, overflowY: 'auto' }}>
        {jobs.map((job) => (
          <div
            key={job.id}
            style={{
              background: job.status === 'in_progress' ? 'rgba(0, 135, 81, 0.18)' : 'rgba(255, 255, 255, 0.04)',
              border: job.status === 'in_progress' ? '1px solid #00d67d' : '1px solid var(--color-border)',
              borderRadius: '12px',
              padding: '12px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.84rem' }}>{job.title}</div>
                <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>
                  {job.employer} • {job.location}
                </div>
              </div>
              <span
                style={{
                  background: 'rgba(0, 214, 125, 0.2)',
                  color: '#00d67d',
                  padding: '2px 8px',
                  borderRadius: '6px',
                  fontWeight: 800,
                  fontSize: '0.76rem',
                }}
              >
                ₦{job.payout.toLocaleString()}
              </span>
            </div>

            <p style={{ fontSize: '0.72rem', color: '#cbd5e1', margin: '8px 0 6px 0' }}>
              {job.description}
            </p>

            <div style={{ fontSize: '0.66rem', color: '#f5a623', marginBottom: '8px' }}>
              ⚠️ Terms: {job.cancellationTerms}
            </div>

            {job.status === 'available' && (
              <button
                className="btn-primary"
                onClick={() => handleAccept(job.id)}
                disabled={activeJobId !== null}
                style={{
                  width: '100%',
                  padding: '7px',
                  fontSize: '0.74rem',
                  opacity: activeJobId !== null ? 0.5 : 1,
                }}
              >
                Accept Task (Est. {job.estimatedMinutes}m)
              </button>
            )}

            {job.status === 'in_progress' && (
              <div style={{ display: 'flex', gap: '6px' }}>
                <button
                  className="btn-secondary"
                  onClick={() => handleCancel(job.id)}
                  style={{ flex: 1, padding: '6px', fontSize: '0.72rem' }}
                >
                  Cancel Task
                </button>
                <button
                  className="btn-primary"
                  onClick={() => handleComplete(job)}
                  style={{ flex: 1.5, padding: '6px', fontSize: '0.72rem' }}
                >
                  ✓ Complete & Claim ₦{job.payout.toLocaleString()}
                </button>
              </div>
            )}

            {job.status === 'completed' && (
              <div
                style={{
                  textAlign: 'center',
                  color: '#00d67d',
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  padding: '6px',
                  background: 'rgba(0,214,125,0.1)',
                  borderRadius: '6px',
                }}
              >
                ✓ Completed & Paid
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
