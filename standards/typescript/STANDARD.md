---
id: typescript
category: languages-and-frameworks
activation:
  kind: paths
  patterns:
    - '**/*.{ts,tsx,mts,cts}'
    - '**/tsconfig*.json'
---

# TypeScript and Module Conventions

Make types express real contracts without obscuring straightforward code. Follow the repository's TypeScript settings and module conventions.

- Respect the repository's strictness settings. Make public contracts explicit where useful and allow straightforward local types to be inferred; do not weaken type checking to bypass errors.
- Derive shared types from the authoritative contract where practical. Keep database records, public API responses, and editable UI models distinct when their responsibilities or shapes differ.
- Use `unknown` for uncertain values and narrow or validate before use. Avoid `any` and unchecked assertions; when an assertion is unavoidable, keep it local and identify the guarantee that makes it safe.
- Prefer literal unions or shared constants for closed sets. Use discriminated unions when variants have different data or permitted actions; do not force independent conditions into mutually exclusive states.
- Prefer named exports, type-only imports, and public module entry points. Respect framework-required default exports and the repository's import, naming, and file conventions.
- Use generics when they express a meaningful relationship between types, not merely to make code abstract. Prefer straightforward types and functions. Introduce classes, generics, or other abstractions when they express a meaningful relationship or responsibility.
