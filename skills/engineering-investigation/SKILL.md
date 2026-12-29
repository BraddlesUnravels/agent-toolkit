---
name: engineering-investigation
description: Resolve uncertain or version-dependent engineering behaviour by inspecting implementation and documentation, testing competing explanations and reporting reproducible evidence.
---

# Engineering investigation

1. Frame the symptom or decision as a precise question. Identify the relevant entry point, installed versions, configuration and plausible competing explanations.
2. Inspect the actual implementation and relevant contracts. Distinguish documented behaviour, direct observations and hypotheses; check version-sensitive claims against installed dependencies or authoritative documentation.
3. If the evidence remains inconclusive, define the smallest experiment that distinguishes the explanations. Specify expected outcomes before running it; use isolated, disposable resources and synthetic data.
4. Record the environment, commands, observed results, limitations and confounders. Check whether deployment conditions, permissions, concurrency or data shapes could invalidate the conclusion.
5. Return the supported answer, decisive evidence, credible alternatives, remaining uncertainty and the recommended decision or next check. A working prototype alone does not establish production readiness.
