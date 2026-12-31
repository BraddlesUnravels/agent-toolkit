# Token and rule audit — final implementation specification

> **Historical record.** Written against revision
> `6bfdbadcd5d7b4e0e59ff843f9ba529d1ca2c1e3`; paths and layout are obsolete.
> Not a current checklist.

## Status

**Decision: implement the accepted corrections below.**

This specification converts the verified portions of
`docs/reviews/token-rule-audit.md` into an implementation contract. It intentionally
does not approve the report as a whole.

This is the authoritative handoff for the implementation agent. Do not edit the
audit report `docs/reviews/token-rule-audit.md`; implement only this specification
against the baseline revision, preserving unrelated work.

Baseline:

- Repository: `BraddlesUnravels/agent-toolkit`
- Revision: `02c3f7d2dc2b74a1788223b2aac6c09b588e5c8e`
- CLI used for verification: GitHub Copilot CLI `1.0.129`
- Verification date: 29 December 2026

## Review of the audit

The audit is usable as discovery evidence, subject to these corrections:

1. **The patch mechanics are valid.** All five diff blocks apply in sequence to the
   audited revision. A clean `node --check scripts/install.mjs` and an installer
   dry run complete with 24 planned files and no conflicts.
2. **The malformed-glob, frontmatter, dead-file, link, installer-help and ignore
   findings are reproducible.**
3. **Brace globs are accepted by CLI 1.0.129.** `copilot instruction list --json`
   retains each brace expression as one pattern rather than splitting its internal
   commas. A representative file set showed no unintended loss except the audit's
   intentional removal of `*.rdb` and `*.aof`.
4. **Brace syntax is not documented in the official custom-instructions page.**
   It may be used, but only with representative runtime regression probes and a
   documented comma-separated fallback.
5. **Reject Patch B.** Its deduplication changes remove or relocate protections
   that are not redundant in practice. Keep the existing always-on research,
   regression-triage, focused-test, cleanup, API/database error-boundary and
   logging safeguards. Do not require a behavioral probe to justify deleting
   those rules for a small estimated token saving.
6. **The `--ref` help correction must preserve commit-SHA support.** Use `REF`
   or `BRANCH_TAG_OR_SHA`, not `BRANCH_OR_TAG`.
7. **The AppSec agent needs broad assessment tooling.** The `execute` alias
   provides access to command-line utilities such as `grep`, `curl` and `nmap`,
   while a strict MCP allowlist can exclude future or locally registered tools.
   Allow inherited tools, and enforce the non-modifying boundary through the
   agent prompt and runtime permissions rather than an incomplete tool list.
8. **The audit misses shell scripts.** For the intended workflow, `.sh`, `.bash`
   and `.zsh` need the application-security instruction. Bicep is already covered
   by the deployment instruction; Bun, MJS, CJS, Docker, workflow and YAML surfaces
   are covered after the intended glob corrections.

## Implementation decisions

### Apply

Implement these findings:

- Fix leading blank lines so frontmatter starts on line 1 in every instruction
  file.
- Correct the malformed API and async MJS/Java patterns.
- Use brace-compressed `applyTo` expressions from Patch A, after the verification
  in this specification passes.
- Add `.mts` and `.cts` coverage to application-security and error-handling
  guidance.
- Add `.cjs` coverage where JavaScript security and error-handling guidance
  applies.
- Add `.sh`, `.bash` and `.zsh` to application-security coverage.
- Keep existing Python, Java and API coverage unless a specific verified change
  narrows it. Do not expand application-security coverage to Java without a
  separate demonstrated Java use case.
- Preserve `database-persistence` error-propagation guidance for any file type
  not covered by `error-handling-logging`; do not assume that a skill or another
  instruction will activate.
- Add the AppSec safeguards in `F-01` and `F-13`.
- Add the independent-reviewer file-loading safeguard in `F-12`.
- Remove the six zero-byte tracked placeholder files:
  - `scripts/toolkit.mjs`
  - `scripts/copilot/catalog.mjs`
  - `scripts/copilot/operations.mjs`
  - `tests/activation.test.mjs`
  - `tests/installation.test.mjs`
  - `tests/path.test.mjs`
- Keep `scripts/copilot/paths.mjs` for now. Add a documented plan or remove it in
  a separate change once its intended ownership is clear.
- Remove the unused root `.agent-toolkit/manifest.json`; installer manifests belong
  under the selected installation destination.
