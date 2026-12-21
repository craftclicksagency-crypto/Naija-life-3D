# Naija Life 3D — Backend Roadmap After Integration Audit

## First milestone after approval: authority compatibility

1. Add a compatibility facade for the incoming account UI over the existing PostgreSQL account/session API.
2. Map username/full-name/age/location/state presentation fields to the existing account/profile model without creating a second account table.
3. Adapt launcher save/restore to the validated server save projection and optimistic revision protocol.
4. Reject client wallet, reward, inventory, ownership, mission payout, and secure-position authority.
5. Add regression coverage for the adapter, logout, expiry, recovery, account deletion, save conflict, and session revocation.

## Next backend slices

- Verify live PostgreSQL migrations, backups, restore, and multi-instance rate limiting when tools/environment are available.
- Complete normalized financial transaction reconciliation and failure-injection tests.
- Finish all legacy local-economy action migrations.
- Extend authoritative mission registry, career eligibility, failure/recovery, and concurrency tests.
- Complete shared geometry/anchor registry and movement/vehicle anti-cheat load testing.
- Validate incoming fleet, bus, police, and motorcade metadata against authoritative occupancy and physics contracts.
- Prepare production monitoring, alerting, database recovery, and operational runbooks.
