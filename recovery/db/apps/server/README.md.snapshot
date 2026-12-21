# NAIJA Life server persistence

The server supports two modes:

- Development: omit `DATABASE_URL`; state is stored in `NAIJA_SERVER_DATA` or `data/server-state.json`.
- Production: set `NODE_ENV=production` and `DATABASE_URL`; startup fails closed unless PostgreSQL is configured.

## PostgreSQL setup

1. Create the database and role outside the application.
2. Set the variables in `.env` or the deployment secret manager.
3. Run `npm run db:migrate --workspace=apps/server`.
4. Start with `npm run start --workspace=apps/server`.
5. Schedule `npm run db:backup --workspace=apps/server` and verify restores with `npm run db:recover --workspace=apps/server -- <backup.dump>` in an isolated database.
6. For a development scheduler, run `npm run db:backup:schedule --workspace=apps/server`; production deployments should use the platform scheduler instead.

Operational endpoints require `OPS_METRICS_TOKEN` in the `x-ops-token` header:

- `GET /v1/ops/metrics` — in-process request/error/latency counters.
- `GET /v1/ops/reconcile` — compares normalized ledger totals with account wallet balances.

The current bridge stores the complete gameplay state in a transaction-protected `game_state` row while also creating indexed account, session, job, idempotency and audit-event tables. This preserves the existing tested route contracts during migration. The next database phase should move high-volume and financial operations to normalized row-level transactions before horizontal scaling.
