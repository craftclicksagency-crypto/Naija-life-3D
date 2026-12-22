# Naija Life 3D — database completion tracker

## 22 December 2026 • integration rehearsal

**Last accepted milestone: DB-05C.2-R2.** This is follow-on development, not a production cutover. The [full prior tracker](https://github.com/craftclicksagency-crypto/Naija-life-3D/blob/3546243eb6010c49ea2f0e82c0eb6e5f509bc6ec/docs/DATABASE_COMPLETION_TRACKER.md) preserves DB-02 through R2 evidence and limitations. See [checkpoint](CRUSHER_RECOVERY_CHECKPOINT.md) for this run and [alignment](CRUSHER_SULEX_ALIGNMENT.md) for estimates.

| Prefix | [Authority SQL](../apps/server/authority/migrations) | Archived 23M pilot (not applied here) |
|---|---|---|
| 001 | initial | initial |
| 002 | financial_operations | financial_operations |
| 003 | auth_security | auth_security |
| 004 | economy_missions | economy_missions |
| 005 | transaction_boundary | unified_account_identity |
| 006 | identity | vehicle_authority |
| 007 | career_economy | vehicle_world_isolation |
| 008 | world | vehicle_integrity |
| 009 | street_fleet | vehicle_driving_state |
| 010 | taxi_settlements | player_world_positions |
| 011 | taxi_rides | walking_credit |
| 012 | taxi_motion | — |

All 12 DB SQL files match the recovery branch by Git blob ID. 001–004 are shared; 005 onward diverge. No 013, renumbering or replacement SQL. The [runner](../apps/server/authority/db.mjs) validates the file inventory and exact prefix of recorded versions before applying pending files in one transaction. Startup requires the complete sequence. This is a name/history guard, not proof of schema equivalence or a database checksum registry.

| Gate | State |
|---|---|
| Empty and populated PostgreSQL 16 | Rehearsed in disposable schemas; ledger mismatch rollback, concurrent migration and mixed/gapped history checks. |
| Account continuity | [Read-only rehearsal](../tools/compat/sqlite-identity.mjs) checks UUIDs, normalized usernames, credential shape and save metadata against all target IDs, including soft-deleted accounts. Synthetic guest and signed-in saves tested. No real records imported. |
| Identity cutover | **Open.** Username vs email, raw 64-byte scrypt vs encoded 32-byte result. Verify email, reauthenticate, rehash, revoke old sessions and reissue. Preserve age rules. Never match display names. Recheck conflicts under lock before actual import. |
| Economy and careers | PG ledger/retries and concurrent debits tested separately from the game economy. No client-granted money, ownership, items or career imports. |
| Taxi | Driver/vehicle/revision, traffic recovery, quote, dispatch, owner-scoped polling, sign-in resume and cancellation rehearsed. No public boarding, payment, arrival or refund command. |
| Production | **Blocked.** SQLite remains the normal game backend. No write migration, 23M merge, online fare, full-world authority, device sign-off or disaster-recovery sign-off. |

Before cutover: inventory conflicts without exporting private records; explicitly map 23M world positions and reservations; validate forward migration and point-in-time restore on disposable copies; reconcile every balance against the ledger and every seat/lease against its owner. Switch one writer at a time. Reject ambiguous records instead of issuing money or discarding saves.
