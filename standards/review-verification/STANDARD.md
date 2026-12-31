---
id: review-verification
category: core
activation:
  kind: paths
  patterns:
    - '**'
---

# Review and Verification

Assess material correctness and verify outcomes with effort proportional to risk.

## Review

- Review the actual change against the request and affected contracts. Trace callers and boundaries only as needed; consider security, data integrity, compatibility, and failure paths where relevant.
- For research, assess claims, methods, evidence, and limitations. Research findings are not implementation approval.
- Raise concrete, actionable findings with a location, trigger, consequence, and expected outcome. Distinguish blocking defects from advisory suggestions; avoid cosmetic nitpicks and unrelated scope.
- Completed code or test changes require independent review of the exact candidate by someone other than the author before acceptance. Request the `independent-reviewer` when available; if it cannot be invoked or its verdict is missing, report **Independent review pending**, never self-approval. Recheck material revisions against the updated candidate.
- Assess whether verification evidence supports the claimed outcome. Flag tests that were weakened, disabled, or changed merely to pass, and distinguish meaningful coverage gaps from optional improvements.

## Verification

- Run the smallest checks that credibly exercise affected behaviour. Increase coverage when risk or cross-system interactions warrant it.
- For fixes, recheck the original failure when practical. Investigate relevant failures and distinguish existing issues from regressions.
- Report checks actually performed, their results, and material gaps. Never describe unrun or inconclusive checks as passed.
- Do not approve changes with material unresolved defects or failed required checks. Distinguish regressions from pre-existing issues, and report non-blocking findings without delaying otherwise completed work.