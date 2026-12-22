CREATE TABLE player_profiles (
  account_id text PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  appearance jsonb NOT NULL CHECK (jsonb_typeof(appearance)='object'),
  details jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(details)='object')
);
CREATE TABLE account_tokens (
  token_hash text PRIMARY KEY CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  account_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('email_verification','password_recovery','account_recovery')),
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL CHECK (expires_at > created_at)
);
CREATE INDEX account_tokens_account ON account_tokens(account_id,purpose);
CREATE INDEX account_tokens_expiry ON account_tokens(expires_at);
ALTER TABLE sessions ADD CONSTRAINT session_lifetime CHECK (expires_at > created_at);

INSERT INTO player_profiles(account_id,appearance)
SELECT a.key,coalesce(a.value->'profile','{}') FROM game_state,jsonb_each(state->'accounts') a;
INSERT INTO sessions(token_hash,account_id,created_at,expires_at)
SELECT s.key,s.value->>'accountId',ts,ts+interval '24 hours'
FROM game_state,jsonb_each(state->'sessions') s,
LATERAL (SELECT to_timestamp((s.value->>'createdAt')::double precision/1000) ts) times
WHERE ts+interval '24 hours'>now();
INSERT INTO account_tokens
SELECT t.key,t.value->>'accountId',t.value->>'type',
       to_timestamp((t.value->>'createdAt')::double precision/1000),
       to_timestamp((t.value->>'expiresAt')::double precision/1000)
FROM game_state,jsonb_each(state->'authTokens') t
WHERE (t.value->>'expiresAt')::bigint > extract(epoch from now())*1000;

UPDATE game_state SET state=jsonb_set(state-'sessions'-'authTokens','{accounts}',
  coalesce((SELECT jsonb_object_agg(key,value-'password'-'email'-'displayName'-'profile'-'emailVerifiedAt'-'deletedAt')
            FROM jsonb_each(state->'accounts')), '{}'::jsonb));