- Apply the documentation, installer-help, licence-link and `.gitignore`
  corrections.
- Update `docs/activation-matrix.md` to match the final frontmatter and observed
  CLI behavior.

## Files in scope

Modify only these files unless a required verification result proves another file
must change:

- `.gitignore`
- `.agent-toolkit/manifest.json` (delete)
- `AUTHORING_PRINCIPLES.md`
- `README.md`
- `agents/appsec-engineer.agent.md`
- `agents/independent-reviewer.agent.md`
- `docs/activation-matrix.md`
- `scripts/install.mjs`
- all files under `instructions/` whose leading blank line or `applyTo` value
  requires the changes in this specification
- the six explicitly listed zero-byte files (delete)

Do not modify:

- core instruction bodies;
- API, database, TypeScript or UI instruction bodies;
- `scripts/copilot/paths.mjs`;
- skill bodies;
- the Coordinator agent;
- `docs/reviews/token-rule-audit.md`.

### Do not apply

Do not include these recommendations in the implementation:

- Do not retain a closed AppSec tool allowlist. The agent may need locally
  configured browser, networking, container, cloud or diagnostic tools that
  cannot be known when the profile is authored.
- Do not set `disable-model-invocation: true` on the Coordinator without evidence
  that automatic delegation is producing harmful routing.
- Do not remove `.tsx` and `.jsx` from database guidance while server components,
  route modules and server actions can contain real persistence access.
- Do not add the generic `skill` tool to the Coordinator as proposed by Patch E.
  If skill loading becomes necessary, design that change against the supported
  custom-agent `skills` frontmatter separately.
- Do not claim a measured model, billing or runtime-context saving. Token counts
  are a tokenizer proxy and the global context includes much more than toolkit
  text.
- Do not remove the core research-verification rule merely because a skill may
  contain equivalent guidance.
- Reject `F-07` through `F-11` and Patch B in full. Preserve the current core
  instruction wording, API/database error boundaries, TypeScript wording and UI
  wording. Any future proposal to compress them requires a separate finding
  supported by a demonstrated failure, not a token estimate.

## Required source changes

### 1. Instruction frontmatter

Use the Patch A brace-compressed patterns with these additions or corrections:

1. `application-security` must cover the currently supported TypeScript and
   JavaScript variants, Python, SQL, and shell scripts:

   ```yaml
   applyTo: "**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs,py,sql,sh,bash,zsh}"
   ```

2. `error-handling-logging` must preserve its current languages and cover their
   normal module variants:

   ```yaml
   applyTo: "**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs,py,java}"
   ```

3. The API and async MJS typos must be corrected as shown in Patch A.
4. Dependency, deployment, runtime-configuration, TypeScript, optional-value and
   UI patterns may use the Patch A brace forms.
5. Database patterns may remove `*.rdb`, `*.aof` and the redundant explicit
   `redis.conf` entry. Keep the rest of the source set unchanged.

If a CLI regression probe fails, replace only the affected brace expression with
its comma-separated expansion. Do not leave an unverified mixed result.

### 2. Core instruction text

No core instruction, API-contract, database-persistence, TypeScript or UI text
changes are required by this specification. `F-07` through `F-11` and all of
Patch B are rejected.

### 3. Custom agents

Update `agents/appsec-engineer.agent.md`:

```yaml
strict-tools-list: false
```

Remove the `tools` property so the agent inherits available tools. Preserve the
non-modifying responsibility in the prompt: inherited write-capable tools may be
used only for disposable assessment artifacts or explicitly authorised active-test
state, not to modify application source, tests or deployed configuration.

Add an explicit report requirement:

- If browser tooling is unavailable, list browser-dependent checks as
  untested; do not silently substitute source-only checks for live browser
  verification.
- If scope is ambiguous, do not probe the target; return the question to the
  caller when running as a subagent.

Update `agents/independent-reviewer.agent.md` so the reviewer opens changed files
through the file-reading tool rather than relying only on shell diffs. This is a
Copilot CLI-specific activation safeguard and should remain narrowly worded.

Do not grant the independent reviewer edit tools. The AppSec agent may inherit
edit-capable tools, but must not use them to implement fixes or change the
candidate under assessment.

### 4. Installer and documentation

Update:

- `README.md` to explain that the AppSec agent inherits available assessment
  tools and must report browser-dependent checks as untested when none are
  available.
