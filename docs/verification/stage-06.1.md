# Stage 06.1 corrective verification

Status: **Verification pending — not independently accepted.**

## Revision and environment

| Item | Value |
| --- | --- |
| Base | `738107e99eaf287600c16c11bce40aca3c2d6ddf` |
| Tested implementation candidate | `bf4879824b4ebfffc4867c8bfd2d85f2d775e1c1` |
| Node.js | `v24.14.1` |
| npm | `11.12.1` |
| Generated installer SHA-256 | `21a56f0c19f5b4d2c81e1ef65f6a112e7c26f00f174a535e7e0f752cff134f82` |

The implementation candidate is the final integrated code and artifact revision
before this evidence record. The security and independent-review target is the
commit that contains this record.

## Integrated changes

- WS1 extracted conservative native identity readers, made TOML string scanning
  escape-aware, recognized quoted YAML keys, rejected ambiguous/duplicate YAML
  declarations, and added file-specific identity errors.
- WS2 made content writes umask-governed with a `0644` requested mode, retained a
  private `0600` manifest, pruned only empty directories below allowlist
  prefixes, added actionable manifest/journal errors, and made harness-root
  collision detection symmetric and consistent for empty environment values.
- WS3 restricted automatic local acquisition to a complete toolkit checkout,
  added installer versioning, archive commit provenance, manifest `source`
  records, source-aware reports, explicit empty-target diagnostics, full-SHA
  normalization, and clear abbreviated-SHA rejection.
- Coordinator-only integration updated the two WS1-owned Claude location
  assertions to reflect WS2's added Codex conflict roots. No integration
  ownership conflict changed production behaviour.

All generated output remained byte-stable outside the standalone installer:
`tests/fixtures/copilot-render-golden.json` is unchanged.

## Verification commands

| Command | Result |
| --- | --- |
| `node --version && npm --version` | `v24.14.1` / `11.12.1` |
| `npm ci` | Passed; zero audit vulnerabilities |
| `npm run check` | Passed: typecheck, lint, format, reproducible build and 153/153 tests |
| `npm run build:check` | Passed |
| `node --test tests/cross-harness-smoke.test.mjs` | Passed: 13/13 |
| `git diff --check 738107e99eaf287600c16c11bce40aca3c2d6ddf..HEAD` | Passed |
| `node scripts/install.mjs --version` | `0.5.0` |
| `node scripts/install.mjs --help` | Passed; help header and `BRANCH_TAG_OR_FULL_SHA` verified |
| `shasum -a 256 scripts/install.mjs` | Matched the hash above |
| `git status --short` | Empty after the artifact commit and verification |

## Original regression probes

All probes used the committed artifact with fresh `HOME`, `COPILOT_HOME`,
`CLAUDE_CONFIG_DIR`, `CODEX_HOME`, and project roots.

| Finding | Before at base | After |
| --- | --- | --- |
| F01 | Escaped quote in a valid TOML identity blocked Codex installation | `API \"reviewer\"` installed with `0 conflict(s)` |
| F02 | Quoted YAML `name` missed the collision | `ERROR: Native name collision: agents/mine.md declares "coordinator"` |
| F03 | Folded scalar error omitted file and target | Error names `agents/bad.md`, the target root, and repair/move guidance |
| F04 | Content files used mode `0600` | With umask `022`, content was `0644` and the manifest was `0600` |
| F05 | Fake canonical directories selected local injected content | NOTE printed once; remote source fetched; no fake local content installed |
| F06 | Uninstall left 13 empty directories | Only `.github`, `.github/agents`, `.github/skills`, and `.github/instructions` remained |
| F07/D4 | Output used only the ref and the manifest had no provenance | Output and manifest recorded the resolved 40-character commit and installer `0.5.0` |
| F08 | Corrupt manifest error lacked path and recovery guidance | Error included absolute manifest path, repair policy, and recovery anchor |
| F09 | Empty status/verify did not explain the result | Both printed `No toolkit installation recorded`; verify also printed its failure reason |
| F10 | Empty `COPILOT_HOME` allowed Claude to reuse Copilot's default root | Installation failed with `Harness user roots resolve to the same directory` |
| F11/I4 | Uppercase full SHA was treated as a ref and short SHA guidance was absent | Uppercase normalized to lowercase; short SHA produced the required full-SHA error; null bodies are rejected |

## Per-finding test inventory

