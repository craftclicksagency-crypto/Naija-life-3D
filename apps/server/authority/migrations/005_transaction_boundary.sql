-- Stop all old writers before cutover. Never reconcile by issuing money.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM accounts a FULL JOIN
      (SELECT key, value FROM game_state, jsonb_each(state->'accounts')) s
      ON a.id = s.key
    WHERE a.id IS NULL OR s.key IS NULL OR a.wallet IS DISTINCT FROM (s.value->>'wallet')::bigint
       OR a.wallet <> (SELECT coalesce(sum(amount),0) FROM wallet_transactions WHERE account_id=a.id)
  ) THEN
    RAISE EXCEPTION 'Account snapshot or ledger mismatch; manual reconciliation required';
  END IF;
END $$;

CREATE UNIQUE INDEX wallet_single_reward ON wallet_transactions(account_id,attempt_id)
  WHERE attempt_id IS NOT NULL AND transaction_type='credit';
ALTER TABLE wallet_transactions ADD CONSTRAINT wallet_direction CHECK
  ((transaction_type='credit' AND amount>0) OR (transaction_type='debit' AND amount<0));
ALTER TABLE accounts ADD CONSTRAINT wallet_safe_integer CHECK (wallet <= 9007199254740991);

INSERT INTO idempotency_keys(storage_key,account_id,fingerprint,response,created_at)
SELECT k.key, split_part(k.key,':',1), k.value->>'fingerprint', k.value->'response',
       to_timestamp((k.value->>'createdAt')::double precision/1000)
FROM game_state, jsonb_each(state->'idempotency') k;
-- Preserve unsupported historical formats by aborting, never discarding them.
DO $$
BEGIN
  IF EXISTS (SELECT FROM game_state, jsonb_each(state->'idempotency') k
             WHERE k.value->>'version' IS DISTINCT FROM '2') THEN
    RAISE EXCEPTION 'Review legacy idempotency records before migration';
  END IF;
END $$;

CREATE TABLE player_items (
  account_id text REFERENCES accounts(id) ON DELETE CASCADE,
  location text CHECK (location IN ('bag','home','wardrobe')),
  item_id text NOT NULL,
  quantity integer NOT NULL CHECK (quantity>0 AND (location <> 'wardrobe' OR quantity=1)),
  PRIMARY KEY(account_id,location,item_id)
);
INSERT INTO player_items
SELECT a.key, i.location, i.item, i.qty
FROM game_state, jsonb_each(state->'accounts') a,
LATERAL (
  SELECT 'bag' AS location,key AS item,value::integer AS qty FROM jsonb_each_text(a.value->'inventory')
  UNION ALL SELECT 'home',key,value::integer FROM jsonb_each_text(a.value#>'{home,storage}')
  UNION ALL SELECT 'wardrobe',value,1 FROM jsonb_array_elements_text(a.value#>'{wardrobe,owned}')
) i;
