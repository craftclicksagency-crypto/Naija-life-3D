CREATE TABLE player_progression (
  account_id text PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  career_xp integer NOT NULL CHECK (career_xp >= 0),
  reputation integer NOT NULL,
  last_mission_at timestamptz
);
INSERT INTO player_progression
SELECT key, coalesce((value#>>'{progression,careerXp}')::integer,0),
       coalesce((value#>>'{progression,reputation}')::integer,0),
       to_timestamp(nullif(value#>>'{progression,lastMissionAt}','0')::double precision / 1000)
FROM game_state,jsonb_each(state->'accounts');

-- The bridge already mirrored career attempts but not legacy parcel attempts.
INSERT INTO mission_attempts(attempt_id,account_id,mission_id,state,objective_index,payload,created_at)
SELECT key,value->>'accountId',value->>'jobId',value->>'state',
       coalesce((value->>'objectiveIndex')::integer,0),value,
       to_timestamp((value->>'acceptedAt')::double precision/1000)
FROM game_state,jsonb_each(state->'jobs')
ON CONFLICT (attempt_id) DO NOTHING;

DO $$
BEGIN
  IF EXISTS (SELECT FROM mission_attempts m LEFT JOIN game_state g ON g.id=1
             WHERE m.payload IS DISTINCT FROM g.state->'jobs'->m.attempt_id)
     OR EXISTS (SELECT FROM jobs) THEN
    RAISE EXCEPTION 'Reconcile divergent attempts before career cutover';
  END IF;
END $$;
ALTER TABLE mission_attempts ADD CONSTRAINT mission_payload_identity CHECK (
  (payload->>'attemptId'=attempt_id AND payload->>'accountId'=account_id
   AND payload->>'jobId'=mission_id AND payload->>'state'=state
   AND coalesce((payload->>'objectiveIndex')::integer,0)=objective_index) IS TRUE
  AND objective_index>=0 AND state IN ('accepted','collected','completed','delivered','cancelled')
);
CREATE UNIQUE INDEX one_active_assignment ON mission_attempts(account_id)
  WHERE state IN ('accepted','collected');
ALTER TABLE mission_attempts ADD UNIQUE(account_id,attempt_id);
ALTER TABLE wallet_transactions ADD CONSTRAINT reward_owner
  FOREIGN KEY(account_id,attempt_id) REFERENCES mission_attempts(account_id,attempt_id)
  DEFERRABLE INITIALLY DEFERRED;

CREATE TABLE purchase_receipts (
  receipt_id text PRIMARY KEY,
  account_id text NOT NULL,
  transaction_id text NOT NULL,
  receipt jsonb NOT NULL,
  UNIQUE(account_id,transaction_id),
  FOREIGN KEY(account_id,transaction_id) REFERENCES wallet_transactions(account_id,id)
);
INSERT INTO purchase_receipts
SELECT response#>>'{receipt,receiptId}',account_id,response#>>'{receipt,transactionId}',response->'receipt'
FROM idempotency_keys WHERE response ? 'receipt';

UPDATE game_state SET state=jsonb_set(state-'jobs','{accounts}',
  coalesce((SELECT jsonb_object_agg(key,value-'progression'-'employment')
            FROM jsonb_each(state->'accounts')), '{}'::jsonb));
