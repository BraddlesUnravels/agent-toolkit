---
applyTo: "**/*.sql,**/*.prisma,**/*.cql,**/*.cypher,**/*.surql,**/*.aql,**/*.sparql,**/*.dbml,**/*.hql,**/*.kql,**/*.rdb,**/*.aof,**/redis.conf,**/redis*.conf,**/firestore.rules,**/firestore.indexes.json,**/migrations/**,**/*.ts,**/*.tsx,**/*.js,**/*.jsx,**/*.py,**/*.java"
---

# Database Persistence

Preserve data integrity and evolve stored data safely. Follow the repository's database, migration, and error-handling conventions.

- Enforce durable invariants through appropriate keys, constraints, and database policies. Keep application validation for useful feedback, not as a substitute for concurrency-safe enforcement.
- Construct queries using parameterised statements or safe structured APIs. Restrict dynamic fields, operators, filters, and sort keys to allowed values. Bound reads, avoid repeated queries per returned record, and use deterministic ordering with a unique tie-breaker where needed.
- Use transactions when related writes must succeed together. Protect concurrent state transitions using constraints, conditional writes, locks, or appropriate isolation, and verify the actual write outcome.
- When counts and result rows must describe the same snapshot, choose a read strategy that provides that guarantee. Preserve the API's documented pagination, ordering, and count semantics.
- Use migrations for deployed schema changes; do not alter migration history already applied. Account for existing data and overlapping application versions, introducing compatible changes before removing obsolete structures. Regenerate dependent types and schema artefacts using repository tooling.
- Assess destructive or irreversible changes and their recovery path. Verify affected queries and migrations against the real database engine when behaviour depends on its constraints, transactions, or migration semantics, using representative existing and edge-case data.
- Translate anticipated database failures into safe domain/application errors at the appropriate boundary. Let unexpected failures propagate to the responsible central handler without duplicate logging.