| Finding(s) | Regression coverage |
| --- | --- |
| F01/F02/F03 | `tests/native-identity.test.ts` TOML escape, multiline, oracle, literal, validation, YAML quoted-key, unsafe-key, duplicate-key, and scalar tests; lifecycle tests in `tests/claude-code.test.ts` and `tests/codex.test.ts` |
| F04 | `tests/shared-lifecycle.test.ts`: fresh/update/restrictive-umask content and private manifest mode cases |
| F06 | `tests/shared-lifecycle.test.ts`: uninstall pruning, user-file preservation, stale removal, and symlink safety |
| F08 | `tests/shared-lifecycle.test.ts`: corrupt JSON, schema-invalid manifest, and interrupted-operation guidance |
| F10 | `tests/harness-locations.test.ts`: empty-string fallback, three collision directions, and distinct defaults |
| F05 | `tests/source-trust.test.ts`: fake checkout, each unsafe/missing marker, and explicit remote-source controls |
| F07/D4 | `tests/source-trust.test.ts`: pax commit parsing/extraction, source output, manifest compatibility/validation, local source, and version/help |
| F09 | `tests/source-trust.test.ts`: empty target, modified-file verify summary, and remote/local/legacy source lines |
| F11/I4 | `tests/source-trust.test.ts`: uppercase full SHA, abbreviated SHA, and null response body |
| SEC-002 | `tests/claude-code.test.ts`: ANSI/control characters in identity paths are rendered inert |
| SEC-003 | `tests/source-trust.test.ts`: CLI and manifest repository validation reject traversal-shaped values |
| SEC-004 | `tests/source-trust.test.ts`: `package.json` size boundary and duplicate-key rejection |

## Independent security assessment

Assignment 14 completed against
`703317fdf302d60cd2f03f2cd3d6c372a0a2025a`.

| Finding | Severity | Disposition |
| --- | --- | --- |
| S061-SEC-001 | Medium | **Accepted by the project owner on 2026-12-31.** The preflight/application directory-swap TOCTOU risk is accepted as proportionate to the current local checkout/install threat model and operating requirements. |
| S061-SEC-002 | Low | Fixed in `430ff61a15ac88f0f6d7b25b989aa646df666023`: control characters in native identity paths are escaped. |
| S061-SEC-003 | Low | Fixed in `84200824a731dc87da55be3092635f6927fbe078`: manifest repository provenance uses strict shared CLI validation. |
| S061-SEC-004 | Low | Fixed in `84200824a731dc87da55be3092635f6927fbe078`: local marker files are bounded to 64 KiB and duplicate JSON keys are rejected. |

The accepted S061-SEC-001 limitation requires a concurrently executing process
with write access to an installer target's parent directory to replace a
validated directory with a symlink between preflight and application. It is not
mitigated by this candidate and remains a documented residual risk. The
security assessment otherwise confirmed the F04/F05/F06/F07/D4 boundary
controls described in its report.

The WS1 and WS3 "fails on base" cases were run against the exact base and
failed there. WS2 recorded 11 regressions failing at base; its four
safety/control cases passed at base. The first WS1 extraction commit was
verified behaviour-neutral apart from the expected generated-artifact mismatch
after restoration.

## Integration resolutions

1. Cherry-picked WS1 extraction and fix commits.
2. Cherry-picked WS2. One existing Claude root assertion expected only the
   Copilot conflict root; the coordinator updated it to include Codex
   `~/.codex` and `~/.agents`, exactly as required by the ownership exception.
3. Cherry-picked WS3 without additional conflict resolution.
4. Regenerated `scripts/install.mjs` only after all source commits were
   integrated and committed it separately.

## Known residual risks

- F05 accepted risk: a party able to supply a complete fake checkout, including
  `package.json`, `src/main.ts`, and the installer inside `scripts/` or `src/`,
  already controls the code being executed.
- F04 does not repair existing `0600` content files. They retain that mode until
  rewritten; the later user documentation must describe the manual `chmod`
  remedy.
- Empty-directory pruning is best-effort and is not journalled. If interrupted,
  rerunning leaves at most empty directories behind.
- This record does not constitute independent security or correctness approval.

## Acceptance addendum (recorded in Stage 07)

`S061_ACCEPTED_SHA=1f401005e1bc40e1e8bd461664cfaa7e24bfc3e0`

The project owner explicitly accepted this Stage 06.1 SHA on 2026-12-31 as
the Stage 07 base. This is an **owner acceptance record**, not an independent
correctness-review verdict. No prior independent Stage 06.1 correctness
verdict exists.

<!-- PENDING: Stage 06.1 Independent Review verdict text and reviewer ID were not supplied and do not exist as a prior acceptance record. -->
