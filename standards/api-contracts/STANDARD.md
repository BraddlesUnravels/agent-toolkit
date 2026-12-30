---
id: api-contracts
category: engineering
activation:
  kind: paths
  patterns:
    - '**/*.{ts,tsx,js,jsx,mjs,py,java,graphql,gql}'
    - '**/*{openapi,swagger}*.{yaml,yml,json}'
---

# API Contracts and Validation

Keep external request and response contracts explicit, safe, and compatible. Follow the repository's API conventions and authoritative schemas.

- Identify affected consumers and the owner of each public contract. Keep schemas, handlers, client types, and relevant documentation consistent; do not treat persistence models as public API contracts by default.
- Validate untrusted requests at runtime for shape, types, allowed values, bounds, and relevant domain relationships. Explicitly select writable fields; never pass arbitrary client-supplied properties into domain or persistence updates.
- Explicitly select public response fields. Preserve documented meanings, units, precision, identifiers, timezone-sensitive values, and the distinction between omitted, `null`, and supplied values.
- Preserve documented HTTP semantics, status codes, response structures, and error shapes. Represent expected validation and domain failures through `AppError` (or the repository equivalent) with safe public details; let unexpected errors reach the central handler rather than logging or handling them independently in endpoints.
- For collection endpoints, bound page sizes and validate filters and sort keys. Define stable ordering, total-count semantics, empty results, and out-of-range behaviour according to the contract.
- Identify consumers before making breaking changes. Preserve compatibility where practical or use the repository's migration/versioning process. Verify changed request and response behaviour at the public boundary in proportion to risk.
