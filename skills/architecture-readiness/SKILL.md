---
name: architecture-readiness
description: Assess consequential implementation designs or plans against existing code, acceptance criteria, cross-boundary dependencies, rollout and recovery risks.
---

# Architecture readiness

1. Identify the design decision or plan, intended outcome, acceptance criteria, current repository baseline and related work. Check material assumptions against source and available evidence.
2. Trace consequential requirements through affected entry points and producer/consumer contracts. Examine data meanings, access rules, failure paths, compatibility and recovery where they affect feasibility.
3. Map prerequisites as verified, underway with an owner, or unresolved. Identify conflicting changes, dependency cycles, missing ownership and the sequence required for dependent work; distinguish work that can proceed independently.
4. For each blocker, give the evidence, likely consequence, smallest viable correction and a check that would demonstrate resolution. Separate advisory improvements from readiness blockers.
5. Return **Ready**, **Revise** or **Decision needed** for the identified baseline, with material residual risks and the next decision or action. After revisions, reassess the changed decisions and affected dependencies.
