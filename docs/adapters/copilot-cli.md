# GitHub Copilot CLI adapter: design and refactor plan

**Status:** proposed; nothing in this document is implemented.
**Decision:** every harness adapter is a module in `scripts/adapters/`, including Copilot (`scripts/adapters/copilot.mjs`). `scripts/install.mjs` keeps the harness-neutral lifecycle and loads the selected adapter from the `adapters/` directory beside it. Characterisation tests protect current behaviour before any code moves. Do not extract shared utility modules, add a registry or add a generator.

Evidence labels used throughout:

- **Documented**: stated in the official GitHub Docs pages listed in [section 2.4](#24-verified-documentation).
- **Observed**: seen in the disposable probes described in [section 2.5](#25-probe-evidence) (Copilot CLI 1.0.129, macOS, Node.js 24.14.1). It holds for that version and platform only.
- **Unproven**: needs a runtime check before anyone relies on it.

Line references are to the working-tree `scripts/install.mjs` (902 lines) at the time of writing. Re-check them before editing, because the file has uncommitted changes.

## 1. Intent and scope

Make GitHub Copilot CLI the first replaceable adapter. Canonical agents, skills and instructions stay where they are. Everything that only makes sense for one harness lives in that harness's module under `scripts/adapters/`; Copilot gets no special treatment. A reader can find, replace or compare the Copilot adapter with the [Claude Code](claude-code.md) and [Codex](codex.md) adapters in the same place, and `install.mjs` contains no harness-specific paths.

The canonical format *is* Copilot's native format. The Copilot adapter is therefore thin: it resolves the Copilot root, declares the managed directories and renders each file as itself. Most of the installer is already harness-neutral, and the work is mainly moving a few lines and naming the seam, not translation.

### Strengths to preserve

These properties exist and work (Observed unless stated). The refactor must not weaken any of them.

1. **No clone, no dependencies.** A user can download the installer with `curl` and run it with Node.js alone (README lines 14–38). After this change the download is **two files** instead of one ([section 7.3](#73-proposed-behaviour-changes)); there is still no clone, `npm install`, build step or package.
2. **All-or-nothing planning.** Every conflict is reported, nothing is written when any conflict exists, and the exit code is 1.
3. **No silent replacement.** New files are created by writing a temporary file and calling `link()`, which fails if the destination exists. Updates check the hash again immediately before an atomic rename (`applyPlan`, lines 726–781).
4. **Ownership by hash.** `.agent-toolkit/manifest.json` records each managed path and its SHA-256. Unmanaged or locally modified files are never overwritten or deleted.
5. **Per-file journal.** `pending` records one in-flight write or delete. The next mutating run reconciles it or refuses with "Interrupted operation conflict" (`resume`, lines 640–658).
6. **Symlink rules.** A symlinked root such as `COPILOT_HOME` is followed to its physical directory. A symlink anywhere below the root is rejected (`physicalDirectory`, `destination`).
7. **Bounded remote source.** A public GitHub archive is limited to 20 MB compressed and 100 MB unpacked. Only regular-file entries are read; other entry types are skipped. Each entry loses its first path segment, must pass the path checks, and may not repeat. No token is sent. **The archive supplies content only, never code.**
8. **Dry run** prints the same plan and writes nothing, including the manifest.
9. **Strict source validation** happens before any planning.

### MVP

- `scripts/adapters/copilot.mjs`: a small, dependency-free module that owns the Copilot root, managed top-level directories, rendering and output label.
- `loadAdapter` in `install.mjs`, which loads adapters only from the local `adapters/` directory beside the script.
- A `node:test` regression suite that runs the real script as a child process and needs no network, plus direct unit tests for the adapter module.
- Two small defect fixes that the probes demonstrated ([section 7.3](#73-proposed-behaviour-changes)).
- Removal of the unused `scripts/copilot/paths.mjs` and two dead helpers.
- Opt-in discovery tests that use `copilot skill list --json` and `copilot instruction list --json`.
- README and `installation.md` updated for the two-file download.

### Non-goals

- Extracting shared utility modules (paths, manifest, archive, planner) out of `install.mjs`, a package, a build step, a plugin registry, schema engine or universal generator.
- New flags, commands or configuration files, or a manifest format change. The `--harness` flag belongs to the sibling adapter plans ([section 9](#9-interaction-with-the-sibling-adapters)).
- Loading adapter code from the network or from the source archive.
- Changing canonical content, including the brace globs in `applyTo` or frontmatter fields.
- `--force`, merge tooling or adopting files installed by hand.
- Managing `copilot-instructions.md`, `AGENTS.md`, MCP configuration, permissions, hooks or credentials.

### Assumptions

- Node.js 20 or later, as the README states. Built-in `fetch`, dynamic `import()`, `node:test` and `--import` are all available from Node 20.
- The toolkit remains public; private repositories stay unsupported.
- One installer runs at a time per target. There is no lock, and README line 103 already says so.

## 2. Baseline and evidence

### 2.1 Repository

- HEAD: `02c3f7d2dc2b74a1788223b2aac6c09b588e5c8e`, the only commit ("initial commit").
- The working tree has substantial uncommitted, user-owned changes. They include content edits, a help-text edit in `install.mjs` (`--ref BRANCH_TAG_OR_SHA`; private repositories are unsupported), the deletions listed below, and untracked `docs/adapters/` and `docs/reviews/`. This plan is based on the working tree.

### 2.2 Implemented versus incomplete

| Path | State | Notes |
| --- | --- | --- |
| `scripts/install.mjs` | **Implemented**, 902 lines | The whole working installer. No exports; it runs `main()` on load (line 899) |
| `scripts/copilot/paths.mjs` | Implemented but **unused** | Nothing imports it. It diverges from the installer: `assertSafeDestination` rejects a symlinked root, but the installer supports one; it does not resolve the physical root; it adds a `baseline` path the installer never uses. `docs/activation-matrix.md` lists its fate as undecided |
| `scripts/toolkit.mjs`, `scripts/copilot/catalog.mjs`, `scripts/copilot/operations.mjs` | Zero-byte placeholders at HEAD; **deleted** in the working tree | Nothing implemented |
| `tests/activation.test.mjs`, `tests/installation.test.mjs`, `tests/path.test.mjs` | Zero-byte placeholders at HEAD; **deleted** in the working tree | There are **no tests**. `tests/` is an empty directory |
| `.agent-toolkit/manifest.json` (repository root) | A stray empty v1 manifest at HEAD; **deleted** in the working tree (empty directory left) | It was not an installer fixture |
| `install.mjs`: `SHA1` (line 36), `gitBlobSha` (lines 235–240) | Dead code | Neither is referenced |
| No `package.json` | — | Tests must run with bare `node --test` |

Canonical content, all with frontmatter starting on line 1:

- **3 agents:** `agents/{coordinator,independent-reviewer,appsec-engineer}.agent.md`.
- **6 skills:** `skills/<id>/SKILL.md`, with no other files: architecture-readiness, engineering-investigation, database-change, ssr-response-verification, repository-scaffolding and azure-infrastructure.
- **15 instructions:** 4 core with `applyTo: "**"`, 8 engineering, and 3 languages-and-frameworks.

### 2.3 Current flow

```text
main (783)
├─ parseArgs (47)                          command + flags, cross-flag validation
├─ targetRoot (174)                        project: <repo>/.github ; user: $COPILOT_HOME or ~/.copilot
│   └─ physicalDirectory (140)             follow a symlinked root, reject broken links
├─ readManifest (566)                      v1; files{path: sha256}; pending{action,path,before,after}
├─ status | verify (794–818)               OK / MISSING / MODIFIED / PENDING; verify exits 1 if empty or bad
├─ pending? dry-run → error; else resume (640)
├─ install:
│   ├─ hasLocalSources (310) ? localSource (320) : remoteSource (442)
│   │     readLocalTree (279), wantedSource (267) | archiveFiles (371), tarText, paxFields
│   ├─ validateSources (488)               agents, skills, instructions → Map<path, bytes>
│   └─ installPlan (660)                   CREATE / UPDATE / REMOVE obsolete owned / CONFLICT
├─ uninstall: uninstallPlan (704)          REMOVE owned / CONFLICT modified
├─ print plan; conflicts → exit 1; dry run → stop
├─ applyPlan (726)                         destination (212) + managedPath (194); journal; link/rename/unlink
└─ uninstall with no files left → unlink manifest, rmdir .agent-toolkit (881–891)
```

### 2.4 Verified documentation

Accessed 29 December 2026. GitHub Docs is the authority. Where the built-in help in 1.0.129 adds detail, it is labelled Observed.

| Page | Facts used |
| --- | --- |
| [Creating custom agents for Copilot CLI](https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/create-custom-agents-for-cli) | Personal `~/.copilot/agents/`, project `.github/agents/`; `/agent` and `--agent <id>` invocation |
| [Custom agents configuration](https://docs.github.com/en/copilot/reference/custom-agents-configuration) | `description` is required; tool aliases `execute`, `read`, `edit`, `search`, `agent`, `web`, `todo`; unknown tools are ignored; `disable-model-invocation` is described in a cloud-agent context |
| [Adding agent skills for Copilot CLI](https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/add-skills) | `SKILL.md` with `name` and `description`; locations; `/skills list`, `/skills reload`, `/skills get` |
| [Adding custom instructions for Copilot CLI](https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/add-custom-instructions) | `.github/instructions/**/*.instructions.md` and `$HOME/.copilot/instructions/**`; `applyTo`; `/instructions` |
| [CLI command reference](https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-command-reference) | Skill, agent and instruction location tables; priority orders; `COPILOT_HOME`; `copilot skill list`, `copilot instruction list`; `/env`; `/skills info` |

Facts that shape the adapter:

- **Agents (Documented).** The agent ID comes from the filename, not `name`. Subdirectories become `--` in the ID. Personal agents take precedence over project agents. Search order: `~/.copilot/agents`, then `.github/agents` from the start folder up to the git root, then `.claude/agents`. Agents are found in the start folder and its parents, not subfolders. `COPILOT_HOME` replaces `~/.copilot`.
- **Agent fields (Documented, with a gap).** The CLI reference's field table lists `infer`, not `disable-model-invocation` or `strict-tools-list`. **Observed:** `copilot help agents` in 1.0.129 lists `disable-model-invocation`, `user-invocable`, `strict-tools-list`, `include-custom-instructions`, `skills` and `hooks`, and says other fields are ignored with a warning.
- **`strict-tools-list` (Documented):** it removes default tools only when the agent runs as a delegated subagent.
- **`include-custom-instructions` (Documented):** defaults to false. It covers repository-wide files (`copilot-instructions.md`, `AGENTS.md`, `CLAUDE.md`). **Unproven:** whether path-scoped `*.instructions.md` files or user-scope instructions reach a subagent.
- **Skills (Documented).** `name` is required, at most 64 characters (letters, digits, `-`, `_`, `.`, `:` and spaces). `description` is required, at most 1024 characters. The first match wins in this order: `.github/skills`, `.agents/skills`, `.claude/skills`, parent `.github/skills`, `~/.copilot/skills`, `~/.agents/skills`. **Project skills override personal skills, the opposite of agents.**
- **Instructions (Documented).** User and repository instructions are combined with no precedence. Identical copies are deduplicated only for repository-wide and agent files, not for `*.instructions.md`. `applyTo` is a comma-separated list of globs; **brace expansion is not documented**. A change needs a new or resumed session.
- **Inconsistencies in the documentation (Documented):** the how-to uses `/skills get` and the reference uses `/skills info` (README and `installation.md` use `get`); the subagent depth default is given as 6 in one place and 4 in another (not used here).

### 2.5 Probe evidence

Disposable directories under `/tmp` with an isolated `COPILOT_HOME`, a temporary git project and an empty git repository. The list commands needed no authentication. All probe directories were deleted afterwards.

| # | Probe | Result (Observed) |
| --- | --- | --- |
| P1 | `install --scope user --dry-run`, then `install` | 24 changes each; nothing written by the dry run |
| P2 | Repeat `install` | `0 change(s), 0 conflict(s)` |
| P3 | `verify` after install | Exit 0; 24 `OK` lines |
| P4 | `install --scope project --repo <git repo>` | 24 changes under `<repo>/.github` |
| P5 | `copilot instruction list --json` in the project with both scopes installed | 30 entries: 15 repository and 15 user, **no deduplication**. Core files have no `applyTo`. Brace globs are kept and split only on top-level commas (api-contracts: 2 patterns; database-persistence: 4) |
| P6 | `copilot skill list --json` in the project | 6 skills with source `project`. The user copies are shadowed and not listed |
| P7 | `copilot skill list --json` in an empty repository | 6 skills with source `personal-copilot`, plus 3 built-in skills |
| P8 | Agent discovery | No non-interactive list command. Use `/agent`, `/env` or `copilot --agent <id> -p …` |
| P9 | A managed file was edited, then `install` | `CONFLICT …: modified since installation` on stderr; `0 change(s), 1 conflict(s)`; exit 1; `verify` exit 1 |
| P10 | `uninstall --dry-run` with one modified file | 23 `REMOVE`, 1 `CONFLICT`, exit 1, nothing removed |
| P11 | An unmanaged file at a destination | `CONFLICT …: existing unmanaged file`; exit 1; the file is untouched |
| P12 | `skills` under the root is a symlink | `ERROR: Symlink inside destination: …`; exit 1 |
| P13 | `COPILOT_HOME` is a symlink to a directory | Followed; `Target:` prints the physical path |
| P14 | `COPILOT_HOME=rel` | `ERROR: COPILOT_HOME must be an absolute path`; exit 1 |
| P15 | `--repo` with user scope; `--dry-run` with `verify`; `install --help`; a missing repository | Each prints `ERROR: …` and exits 1. `--help` is accepted only as the command itself (`node install.mjs --help`) |
| P16 | A `pending` journal entry, then `install --dry-run` | `ERROR: Pending operation; rerun without --dry-run to reconcile`; exit 1 |
| P17 | Same, then `verify` | `PENDING <path>`, exit 1 |
| P18 | Pending write where the file still matches `before` | Reconciled; `pending` becomes `null`; exit 0 |
| P19 | Pending write where the file matches neither `before` nor `after` | `ERROR: Interrupted operation conflict: <path>`; exit 1 |
| P20 | Manifest `version: 2` | `ERROR: Invalid ownership manifest`; exit 1 |
| P21 | `uninstall` with all files unmodified | 24 changes; manifest and `.agent-toolkit` removed; unrelated directories (`logs`) kept |
| **P22** | **`uninstall --scope user` on a root with no manifest** | **Prints `0 change(s), 0 conflict(s)`, then `ERROR: ENOENT … unlink '…/.agent-toolkit/manifest.json'`; exit 1.** The dry run exits 0 |
| **P23** | **A checkout whose `SKILL.md` starts with one blank line** | **Validation passes (it validates normalised text) and the raw bytes are installed. Copilot then reports "failed to load … missing or malformed YAML frontmatter" and lists only 5 toolkit skills** |

P22 and P23 are demonstrated defects ([section 7.3](#73-proposed-behaviour-changes)).

## 3. Design choice

The project direction is that **every adapter, Copilot included, lives in `scripts/adapters/`**. The remaining question is how much else moves and how the standalone download keeps working.

| Criterion | A. Extract adapters and shared utilities into modules | **B. Adapter modules only; lifecycle stays in `install.mjs` (chosen)** | C. Copilot adapter inside `install.mjs` (superseded) |
| --- | --- | --- | --- |
| All harness code under `scripts/adapters/` | Yes | **Yes** | No: Copilot is a special case |
| Standalone download | Many files, or a bundler | **Two files** | One file |
| Change size | Large move; every function changes location | **One new module of about 30 lines; about 8 edits in `install.mjs`** | About 40 lines moved inside one file |
| Regression risk | High, because no tests exist today | **Low, with M0 tests in place first** | Low |
| Fit with the Claude Code and Codex plans | Conflicts with their standalone `install.mjs` | **Matches their `scripts/adapters/<name>.mjs` layout; Copilot stops being `null`** | Matches, with a Copilot special case |
| Adapter unit testing | Direct imports | **Direct imports of the adapter; child processes for the lifecycle** | Child processes only |

**Choose B.** It puts every harness in one predictable place, keeps the proven lifecycle code where it is, and costs the standalone user one extra `curl` line. Shared utilities stay in `install.mjs` because they have exactly one consumer: adapters return data and never call the lifecycle.

Ways to keep a one-file download were considered and rejected:

- **Bundling `install.mjs` with its adapters in a build step.** Adds tooling, a generated file to review and a way for the committed bundle to drift from its sources.
- **Loading adapter code from the downloaded archive at runtime.** `--github` and `--ref` choose that archive, so the installer would execute code from any repository a user names. Adapter code must come only from files the user downloaded and reviewed.

**Reconsider A** only if two or more adapters need to share code beyond the adapter contract, such as their own manifests or source validation, or if the project starts publishing a release asset so a multi-file download costs nothing.

## 4. Architecture

### 4.1 Data flow

```mermaid
flowchart LR
  subgraph Canonical["Canonical sources"]
    A["agents/*.agent.md (3)"]
    S["skills/&lt;id&gt;/SKILL.md (6)"]
    I["instructions/**/*.instructions.md (15)"]
  end

  subgraph Installer["scripts/install.mjs (harness-neutral)"]
    LOAD["loadAdapter(id)<br/>local file only"]
    SRC["Source selection<br/>localSource | remoteSource"]
    VAL["validateSources<br/>canonical rules"]
    PLAN["installPlan / uninstallPlan"]
    APPLY["applyPlan<br/>journal + link/rename/unlink"]
    MAN[".agent-toolkit/manifest.json v1"]
  end

  subgraph Adapters["scripts/adapters/"]
    CP["copilot.mjs<br/>rootPath · prefixes · render · label"]
    OT["claude-code.mjs, codex.mjs<br/>(sibling plans)"]
  end

  A & S & I --> SRC --> VAL
  LOAD --> CP
  LOAD -. other harnesses .-> OT
  VAL --> CP
  CP -- "rendered files, root, prefixes" --> PLAN
  PLAN --> APPLY
  APPLY <--> MAN

  APPLY --> UP["User: $COPILOT_HOME or ~/.copilot<br/>agents/ skills/ instructions/"]
  APPLY --> PP["Project: &lt;repo&gt;/.github<br/>agents/ skills/ instructions/"]
```

### 4.2 Install, update, recovery and conflict rejection

```mermaid
sequenceDiagram
  actor U as User
  participant M as install.mjs main
  participant AD as adapters/copilot.mjs
  participant S as Source
  participant P as Planner
  participant FS as Filesystem
  participant J as Manifest

  U->>M: install --scope user|project
  M->>FS: adapters/copilot.mjs beside install.mjs?
  alt missing or API mismatch
    M-->>U: ERROR naming the file to download (exit 1)
  end
  M->>AD: import
  M->>AD: rootPath(scope, repo, env, home)
  AD-->>M: logical root
  M->>FS: physicalDirectory(root)
  M->>J: readManifest(root, prefixes)
  alt pending journal entry
    alt --dry-run
      M-->>U: ERROR Pending operation (exit 1)
    else
      M->>FS: hash pending path
      alt hash = before or after
        M->>J: record result, clear pending
      else
        M-->>U: ERROR Interrupted operation conflict (exit 1)
      end
    end
  end
  M->>S: local checkout or GitHub archive
  S-->>M: canonical files
  M->>M: validateSources
  M->>AD: render(files)
  AD-->>M: destination files
  M->>M: check every path against prefixes
  M->>P: installPlan(root, manifest, files)
  P->>FS: hash each destination
  P-->>M: actions + conflicts
  M-->>U: Source, Target, CREATE/UPDATE/REMOVE
  alt any conflict
    M-->>U: CONFLICT … on stderr, exit 1, nothing written
  else --dry-run
    M-->>U: summary only
  else
    loop each action
      M->>FS: recheck hash
      M->>J: save pending {action, path, before, after}
      M->>FS: create via link(), update via rename, or unlink
      M->>J: update files, clear pending
    end
    M-->>U: install complete
  end
```

### 4.3 Before and after

```mermaid
flowchart TB
  subgraph Before
    direction TB
    b1["scripts/install.mjs<br/>lifecycle + Copilot paths mixed in"]
    b2["scripts/copilot/paths.mjs<br/>(unused, divergent)"]
    b3["tests/ (empty)"]
  end
  subgraph After
    direction TB
    a1["scripts/install.mjs<br/>harness-neutral lifecycle + loadAdapter"]
    a2["scripts/adapters/copilot.mjs<br/>(Claude Code and Codex join here)"]
    a3["tests/*.test.mjs + tests/helpers/"]
  end
  Before --> After
```

## 5. Responsibility split

"Universal" means the code works unchanged for any harness. "Canonical" means it encodes the toolkit's own source format, which is currently identical to Copilot's. "Copilot" means it encodes Copilot paths or conventions and therefore moves to `scripts/adapters/copilot.mjs`.

| Concern | Function or constant (lines) | Class | After the refactor |
| --- | --- | --- | --- |
| Command parsing | `help` (38–45), `parseArgs` (47–129) | Universal | `install.mjs`, untouched. The help text gains one line about the adapter file |
| Adapter loading | none today | Universal | New `ADAPTER_API`, `ADAPTERS`, `loadAdapter` in `install.mjs` |
| Canonical content list | `AGENTS` (23), `SKILLS` (25–32) | Canonical | `install.mjs`, untouched |
| Canonical content discovery | `wantedSource` (267–277) | Canonical | `install.mjs`, untouched |
| Local source | `readLocalTree` (279–308), `hasLocalSources` (310–318), `localSource` (320–336) | Universal | `install.mjs`. Replace the literal `["agents","skills","instructions"]` at 312 and 323 with `CANONICAL_DIRS`. These are source directories, not destinations |
| Remote source | `tarText`, `paxFields`, `archiveFiles`, `remoteSource` (338–486) | Universal | `install.mjs`. Line 425 checks archive paths against `CANONICAL_DIRS` |
| Canonical validation | `frontmatter` (242–265), `validateSources` (488–551) | Canonical | `install.mjs`. Fix the raw skill bytes (P23) |
| Copilot mapping | none today; it is implicit identity | Copilot | `copilot.mjs` `render(files)` returns `files` |
| Target paths | `targetRoot` (174–192): repository check (176–180), `.github` (182), `COPILOT_HOME` (185–191) | Mixed | Lines 182 and 185–191 move to `copilot.mjs` `rootPath`. `targetRoot` keeps the repository check and `physicalDirectory` |
| Managed path allowlist | `managedPath` regex (197) | Copilot | The prefix list moves to `copilot.mjs` `prefixes`. `install.mjs` keeps the generic path checks |
| Destination safety | `statOrNull` (131), `physicalDirectory` (140–172), `destination` (212–229) | Universal | `install.mjs`, untouched apart from the path-check split |
| Hashing | `sha256` (231); `SHA256` (35) | Universal | `install.mjs`. Delete `SHA1` (36) and `gitBlobSha` (235–240) |
| Manifest and ownership | `MANIFEST` (34), `installedHash` (553), `readManifest` (566–609), `saveManifest` (633) | Universal | `install.mjs`. `readManifest` checks paths against the adapter's `prefixes` |
| Recovery | `resume` (640–658) | Universal | `install.mjs`, untouched |
| Operation planning | `installPlan` (660–702), `uninstallPlan` (704–724) | Universal | `install.mjs`, untouched |
| Safe writes | `atomicWrite` (611–631), `applyPlan` (726–781) | Universal | `install.mjs`, untouched |
| Orchestration and output | `main` (783–897) | Mostly universal | Loads the adapter; uses `rootPath`, `render`, `prefixes` and `label`. Fix P22 at 881–891 |

## 6. Implementation specification

### 6.1 File tree

```text
scripts/
  install.mjs                 changed: harness-neutral lifecycle, loadAdapter, two fixes, dead code removed
  adapters/
    copilot.mjs               new: the Copilot adapter
  copilot/paths.mjs           removed (unused, divergent), with its directory
tests/
  install.test.mjs            new: CLI regression suite (no network)
  copilot-adapter.test.mjs    new: direct unit tests of scripts/adapters/copilot.mjs
  discovery.test.mjs          new: opt-in Copilot discovery checks
  helpers/
    cli.mjs                   new: run install.mjs in a child process with isolated HOME/COPILOT_HOME
    fixture.mjs               new: copy canonical sources, install.mjs and adapters/ into a temporary checkout
    tar.mjs                   new: minimal ustar/PAX writer + gzip for archive fixtures
    mock-fetch.mjs            new: preloaded with --import; serves a fixture archive instead of the network
docs/
  adapters/copilot-cli.md     this document
  installation.md             changed: two-file download; --ref wording; /skills get versus info note
  activation-matrix.md        changed: settle the paths.mjs question
README.md                     changed: two-file download and installer update instructions
```

Nothing is added to the repository root. No `package.json` is needed.

### 6.2 Adapter contract and `scripts/adapters/copilot.mjs`

Every adapter module exports the same small contract. Adapters are pure: they import nothing from `install.mjs`, perform no filesystem or network I/O, and return data for the lifecycle to act on. Shared helpers they need, such as `frontmatter`, are passed in, matching the sibling plans.

| Export | Type | Meaning |
| --- | --- | --- |
| `apiVersion` | number | Must equal `install.mjs`'s `ADAPTER_API` (1). Catches a mismatched two-file download |
| `id` | string | Harness ID; equals the file name |
| `label` | string | Shown in the completion message |
| `prefixes` | string[] | Top-level destination directories this adapter may own |
| `rootPath({ scope, repo, env, home })` | string | Logical root before symlink resolution. May throw for invalid configuration |
| `render(files, { frontmatter })` | `Map<path, Buffer>` | Destination files from validated canonical files |

```js
import path from "node:path";

export const apiVersion = 1;
export const id = "copilot";
export const label = "Copilot";
export const prefixes = ["agents", "skills", "instructions"];

export function rootPath({ scope, repo, env, home }) {
  if (scope === "project") return path.join(repo, ".github");

  const root = env.COPILOT_HOME || path.join(home, ".copilot");
  if (!path.isAbsolute(root)) throw Error("COPILOT_HOME must be an absolute path");

  return root;
}

// Canonical files are already Copilot files.
export function render(files) {
  return files;
}
```

`rootPath` is lines 182 and 185–191 moved unchanged, apart from receiving `env` and `home` as arguments so it stays pure and unit-testable. Do not add rewrites to `render` "for symmetry".

In `install.mjs`, after the constants:

```js
const ADAPTER_API = 1;
const ADAPTERS = ["copilot"];
const CANONICAL_DIRS = ["agents", "skills", "instructions"];

async function loadAdapter(id) {
  if (!ADAPTERS.includes(id)) throw Error(`Unknown harness: ${id}`);

  const file = fileURLToPath(new URL(`./adapters/${id}.mjs`, import.meta.url));

  if (!(await statOrNull(file))?.isFile()) {
    throw Error(
      `Missing adapter: ${file}\n` +
        `Download scripts/adapters/${id}.mjs from the same ref as install.mjs ` +
        `into an adapters/ directory beside install.mjs.`,
    );
  }

  const adapter = await import(pathToFileURL(file).href);

  if (adapter.apiVersion !== ADAPTER_API) {
    throw Error(`Adapter ${id} does not match this installer; download both files from the same ref`);
  }

  return adapter;
}
```

- The path is built from an allowlisted ID, so no user input reaches `import()`.
- The adapter is loaded relative to `install.mjs`, never from the source archive, `--github` or the current directory.
- `help` is handled before `loadAdapter`, so usage works even when the adapter file is missing.
- `ADAPTERS` is the only list of harnesses. The sibling plans add their IDs to it together with `--harness`.

### 6.3 Path checks

Today `managedPath` (194–210) combines generic safety checks with the Copilot prefix list, and it is called for archive entries (425), manifest entries (585, 593) and every destination (213). Split it:

- `safePath(name)`: the existing generic checks (string, no backslash, NUL, empty, `.`, `..` or `:` segments). `destination` (213) calls this.
- `allowedPath(name, roots)`: `safePath(name)` plus `roots.includes(name.split("/")[0])`.
  - Archive entries (425) use `allowedPath(relative, CANONICAL_DIRS)`.
  - `readManifest(root, prefixes)` (566, 585, 593) uses `allowedPath(name, prefixes)`.
  - `main` checks every key of the rendered map with `allowedPath(name, adapter.prefixes)` before planning.

Every path that reaches `destination` comes from the manifest or the rendered map, both checked against the adapter's prefixes. For Copilot, `CANONICAL_DIRS` and `prefixes` are equal, so accepted and rejected paths are exactly as today. The error text stays `Unsafe file path: …`.

### 6.4 Step-by-step refactor

Each step is one reviewable commit. Run `node --test tests/*.test.mjs` after each.

1. **M0 tests first** ([section 8](#8-regression-and-acceptance-tests)). Record expected output from the unchanged installer. These tests are the contract.
2. **Dead code.** Delete `SHA1` (line 36) and `gitBlobSha` (lines 235–240). Confirm with `grep -n "SHA1\|gitBlobSha" scripts/install.mjs` that no references remain. No behaviour change.
3. **Path checks.** Add `CANONICAL_DIRS` and use it at lines 312 and 323. Split `managedPath` as in [section 6.3](#63-path-checks), passing the literal Copilot list where the adapter will later supply it. No behaviour change.
4. **Create `scripts/adapters/copilot.mjs`** ([section 6.2](#62-adapter-contract-and-scriptsadapterscopilotmjs)) and its unit tests.
5. **Load it.** Add `ADAPTER_API`, `ADAPTERS` and `loadAdapter` to `install.mjs`, and import `pathToFileURL` alongside `fileURLToPath` (line 16). In `main`, after the help branch (786–789), call `loadAdapter("copilot")`. Change `targetRoot(options)` to `targetRoot(options, adapter)`: keep the repository check (175–180), then return `physicalDirectory(adapter.rootPath({ scope, repo, env: process.env, home: homedir() }))`. Pass `adapter.prefixes` to `readManifest` (792) and the rendered-map check.
6. **Render and label.** In `main`, replace line 842 with `const files = adapter.render(validateSources(source), { frontmatter })`, then check the keys. Replace the word "Copilot" in the completion message (895) with `${adapter.label}`. Output stays byte-identical. After this step `install.mjs` contains no Copilot paths: confirm with `grep -n "\.github\|COPILOT_HOME\|\.copilot" scripts/install.mjs`, which should match only the help text.
7. **Fix P23** in `validateSources` (lines 524–528): write the cleaned bytes for `skills/<id>/SKILL.md`, as is already done for agents and instructions, and copy any other skill files raw. Canonical skills start on line 1, so current output is unchanged. Add a regression test.
8. **Fix P22** in `main` (lines 881–891): only unlink the manifest when it exists. Ignore `ENOENT` the same way the `rmdir` below it already does. Add a regression test.
9. **Remove `scripts/copilot/paths.mjs`** and the `scripts/copilot/` directory. Update the paths question in `activation-matrix.md`.
10. **Documentation.**
    - README "Quick start" and "Update the installer" (lines 14–38 and 81), and `installation.md` "Quick start": download both files from the same ref:

      ```sh
      curl -fsSL https://raw.githubusercontent.com/BraddlesUnravels/agent-toolkit/main/scripts/install.mjs -o install.mjs
      curl -fsSL --create-dirs https://raw.githubusercontent.com/BraddlesUnravels/agent-toolkit/main/scripts/adapters/copilot.mjs -o adapters/copilot.mjs
      ```

    - Change `installation.md`'s `--ref BRANCH_OR_TAG` to match the help text (`BRANCH_TAG_OR_SHA`).
    - Add one line noting that newer documentation names `/skills info` while some versions use `/skills get`.
    - Add one help-text line: the installer needs `adapters/<harness>.mjs` beside it.

Left untouched: argument parsing, source retrieval, archive parsing, canonical validation (apart from P23), manifest format, planning, `applyPlan`, `resume`, output text (apart from the label substitution, which renders identically), and all canonical content.

There is never more than one implementation path. `paths.mjs` is deleted rather than adopted. Copilot paths exist only in `scripts/adapters/copilot.mjs`; lifecycle code exists only in `install.mjs`.

## 7. CLI compatibility contract

The refactor must keep all of the following, except the changes listed in [section 7.3](#73-proposed-behaviour-changes). M0 tests assert them.

### 7.1 Interface

| Item | Contract |
| --- | --- |
| Commands | `install`, `status`, `verify`, `uninstall`, `help`. No command, `help` or `--help` prints usage; an unknown command prints `ERROR:` with usage and exits 1 |
| Flags | `--scope user\|project` (required except for `help`), `--repo ABSOLUTE_PATH` (required for project scope, rejected for user scope), `--github OWNER/REPO` and `--ref BRANCH_TAG_OR_SHA` (install only), `--dry-run` (install and uninstall only). Unknown arguments, duplicates, missing values, an invalid ref and misuse cause `ERROR:` and exit 1 |
| User root | `$COPILOT_HOME` if set (must be absolute), otherwise `~/.copilot`. A symlinked root is followed |
| Project root | `<repo>/.github`. The repository directory must exist |
| Layout | `agents/<id>.agent.md`, `skills/<id>/SKILL.md`, `instructions/<group>/<name>.instructions.md`, `.agent-toolkit/manifest.json` |
| Default source | A local checkout when the script's parent directory contains the canonical folders, otherwise `BraddlesUnravels/agent-toolkit` at `main`. `--github` or `--ref` forces the remote source. A ref is tried as `refs/heads/` then `refs/tags/`, unless it is a 40-character SHA or starts with `refs/` |
| Output | `Source:` and `Target:` lines; `CREATE`, `UPDATE` and `REMOVE` on stdout; `CONFLICT <path>: <reason>` on stderr; `N change(s), M conflict(s)`; `<command> complete (filesystem checks only; validate Copilot discovery separately).`; `status` and `verify` print `OK`, `MISSING`, `MODIFIED` and `PENDING` |
| Exit codes | 0 on success. 1 for any conflict, any `ERROR:`, or `verify` with an empty, pending, missing or modified install |
| Conflicts | Unmanaged destination; modified owned file on install or uninstall; symlink inside the destination; interrupted operation conflict |

### 7.2 Manifest and upgrades

- The manifest stays **version 1**: `{ version: 1, files: { <path>: <sha256> }, pending: null | { action: "write"|"delete", path, before, after } }`. Any other version is rejected, as today (P20). It records no harness, because the root already identifies the harness.
- **No migration.** A manifest written by the current installer is read unchanged by the refactored one. Test this by installing with the pre-refactor script (`git show <base>:scripts/install.mjs` into a temporary fixture), then running `status`, `install` and `uninstall` with the new pair of files.
- **Existing standalone downloads keep working.** A previously downloaded single-file `install.mjs` has no adapter import and continues to work against any toolkit ref. Only a newly downloaded `install.mjs` needs `adapters/copilot.mjs` beside it, and it says so if the file is missing.
- **Clones are unaffected.** `node scripts/install.mjs …` finds `scripts/adapters/copilot.mjs` in the checkout.
- Files installed by hand before the toolkit used a manifest remain unmanaged conflicts. Users resolve them by hand, as `installation.md` already explains.

### 7.3 Proposed behaviour changes

Only these three change behaviour. The first is required by the adapter layout; the other two are demonstrated defects.

| # | Today | Proposed | Justification |
| --- | --- | --- | --- |
| D1 | The standalone installer is one file, `install.mjs` | Two files: `install.mjs` and `adapters/copilot.mjs` beside it, from the same ref. A missing or mismatched adapter fails with `ERROR:` naming the file to download, exit 1, before the target is touched. `help` still works with one file | Every harness, Copilot included, lives in `scripts/adapters/`. Bundling and loading code from the archive were rejected ([section 3](#3-design-choice)) |
| P22 | `uninstall` with no manifest prints a 0-change plan, then `ERROR: ENOENT` and exits 1 | Prints the same plan and the completion line, then exits 0 | The dry run already reports success. Uninstalling nothing is not an error. Running it twice should be safe |
| P23 | A `SKILL.md` with a BOM or leading blank lines passes validation but installs raw, and Copilot fails to load it | Install the cleaned `SKILL.md` bytes, consistent with agents and instructions | Validation and output disagree today. Current canonical skills are unaffected, so installs remain byte-identical |

No flag, output format, path or exit-code contract changes otherwise.

## 8. Regression and acceptance tests

### 8.1 Harness

- `tests/helpers/fixture.mjs` copies `agents/`, `skills/`, `instructions/`, `scripts/install.mjs` and `scripts/adapters/` into a temporary directory. Options omit the adapter or replace it with one that has a different `apiVersion`. The script resolves its source as its parent directory (`SOURCE`, line 19), so a copied script uses the copied (and possibly altered) sources. An empty fixture without canonical folders forces the remote path.
- `tests/helpers/cli.mjs` runs `process.execPath [--import mock-fetch.mjs] <fixture>/scripts/install.mjs …` with `HOME` and `COPILOT_HOME` pointing into the temporary directory. It returns `{ code, stdout, stderr }`.
- `tests/helpers/tar.mjs` writes ustar headers, adds a PAX header for long names, and gzips with `node:zlib`. It builds normal, duplicate-entry, multi-root, traversal, symlink-entry and oversize archives.
- `tests/helpers/mock-fetch.mjs` replaces `globalThis.fetch`. It returns `new Response(<bytes of ATK_TEST_ARCHIVE>)` when the requested URL ends with `/archive/${ATK_TEST_REF}.tar.gz` (for example `refs/tags/v1`), returns `ATK_TEST_STATUS` (default 404) otherwise, and appends each URL to `ATK_TEST_FETCH_LOG`. No test reaches the network.
- Tests remove their temporary directories in `after` hooks.

Command: `node --test tests/*.test.mjs`. Opt-in discovery checks: `ATK_COPILOT_DISCOVERY=1 node --test tests/discovery.test.mjs`.

### 8.2 Cases in `tests/install.test.mjs`

| Area | Case | Expected |
| --- | --- | --- |
| Parity | `help`, and each argument error from P15 | Exact output, exit code |
| Adapter (D1) | `adapters/copilot.mjs` missing: `install`, `status`, `help` | `ERROR: Missing adapter: …` naming the file and download path, exit 1, target untouched; `help` still prints usage |
| Adapter (D1) | Adapter with `apiVersion: 2` | `ERROR: Adapter copilot does not match this installer…`, exit 1, target untouched |
| Adapter (D1) | Standalone layout: only `install.mjs` and `adapters/copilot.mjs` in an empty directory, mock archive | Same 24 files as a clone install |
| Local install | User scope from a fixture | 24 `CREATE`; files match the sources byte for byte; manifest has 24 hashes |
| Local install | Project scope with `--repo` | Same under `<repo>/.github` |
| Remote install | Empty fixture plus mock archive | `Source:` shows the default repository and `main`; same 24 files; fetch log shows `refs/heads/main` |
| Remote install | `--ref v1` where only a tag exists | Tries heads (404), then tags |
| Remote install | `--ref <40-char SHA>` | One request using the SHA |
| Remote install | Non-404 HTTP error on the first candidate | `ERROR: GitHub archive HTTP <status>`; the tag candidate is not tried |
| Remote rejection | Duplicate entry; `instructions/../x.instructions.md` entry; entry with no top-level directory; over 20 MB compressed; non-octal size | `ERROR:`, exit 1, target unchanged |
| Remote filtering | Symlink and directory entries; files outside the canonical set | Skipped; install proceeds with regular canonical files only |
| Validation | Missing agent; skill `name` differs from its folder; empty `applyTo` entry; missing `disable-model-invocation` | `ERROR: Invalid …` or `Required … missing`, exit 1, nothing written |
| Validation (P23) | `SKILL.md` starting with a blank line | Installed file starts with `---` |
| Dry run | Install and uninstall | Same plan; no files, no manifest, no `.agent-toolkit` |
| Reinstall | Second install | `0 change(s), 0 conflict(s)` |
| Update | Change one source file, reinstall | One `UPDATE`; manifest hash updated |
| Removal | Remove one instruction from the source, reinstall | One `REMOVE` of the obsolete owned file |
| Modified file | Edit an installed file, then install, uninstall and verify | Conflict, exit 1, file untouched; `verify` shows `MODIFIED` |
| Unmanaged file | Pre-create a destination | Conflict, exit 1, file untouched |
| Missing file | Delete an installed file, then verify and reinstall | `MISSING`, exit 1; reinstall recreates it |
| Unrelated files | Files outside the managed set, and `copilot-instructions.md` | Preserved by install and uninstall |
| Uninstall | Clean | All owned files, the manifest and an empty `.agent-toolkit` removed; other directories kept |
| Uninstall (P22) | No manifest | Exit 0, nothing created |
| Symlinks | Symlinked `COPILOT_HOME` | Followed; physical path printed |
| Symlinks | `skills` or an instruction group directory is a symlink | `ERROR: Symlink inside destination`, exit 1 |
| Symlinks | Broken symlink as `COPILOT_HOME` | `ERROR:`, exit 1 |
| Path traversal | Manifest containing `agents/../x`, `/abs`, `other/x` or a backslash path | `ERROR: Unsafe file path: …`, nothing removed |
| Interrupted | Pending write or delete with the file at `before`, at `after`, and at neither | Reconciled, reconciled, or `Interrupted operation conflict` |
| Interrupted | Pending plus `--dry-run`; pending plus `verify` | Error, exit 1; `PENDING` line, exit 1 |
| Manifest | `version: 2`; malformed JSON; invalid hash; invalid `pending` | `ERROR: Invalid ownership manifest`; JSON `ERROR:`; `Invalid manifest hash`; `Invalid pending operation` |
| Upgrade | Install with the pre-refactor script, then status, install and uninstall with the new one | `OK`, `0 change(s)`, clean uninstall |
| Environment | Relative `COPILOT_HOME`; relative `--repo` | Error, exit 1 |

M0 adds every row except the D1, P22 and P23 rows. Those arrive with their changes, and the P22 and P23 rows must fail on the unchanged installer.

### 8.3 Adapter unit tests (`tests/copilot-adapter.test.mjs`)

Import `scripts/adapters/copilot.mjs` directly; no child process or filesystem is needed.

| Case | Expected |
| --- | --- |
| Contract exports | `apiVersion` 1, `id` `copilot`, `prefixes` `["agents", "skills", "instructions"]` |
| `rootPath` project scope | `<repo>/.github` |
| `rootPath` user scope with and without `COPILOT_HOME` | The variable's value, or `<home>/.copilot` |
| `rootPath` with a relative `COPILOT_HOME` | Throws `COPILOT_HOME must be an absolute path` |
| `render` | Returns the same paths and bytes it received |

### 8.4 Discovery checks (`tests/discovery.test.mjs`)

Skip unless `ATK_COPILOT_DISCOVERY=1` and `copilot` is on `PATH`. Record `copilot --version` in the test output. These checks need no authentication (Observed).

| Check | Setup | Expected |
| --- | --- | --- |
| Personal skills | User install into a temporary `COPILOT_HOME`; run in an empty git repository | `copilot skill list --json`: all 6 toolkit skills with source `personal-copilot`; no load errors on stderr |
| Project skills shadow personal | Both scopes | 6 skills with source `project` |
| Instructions | Both scopes | `copilot instruction list --json`: 15 entries per scope; core entries have no `applyTo`; each other entry has the expected number of top-level patterns |
| Malformed skill (P23 guard) | Fixture with a blank first line | No "failed to load" message |

### 8.5 Runtime activation probes (manual)

These need authentication, spend credits and are non-deterministic, so they are not automated. Use the fixtures and prompts in `docs/activation-matrix.md` section 6 with a fresh session per probe:

- `/env` lists the 3 agents, 6 skills and the applicable instructions.
- `copilot --agent independent-reviewer -p "List your tools"` shows only read, search and execute when the agent is used as a delegated subagent. Top-level behaviour is Unproven ([section 10](#10-mapping-matrix)).
- Open a `.ts` file in a fixture project and confirm with `/instructions` that typescript, optional-values and error-handling-logging apply.
- A Coordinator delegation reaches Independent Reviewer and reports whether path-scoped instructions were visible to it. This settles the `include-custom-instructions` question.

Record the CLI version, date and result in `docs/activation-matrix.md`.

## 9. Interaction with the sibling adapters

The [Claude Code](claude-code.md#63-scriptsinstallmjs) and [Codex](codex.md) plans already place their code in `scripts/adapters/<name>.mjs` and add `--harness copilot|claude-code|codex` (default `copilot`) with `loadAdapter(harness)`. They currently have `loadAdapter` return `null` for Copilot and keep Copilot logic inside `install.mjs`. Under this plan:

- `loadAdapter` imports `scripts/adapters/<id>.mjs` for **every** harness, including Copilot. There is no `null` case and no Copilot special case in `main`.
- Their per-harness `managedPath` allowlists become each adapter's `prefixes`, checked by `allowedPath` ([section 6.3](#63-path-checks)).
- Their adapters implement the contract in [section 6.2](#62-adapter-contract-and-scriptsadapterscopilotmjs). Anything extra they need, such as a cross-harness ownership check, is an optional export that `main` calls when present; this plan does not add it.
- Their standalone download note ("explain which two files to download") now applies to Copilot too, through the same `loadAdapter` error.
- Their M0 ("Protect current behaviour") is this plan's M0. Implement it once, and share the helpers.

This document does not edit the sibling plans. Their `null` return for Copilot and their statement that `install.mjs` stays standalone for Copilot need a matching update ([section 14](#14-open-questions)).

## 10. Mapping matrix

Every destination is relative to the selected root: `$COPILOT_HOME` or `~/.copilot` at user scope, `<repo>/.github` at project scope. Rendering is identity in every row.

### Agents

| Source | Destination | Agent ID | Frontmatter | Discovery and loading | Caveats |
| --- | --- | --- | --- | --- | --- |
| `agents/coordinator.agent.md` | `agents/coordinator.agent.md` | `coordinator` | `name: Coordinator`; `tools: [read, search, edit, execute, agent]`; `strict-tools-list: true`; `include-custom-instructions: true`; `disable-model-invocation: false` | `/agent`, `--agent coordinator`; can be selected automatically | `strict-tools-list` applies only as a delegated subagent |
| `agents/independent-reviewer.agent.md` | `agents/independent-reviewer.agent.md` | `independent-reviewer` | `tools: [read, search, execute]`; `strict-tools-list: true`; same flags | Same | As above. `execute` keeps shell access, so read-only behaviour depends on instructions |
| `agents/appsec-engineer.agent.md` | `agents/appsec-engineer.agent.md` | `appsec-engineer` | `name: Application Security Engineer`; no `tools`; `strict-tools-list: false`; same flags | Same | Inherits all session tools by design (README line 58) |

Caveats for all agents:

- The ID comes from the filename, so a personal agent with the same filename shadows a project agent (Documented).
- `disable-model-invocation`, `strict-tools-list` and `include-custom-instructions` are recognised by 1.0.129 help but missing from the CLI reference's field table. Other versions may ignore them with a warning (Observed).
- `include-custom-instructions` is documented only for repository-wide files. Whether path-scoped and user instructions reach subagents is Unproven.
- The installer requires `disable-model-invocation`, which is stricter than Copilot. Keep this.

### Skills

| Source | Destination | Frontmatter | Discovery |
| --- | --- | --- | --- |
| `skills/architecture-readiness/SKILL.md` | `skills/architecture-readiness/SKILL.md` | `name` equals the folder; `description` | `/skills list`, `copilot skill list --json`, `/architecture-readiness` |
| `skills/engineering-investigation/SKILL.md` | same path | same | same pattern |
| `skills/database-change/SKILL.md` | same path | same | same pattern |
| `skills/ssr-response-verification/SKILL.md` | same path | same | same pattern |
| `skills/repository-scaffolding/SKILL.md` | same path | same | same pattern |
| `skills/azure-infrastructure/SKILL.md` | same path | same | same pattern |

Caveats for all skills:

- Project skills shadow personal skills with the same name, the opposite of agents (Documented; Observed in P6).
- Copilot rejects frontmatter not on line 1 (Observed in P23).
- `name` is limited to 64 characters and `description` to 1024 characters (Documented). The installer does not enforce either; all current values are within the limits. Enforcement is deferred.
- Use `/skills reload` or start a new session after changes.

### Instructions

Every instruction installs to `instructions/<group>/<file>` at the same relative path. Each file has `applyTo` only. Instructions are discovered by `/instructions` and `copilot instruction list --json` and load in a new or resumed session. The pattern count is the number of top-level comma-separated patterns, Observed in P5 for the two named cases and derived the same way for the rest.

| Source (under `instructions/`) | `applyTo` (abridged) | Patterns | Loading scope |
| --- | --- | --- | --- |
| `core/agent-operations.instructions.md` | `**` | 1 | Every task |
| `core/implementation-readability.instructions.md` | `**` | 1 | Every task |
| `core/review-verification.instructions.md` | `**` | 1 | Every task |
| `core/test-design.instructions.md` | `**` | 1 | Every task |
| `engineering/api-contracts.instructions.md` | `**/*.{ts,…,gql},**/*{openapi,swagger}*.{yaml,yml,json}` | 2 | Source and API specification files |
| `engineering/application-security.instructions.md` | `**/*.{ts,…,sh,bash,zsh}` | 1 | Source, SQL and shell files |
| `engineering/async-reliability.instructions.md` | `**/*.{ts,tsx,js,jsx,mjs,py,java}` | 1 | Source files |
| `engineering/database-persistence.instructions.md` | `**/*.{sql,prisma,…},**/redis*.conf,**/firestore.{rules,indexes.json},…` | 4 | Data and source files |
| `engineering/dependency-ci-security.instructions.md` | `**/.github/workflows/*.{yml,yaml},…` | 12 | CI, manifests and lockfiles |
| `engineering/deployment-runtime.instructions.md` | `**/{Dockerfile,Procfile,…},…` | 6 | Containers and deployment |
| `engineering/error-handling-logging.instructions.md` | `**/*.{ts,…,java}` | 1 | Source files |
| `engineering/runtime-configuration.instructions.md` | `**/{config,configuration}/**,…` | 6 | Configuration files |
| `languages-and-frameworks/optional-values.instructions.md` | `**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}` | 1 | JavaScript and TypeScript |
| `languages-and-frameworks/typescript.instructions.md` | `**/*.{ts,tsx,mts,cts},**/tsconfig*.json` | 2 | TypeScript |
| `languages-and-frameworks/ui-state-accessibility.instructions.md` | `**/*.{tsx,jsx,html,css,scss,mdx},**/*.component.ts` | 2 | UI files |

Caveats for all instructions:

- **Brace globs are not documented.** 1.0.129 keeps them intact and splits on top-level commas (Observed). Whether they *match* files is covered by the matrix probes, not by the documentation.
- **Duplicate scopes are not deduplicated.** Installing at both scopes loads every applicable instruction twice (Documented; Observed in P5). README line 70 already warns about this.
- `excludeAgent` is not used, and the CLI ignores `cloud-agent` exclusions in any case (Documented).
- `AUTHORING_PRINCIPLES.md` line 15 notes that frontmatter not on line 1 makes a scoped instruction load unconditionally. The installer's cleaning step prevents this for installed copies.

## 11. Milestones

| Milestone | Effort | Depends on | Content | Accept when | Rollback |
| --- | --- | --- | --- | --- | --- |
| **M0. Protect current behaviour** | M | — | Test helpers and every row of section 8.2 except the D1, P22 and P23 rows | `node --test tests/*.test.mjs` passes against the unchanged installer | Delete `tests/` additions |
| **M1. Copilot adapter module** | M | M0 | Steps 2–6: dead code, path-check split, `scripts/adapters/copilot.mjs`, `loadAdapter`, render and label; adapter unit tests; D1 rows | M0 passes unchanged; a fresh install is byte-identical to the pre-refactor install, including the manifest; `install.mjs` contains no Copilot paths | Revert the commits. No user data changes, and the manifest is unchanged |
| **M2. Defect fixes, cleanup and documentation** | S | M1 | Steps 7–10: P23, P22, remove `paths.mjs`, two-file download documentation | New regression tests fail before and pass after; all others pass; README commands work when run in an empty directory | Revert the individual commits |
| **M3. Discovery and runtime proof** | S | M2 | `tests/discovery.test.mjs`; manual probes from section 8.5 recorded in the activation matrix | Discovery checks pass on the recorded CLI version; probe results recorded, including any Unproven items they settle | Remove the test file; mark the probe results as unverified |

M1 and the README change in M2 must reach `main` together. Otherwise users who follow the old one-file README would download an `install.mjs` that needs a missing adapter. If they cannot ship together, land the README change in the same commit as step 5.

Release safety: every milestone keeps manifest v1 and the installed file layout, so users can move between installer versions in either direction. Download `install.mjs` (and, from M1 on, `adapters/copilot.mjs`) from any commit, run `status`, then `install`.

## 12. Risks

| Risk | Likelihood | Mitigation |
| --- | --- | --- |
| A small refactor changes output or exit codes | Medium without tests | M0 first; exact-output assertions; byte-identical install check |
| Users download only `install.mjs` | Medium at first | Clear `ERROR:` naming the file and the `curl` source; `help` works without it; README shows both lines together |
| `install.mjs` and the adapter come from different refs | Low | `apiVersion` check fails before the target is touched |
| Adapter code loaded from an unexpected location | Low | Path built from an allowlisted ID relative to `install.mjs`; never from the archive, `--github` or the current directory |
| Child-process tests are slow or flaky | Low | Local fixtures only, no network, temporary directories per test |
| `fetch` mocking with `--import` diverges from real `fetch` | Low | The mock only replaces the transport. Archive parsing and limits run for real. One manual remote install per release |
| Copilot changes discovery rules or field support | Medium | Opt-in discovery suite with recorded CLI version; caveats labelled Observed |
| Brace globs stop matching in a future CLI | Medium | Matrix probes; content change is out of scope here but is the first follow-up if a probe fails |
| Removing `paths.mjs` drops something someone intended to use | Low | It is unused and contradicts the installer's symlink contract. Git history keeps it |
| Sibling plans still describe Copilot as `null` | Medium until reconciled | Update them before their implementation starts ([section 14](#14-open-questions)) |

## 13. Deferred improvements

- Enforce Copilot's `name` (64) and `description` (1024) limits, either in `validateSources` or as an optional adapter validation export.
- A lock file to prevent concurrent runs.
- A clearer error for a `pending` entry with no `path`; today it fails inside the path check as an unsafe path.
- An explicit check that a GitHub archive has exactly one top-level directory. Today each entry's first segment is stripped without comparing them; duplicates are still rejected.
- Agent name collision warnings for other personal agents with the same filename.
- A release asset (for example a small tarball of `install.mjs` and `adapters/`) if the two-file download proves awkward.
- Extracting shared utility modules (option A), only under the conditions in [section 3](#3-design-choice).
- Automated runtime activation probes, if a deterministic non-interactive check becomes available.

## 14. Open questions

1. The Claude Code and Codex plans should be updated so `loadAdapter` imports `scripts/adapters/copilot.mjs` instead of returning `null`, and so they no longer describe `install.mjs` as standalone for Copilot. Who updates them, and before which of their milestones?
2. Does `include-custom-instructions: true` pass path-scoped `*.instructions.md` and user-scope instructions to subagents? Settle this in M3.
3. Should P23 clean `SKILL.md` (proposed) or reject the source? Cleaning matches agents and instructions; rejecting is stricter. Either fixes the defect.
4. Which command should the documentation name, `/skills get` or `/skills info`? Check against the installed CLI during M3.

## Smallest viable refactor

1. Add the M0 regression suite with network-free fixtures.
2. Create `scripts/adapters/copilot.mjs` (`apiVersion`, `id`, `label`, `prefixes`, `rootPath`, `render`), and add `loadAdapter` to `install.mjs` so it loads that file from beside itself.
3. Move Copilot's root resolution and prefix list out of `install.mjs` into the adapter; split the path check into a generic part and a prefix part. Delete `SHA1` and `gitBlobSha`.
4. Fix the two demonstrated defects: uninstall with no manifest, and raw `SKILL.md` bytes.
5. Delete `scripts/copilot/paths.mjs`; update README and `installation.md` for the two-file download.

`install.mjs` becomes harness-neutral, every adapter lives in `scripts/adapters/`, and the manifest, installed layout, output and safety guarantees are unchanged.

**Output path:** `docs/adapters/copilot-cli.md`
