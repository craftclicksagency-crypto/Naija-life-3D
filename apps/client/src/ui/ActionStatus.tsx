import React from 'react';
import type { ActionState } from '../gameplay/gameActions';

/**
 * The state of a paid action, in words (UIX-10): waiting (never shown as paid), not known yet (never shown as failed),
 * or refused with the reason and the fact that nothing was charged. Success is shown by the screen's own receipt.
 */
export const ActionStatusLine: React.FC<{ state: ActionState<unknown> | null; waiting: string }> = ({ state, waiting }) => {
  if (!state || state.status === 'done') return null;
  if (state.status === 'pending') {
    return (
      <div className="action-status pending" role="status" aria-live="polite" data-testid="action-status" data-status="pending">
        <span className="action-spinner" aria-hidden="true" /> {waiting} Not paid yet: keep this open.
      </div>
    );
  }
  if (state.status === 'uncertain') {
    return (
      <div className="action-status pending" role="alert" data-testid="action-status" data-status="uncertain">
        {state.message}
      </div>
    );
  }
  return (
    <div className="action-status rejected" role="alert" data-testid="action-status" data-status="rejected">
      ✕ Not paid. {state.message}{state.message?.includes('Nothing was charged') ? '' : ' Nothing was charged.'}
    </div>
  );
};
