---
name: database-change
description: Plan and verify consequential schema migrations, backfills and multi-version database rollouts where existing data, concurrent writes or application compatibility are at risk.
---

# Database change verification

1. Establish the current and target schema, database engine/version, active application versions, representative legacy data and invariants that must survive the change.
2. Where application versions overlap, sequence compatible schema expansion, data migration, reader/writer transitions and removal of obsolete structures. Verify what each active version can read and write at each stage.
3. For backfills, define batch or transaction boundaries, concurrent-write handling, restart behaviour and a reliable completion check. Account for records created or modified during the migration.
4. Identify lock and availability implications, preflight checks, observable postconditions, stopping conditions and recovery options before irreversible steps. Distinguish application rollback from reversibility of stored-data changes.
5. Rehearse on the actual database engine using a fresh installation and representative pre-change data. Verify migrated values, constraints and affected read/write paths; exercise concurrent writes or interrupted/restarted backfills where material.
6. Report the rollout order, observed checks, unresolved assumptions, and recovery steps. Execute production changes only under the applicable deployment authority.
