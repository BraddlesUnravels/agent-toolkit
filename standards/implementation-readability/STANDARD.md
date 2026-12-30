---
id: implementation-readability
category: core
activation:
  kind: paths
  patterns:
    - '**'
---

# Implementation and Readability

Prioritise readable, modular, maintainable code that fits the project.

- Understand the affected behaviour and local conventions before editing. Inspect relevant entry points, callers, and tests as needed; avoid unrelated exploration.
- Keep the main flow easy to follow. Use descriptive domain names and clear control flow; make validation, side effects, and error paths easy to trace.
- Prefer small, cohesive functions with a single clear responsibility. Extract helpers into separate files or modules when this makes the main implementation shorter and easier to understand, even if the helpers are not reused.
- Organise modules around meaningful responsibilities. Avoid speculative abstractions and fragmentation that makes the flow harder to follow.
- Prefer ternaries only for simple conditions with two outcomes. Avoid nested or chained ternaries; use named intermediate variables, guard clauses, or explicit branches for more complex logic.
- Omit braces for clear, single-line `if` statements containing one statement. Use braces when multiple statements are required or control flow would otherwise be ambiguous.
- Iterative implementation is acceptable. Before completion, refactor the affected code into a clean, readable structure; do not require perfect decomposition in the first pass.
- Keep changes focused on the requested work. Update affected interfaces, callers, tests, and documentation as needed, but avoid unrelated refactoring, reformatting, or generated-file churn.
- Follow local formatting conventions. Comment on non-obvious constraints and invariants rather than narrating self-evident code.