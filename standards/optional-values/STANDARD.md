---
id: optional-values
category: languages-and-frameworks
activation:
  kind: paths
  patterns:
    - '**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}'
---

# Undefined, Null, and Omitted Values

Prefer `undefined` for absent application-owned JavaScript and TypeScript values. Preserve other representations when their contract gives them meaning.

- Use `undefined` for an absent internal value, including a lookup with no result. Do not introduce `null` solely as another representation of absence.
- Model property presence deliberately: `field?: T` permits an omitted key; `field: T | undefined` requires the key to exist. Omit an intentionally absent property rather than setting it to `undefined`, and respect `exactOptionalPropertyTypes`.
- Preserve `null` when an API, database, library, or domain contract distinguishes it from omission. Normalise it at a clear boundary only when callers can safely discard the distinction.
- For partial updates, distinguish **omit** (leave unchanged), **set** (including `0`, `false`, or `''`), and **clear** (the contract-defined clearing value, often `null`). Never infer update intent from truthiness.
- Use `??` when `null` and `undefined` should receive the same fallback; compare explicitly when they mean different things. Do not use `||` where valid falsy values must be preserved.
- Respect boundary representations: JSON omits `undefined` object properties but serialises `undefined` array elements as `null`. Map absent values to valid controlled-input values where needed (for example, `''` for an absent text value).
