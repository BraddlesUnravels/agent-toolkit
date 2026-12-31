---
id: test-design
category: core
activation:
  kind: paths
  patterns:
    - '**'
---

# Test Design

Use tests to establish confidence in affected behaviour, with effort proportional to risk.

- Follow the repository's existing test framework and conventions. Choose the lowest test layer that can credibly verify the behaviour; use integration or end-to-end tests when the relevant boundary or interaction cannot be verified adequately in isolation.
- Cover meaningful success, failure, and boundary cases based on the change and its risks. For bug fixes, add or update a regression test when it provides lasting value.
- Test observable behaviour and public contracts rather than incidental implementation details. Keep expectations independent of the code being tested, and avoid brittle assertions.
- Make tests deterministic and isolated. Prefer realistic, inexpensive dependencies; mock external services, time, or other nondeterministic behaviour when needed.
- Do not weaken assertions, skip tests, or update snapshots solely to make failures disappear. Investigate failures and distinguish regressions from pre-existing problems.
- Run focused relevant tests first, expanding verification when the change warrants it. Do not add tests or run expensive suites for changes they cannot meaningfully validate.
- Keep test changes within scope and clean up temporary fixtures or artefacts created during testing.
- Every new or modified test case description must begin with lowercase should  and describe observable behaviour. For example, it("should reject an expired token", ...). This applies to unit, integration and regression tests. Suite-level describe() titles may identify the component or behaviour under test.