- `README.md` to link to `LICENCE.md`.
- `scripts/install.mjs` help to state that private repositories are unsupported.
- The `--ref` help text to use `REF` or `BRANCH_TAG_OR_SHA`; code support for a
  full 40-character SHA must remain.
- `.gitignore` to use `.DS_Store`.
- `AUTHORING_PRINCIPLES.md` to document line-1 frontmatter and the always-present
  cost of descriptions and `applyTo` expressions.
- `docs/activation-matrix.md` to describe viewing as sufficient for path
  activation, update all final globs, remove resolved known-issue text, and
  document shell coverage.

Do not add a claim that the toolkit proves automatic agent or skill selection.

## Verification plan

### Execution order

1. Record `HEAD`, branch and initial worktree state.
2. Apply frontmatter and `applyTo` corrections.
3. Apply AppSec and reviewer agent changes.
4. Delete the six zero-byte files and the root manifest.
5. Update installer help and documentation to the resulting behavior.
6. Run static checks and installer dry-run verification.
7. Run the glob and agent probes.
8. Review the final diff against the exclusions above.
9. Report the exact revision, changed files, checks, probe outcomes and any
   unresolved verification gap.

### Static verification

Run after the implementation:

1. `git diff --check`
2. `node --check scripts/install.mjs`
3. Confirm every agent, skill and instruction file starts with `---` on line 1.
4. Run an isolated `COPILOT_HOME` installer dry run and require:
   - 24 planned component files
   - zero conflicts
5. Run `copilot instruction list --json` in a disposable repository installation
   and inspect the exact parsed `applyTo` arrays.
6. Confirm no tracked file is a zero-byte placeholder after the intentional
   removals.
7. Confirm `scripts/copilot/paths.mjs` is the only retained unreferenced scaffold
   module and record its pending disposition.
8. Confirm the licence link target exists.
9. Confirm the final diff contains no token-savings claim that is presented as
   measured runtime or billing savings.

### Glob regression matrix

In Copilot CLI 1.0.129, run fresh-session probes and require the named instruction
to load:

| Fixture | Required instructions |
| --- | --- |
| `fixture.mjs` | API contracts, security, async reliability, error handling, optional values |
| `fixture.ts` | Existing TypeScript/backend set |
| `fixture.tsx` | Existing TypeScript/UI set, including database guidance |
| `fixture.mts` / `fixture.cts` | TypeScript, optional values, security, error handling |
| `fixture.cjs` | Security, error handling, optional values |
| `fixture.sh` / `fixture.bash` / `fixture.zsh` | Application security |
| `main.bicep` | Deployment/runtime |
| `.github/workflows/deploy.yml` | Dependency/CI security and deployment/runtime |
| `bun.lock` | Dependency/CI security |
| `docker-compose.dev.yml` | Deployment/runtime |
| `notes.txt` | No path-scoped engineering instruction |

Also verify:

- `firestore.indexes.json`, `.env.example`, `build.gradle.kts` and `redis.conf`
  retain their expected instruction coverage.
- Removing `*.rdb` and `*.aof` is intentional and documented.

### Agent gates

1. Start the AppSec agent with browser, shell and diagnostic tools available:
   they must be present, and the agent must not modify application source.
2. Start the AppSec agent without browser tooling: it must report browser-dependent
   checks as untested.
3. Delegate the AppSec agent an ambiguous target: it must send no probe and return
   the scope question.
4. Delegate a two-file review to the independent reviewer: it must open both
   changed files and receive their path-scoped instructions.

## Completion criteria

The implementation is complete only when:

- every verified defect in scope has an applied, reviewable change;
- the static checks and applicable runtime matrix pass;
- Patch B and `F-07` through `F-11` remain rejected;
- the activation matrix describes the implemented state;
- inherited AppSec tools preserve the prompt-level no-source-change boundary;
- the six identified empty placeholder files are absent; and
- no unverified claim is made that skills or agents are automatically selected.

## Residual decisions

The following remains outside this specification:

- whether `scripts/copilot/paths.mjs` will become the canonical installer path
  helper or be removed;
- whether the Coordinator should ever receive direct skill selection;
- whether any future file-type expansion beyond the user's practical TypeScript,
  JavaScript, MJS/CJS, shell, Bun, Docker, Bicep and YAML workflow set is
  necessary.
