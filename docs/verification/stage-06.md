# Stage 06 — Cross-harness integration verification record

**Pinned Stage 05 base:** `eeb592a2e6122a98fcfcf175c408c58800cdff6d`
**Source branch at base:** `feat/codex-adapter`
**Stage 06 worktree:** isolated detached checkout, then locally committed for SHA-pinned review
**Review:** **Verification pending — not independently accepted.**
**Integration accepted SHA:** not assigned. Stage 07 is not authorised by this record.

## Predecessor review qualification

`docs/adapters/codex.md` reports two independent-review cycles of a pre-commit
working-tree candidate and successful Node 24 checks (87 tests). It also leaves
`CODEX_ACCEPTED_SHA` unset. No attributable verdict approving the exact
committed Stage 05 SHA was present in the bundle, so predecessor acceptance
remains pending. The committed Stage 05 adapter itself is present.

## Inventory and shared boundaries

- ToolkitIR v1 compiles **3 agents, 15 standards and 6 skills**.
- The fixed adapter registry contains `copilot` (default), `claude-code` and
  `codex`; an unknown harness fails before target writes.
- Pure renderers return native bytes, target roots, compatibility coverage and
  activation requirements. Installation, manifests, hashes, journals and
  preflight remain in the common lifecycle.
- Copilot and Claude use one physical target root per scope. Codex uses distinct
  `.agents` and `.codex` roots. Codex standards require `--accept-degraded` and
  remain inactive references until manually adopted in `AGENTS.md`.

## Supported-toolchain verification

Executed on:

- **Node v24.14.1**
- **npm 11.12.1**

| Command | Result |
| --- | --- |
| `npm ci` | Passed |
| `npm run build` | Passed |
| `npm run check` | Passed; typecheck, lint, format, build reproducibility and **100/100 tests** |
| `npm run build:check` | Passed |
| `git diff --check` | Passed |
| `node --test tests/cross-harness-smoke.test.mjs` | **13/13 passed** |
| `node scripts/install.mjs --help` | Passed |

The build did not change `scripts/install.mjs`; `build:check` confirmed the
generated installer is byte-identical to a fresh build. The smoke suite copied
the installer into a directory without `node_modules` or canonical source and
successfully exercised `--help`, `status` and `verify` against an installed
Codex project.

## Six-scope lifecycle evidence

All lifecycle operations ran with disposable `HOME`, `USERPROFILE`,
`COPILOT_HOME`, `CLAUDE_CONFIG_DIR`, `CODEX_HOME` and project paths.

| Harness | User scope | Project scope | Physical roots / managed files |
| --- | --- | --- | --- |
| Copilot CLI | Passed | Passed | 1 / 24 |
| Claude Code | Passed | Passed | 1 / 24 |
| Codex | Passed | Passed | 2 / 25; degraded semantics acknowledged |

Each scope checked:

- zero-write dry-run and exact physical roots;
- owned file hashes and the version 1 manifest;
- idempotent reinstall, `status`, and `verify`;
- modification conflict protection and canonical-source update;
- uninstall, repeated uninstall and unmanaged-file survival;
- user-owned `AGENTS.md`, plus `copilot-instructions.md`, `CLAUDE.md` or
  `config.toml` as applicable.

The source-level suites additionally covered status/verify without recompiling
source, manifest validation, target-root overlap, ancestor/descendant planned
paths, symlink traversal, case-fold collisions, multi-root preflight, stale
journal recovery, malformed archives, remote archive data boundaries, and
required `unsupported` or `degraded` compatibility policy.

Negative integration tests additionally asserted:

- no earlier-root writes after a late Codex collision;
- unknown-harness rejection without target creation;
- invalid canonical metadata without writes;
- corrupted ownership hashes without managed-file changes;
- source-free standalone installer execution.

These filesystem checks establish installed content and lifecycle protection;
they do not establish harness discovery, model activation or model compliance.

## Copilot CLI native observations

**GitHub Copilot CLI 1.0.129** was the only available authenticated harness.
Its `--help`, current instruction docs and current custom-agent docs were
checked. All runtime work used isolated `COPILOT_HOME` directories and disposable
projects.

- **Discover, user and project:** `copilot instruction list` discovered all
  15 rendered project or personal instruction sources, and `copilot skill list`
  discovered all 6 project or personal skills.
- **Activate agents, explicit:** `copilot --agent independent-reviewer`
  selected the installed reviewer at both user and project scope.
- **Activate agents, inferred:** in a fresh project-scoped session, a request
  to review a completed one-line candidate spontaneously delegated to
  `independent-reviewer`; its verdict was **Verification pending** because no
  exact revision or acceptance evidence was available.
- **Activate standards:** in a small authenticated implementation task, the
  model created `sample.test.mjs` with `it("should return 6 when given 3", …)`.
  The generated test subsequently passed under `node --test`.
- **Enforce tool restrictions:** a non-destructive shell probe was denied when
  `--deny-tool shell` was supplied, while the allowed write created only the
  requested disposable test file. This proves CLI permission enforcement for
  that invocation, not enforcement by Markdown agent instructions.
- **Not observed:** a complete matching/nonmatching file matrix, explicit skill
  invocation, every custom-agent tool list, and native permission behavior for
  all agents.

## Other harnesses and limitations

`claude` and `codex` executables were unavailable. Their render/install,
compatibility and filesystem lifecycle evidence passed, but discovery,
activation and enforcement remain **unverified**. Official Claude and Codex
documentation was checked for memory/rules, agent skills and Codex CLI
configuration, without substituting that documentation for a live observation.

The four-phase matrix is in [activation-matrix.md](../activation-matrix.md).
For Codex standards, `REFERENCE.md` content is deliberately inactive; any
`AGENTS.md` adoption must be shown separately and manually.

## Required remaining gates

1. Submit the final exact candidate revision to a different
   `independent-reviewer` in a separate checkout. Record its attributable
   verdict and re-review every material amendment.
2. Establish or obtain an independently attributable verdict for the exact
   Stage 05 committed SHA; pre-commit review evidence is not sufficient.
3. Perform authenticated Claude Code and Codex runtime observations on a
   supported runner, or retain their discovery/activation/enforcement status as
   unverified.
4. Do not set `INTEGRATION_ACCEPTED_SHA` or commence Stage 07 until the exact
   candidate has an approval and prerequisite review gates are resolved.

No remote Git operations, publication, release, or owner-home configuration
changes were performed.

## Acceptance addendum (recorded in Stage 07)

`CODEX_ACCEPTED_SHA=eeb592a2e6122a98fcfcf175c408c58800cdff6d`

`INTEGRATION_ACCEPTED_SHA=738107e99eaf287600c16c11bce40aca3c2d6ddf`

Separate independent reviewers issued the Codex and integration verdicts in
the owner's Copilot CLI sessions. The Stage 06 author session was
`1b7c2d57-31d6-4899-b1f3-8d24d98f0085`. No reviewer record file was committed
at the time. The owner confirmed Stage 06 complete on 2026-12-31.

This addendum records those later acceptance decisions and supersedes the
original "Verification pending" statements above. The original text is
retained as the append-only contemporaneous record.
