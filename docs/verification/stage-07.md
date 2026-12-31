# Stage 07 release-candidate verification

Status: **Verification pending — not independently accepted.**

## Revision and environment

| Item | Value |
| --- | --- |
| Stage 06 base | `738107e99eaf287600c16c11bce40aca3c2d6ddf` |
| Developer-accepted Stage 06.1 base | `1f401005e1bc40e1e8bd461664cfaa7e24bfc3e0` |
| Release-candidate record commit | This commit |
| Node.js | `v24.14.1` |
| npm | `11.12.1` |
| Package and installer version | `1.0.0` |
| Generated installer SHA-256 | `0bb0a03cc35573bd66e8391422c43809f5cc2bd787c2aef249fcecdd4e87e825` |

The developer explicitly accepted the Stage 06.1 SHA on 2026-12-31 after
noting that the committed Stage 06.1 record contained no attributable
independent correctness verdict. That prior-record gap is not misrepresented
as an approval in this record. Stage 06.1 security finding S061-SEC-001 was
accepted by the developer and remains a residual risk.

## Integrated assignment lineage

| Assignment | Source commit | Integrated result |
| --- | --- | --- |
| 20 — User documentation | `16892bcf0b7fd119ad9bc41c5e8e79e3dddc6910` | Cherry-picked into the release-candidate line |
| 21 — Maintainer documentation | `00751b8c98de517a3227966e60f0e3ebb7291a23` | Cherry-picked into the release-candidate line |
| 22 — Packaging and CI | `6d72ec4732bb050ec95a347914d95088e57ce7b6` | Cherry-picked into the release-candidate line |
| 23 — Stage 07 AppSec probes | Not run | Explicitly waived by the developer on 2026-12-31 |
| 24 — Integration | This branch | Artifact rebuilt; checksum and evidence recorded |
| 25 — Independent review | Pending | Reviewer must assess the exact candidate SHA |

Assignments 20–22 were implemented in disjoint worktrees and integrated in the
specified WS6, WS5, WS4 order. The only additional test-file change is an
owner-directed integration exception: fixed release-version assertions were
removed from `tests/artifact.test.ts`; the help banner now checks semantic
version shape, while the CI artifact job checks `--version` against
`package.json`.

## Security and recovery evidence

The developer explicitly waived Assignment 23. No new Stage 07 active security
probe was run, and this candidate must not be described as having passed a
Stage 07 AppSec review. The Stage 06.1 record remains relevant baseline
evidence for the unchanged installer security controls, but it is not a
substitute for fresh review of this materially changed candidate.

The 153-test suite includes the existing archive rejection, lifecycle,
symlink, manifest, ownership, recovery, source-trust and cross-harness tests.
Those automated checks are evidence for the exercised cases, not an
independent security assessment.

## Required verification

All commands below ran in the integrated release-candidate worktree.

| Command | Result |
| --- | --- |
| `node --version && npm --version` | `v24.14.1` / `11.12.1` |
| `npm ci` | Passed; 125 packages, zero audit vulnerabilities |
| `npm run build` | Passed |
| `npm run check` | Passed: typecheck, lint, formatting, reproducible build and 153/153 tests |
| `npm run build:check` | Passed |
| `node --test tests/cross-harness-smoke.test.mjs` | Passed: 13/13 |
| `shasum -a 256 scripts/install.mjs` | Matched `0bb0a03cc35573bd66e8391422c43809f5cc2bd787c2aef249fcecdd4e87e825` |
| `git diff --check 1f401005e1bc40e1e8bd461664cfaa7e24bfc3e0..HEAD` | Passed |
| `node scripts/install.mjs --help` | Passed; header reported `agent-toolkit installer 1.0.0` |
| `node scripts/install.mjs --version` | `1.0.0` |
| `git status --short` | Empty after each committed integration step |

The generated artifact has only `node:` imports. A copied standalone installer
ran from an isolated directory without `node_modules` or canonical source
siblings. The existing artifact and cross-harness lifecycle tests cover
Copilot, Claude Code and Codex installation boundaries. Assignment 22 recorded
local artifact-job dry-run counts of 24 Copilot changes, 24 Claude Code
changes and 25 Codex user-scope changes, each with zero conflicts.

The WS4 author ran all non-pinned documented installation examples in disposable
configuration roots and corrected the candidate output examples after the
version integration. The pinned v1.0.0 download cannot be executed until the
owner publishes the proposed tag.

## Owner decisions and release state

1. Findings F01–F11 are complete in the accepted Stage 06.1 implementation
   line.
2. Local source is selected only for a complete strict-marker checkout.
3. Empty-directory pruning stops at each allowlisted top-level directory and
   never removes the target root.
4. Manifest version 1 may carry an optional `source` record.
5. The release version is `1.0.0`; the proposed tag is `v1.0.0`.
6. Merge and branch retirement remain owner-controlled.
7. Claude Code and Codex runtime discovery and activation remain unverified.

The package remains private and no npm publication is configured.

## Known limitations and pending actions

- Stage 07 AppSec probes were waived; no Stage 07 security verdict exists.
- Claude Code and Codex runtime discovery, activation and enforcement are
  unverified in this project.
- Copilot discovery evidence is specific to Copilot CLI `1.0.129`.
- Multi-root Codex installation is not globally atomic, although per-root
  journals support recovery.
- Existing `0600` installed content from earlier versions is not rewritten
  solely to change its mode.
- Empty-directory pruning is best-effort and is not journalled.
- Recorded source provenance is informational and is not a signature.
- A party able to supply a complete fake local checkout already controls the
  installer code being executed.
- The remote GitHub archive CI path could not fetch the unpushed candidate;
  fork/SHA parity remains pending owner push and remote CI.
- The `v1.0.0` tag, GitHub Release, push and publication have not occurred.
- Do not run installers concurrently.

This record and its commit are ready for exact-SHA independent review. Approval
of that review is still required before the release candidate is accepted.
