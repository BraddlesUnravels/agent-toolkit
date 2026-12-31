# Claude Code adapter

**Status:** implemented over `ToolkitIR v1`.

Current native mapping:

| Canonical component | Claude Code output |
| --- | --- |
| Agent | `.claude/agents/<id>.md` |
| Standard | `.claude/rules/agent-toolkit/<id>.md` |
| Skill | `.claude/skills/<name>/SKILL.md` and unchanged resources |

Project roots are `<repo>/.claude`. User roots are `CLAUDE_CONFIG_DIR`, when
absolute, or `~/.claude`. The renderer is pure and uses the shared lifecycle,
so it never edits `CLAUDE.md`, `AGENTS.md`, settings, credentials or
permissions.

Canonical path activation remains path-scoped, including the broad `**`
pattern. Global standards omit `paths` frontmatter and load unconditionally.
Agents use the canonical ID as the Claude native name. Allowlisted capabilities
map to documented Claude tools; inherited tools omit `tools`. Unsupported
invocation restrictions, inheritance exclusions, representability failures and
agent or standard supporting resources that cannot retain principal-relative
references block installation as required unsupported semantics. Skill
resources remain native because their principal and resource tree retain the
same relative layout. File generation and lifecycle verification do not prove
runtime discovery, activation or enforcement.

The sections below retain the original Stage 04 research and rationale for
reference. Some proposed transformations in that historical plan were
deliberately superseded by the canonical Stage 03 contract, notably treating
canonical `**` as launch-time/global activation.

> [!NOTE]
> This is a historical, unimplemented design. Its references to Copilot-native
> `agents/*.agent.md` and `instructions/` as canonical source were superseded
> by [the implemented canonical format](../canonical-format.md). Any future
> implementation must consume `ToolkitIR v1`, not the old source layout.

**Status:** proposed; nothing in this document is implemented.
**Decision:** add one small adapter module and a `--harness` option to the existing installer. Do not introduce an intermediate representation.

Evidence labels used throughout:

- **Documented**: stated in the official documentation linked in [section 2.3](#23-verified-documentation).
- **Observed**: seen in the disposable probe described in [section 2.4](#24-probe-evidence). It holds for the tested version and platform only.
- **Unproven**: needs a runtime check before anyone relies on it.

## 1. Intent and scope

Install the toolkit's existing agents, skills and instructions as native Claude Code components. Canonical files stay in `agents/`, `skills/` and `instructions/` and are maintained once. Everything specific to Claude Code lives in one replaceable module.

### MVP

- `install`, `status`, `verify` and `uninstall` for Claude Code, at user and project scope.
- The same local and remote sources, dry-run, ownership and conflict behaviour as the Copilot installer.
- All 3 agents, 6 skills and 15 instructions.
- Unchanged Copilot behaviour when `--harness` is omitted.

### Non-goals

- Creating or editing `CLAUDE.md`, `settings.json`, permissions, hooks, MCP configuration or credentials.
- Plugins, marketplaces, registries, schema engines, policy compilers or model routing.
- A generic multi-harness framework. A third harness should justify its own needs when it exists.
- Changing canonical content, including correcting its glob mistakes.
- `--force`, a merge tool or automatic migration of files installed by hand.

### Assumptions

- Node.js 24 LTS+, as the README requires. No new dependencies.
- The user installs and authenticates Claude Code separately.
- One Claude Code scope is used per project. [Section 7](#7-harness-and-scope-interactions) explains why.

## 2. Baseline and evidence

### 2.1 Repository

| Item | Value |
| --- | --- |
| HEAD | `02c3f7d2dc2b74a1788223b2aac6c09b588e5c8e` (`main`) |
| Canonical content | 3 agents, 6 skills (each only `SKILL.md`), 15 instructions (4 core, 8 engineering, 3 languages and frameworks) |
| Installer | `scripts/install.mjs`: one standalone file, no exports, runs `main()` on load |
| Tests | None. `tests/*.test.mjs`, `scripts/toolkit.mjs`, `scripts/copilot/catalog.mjs` and `scripts/copilot/operations.mjs` are zero-byte files |
| Unused code | `scripts/copilot/paths.mjs` is imported by nothing |

The working tree changed during this investigation: seven instruction files had their leading blank line removed, uncommitted. The adapter accepts both forms because the installer already strips leading blank lines from agents and instructions.

### 2.2 Pending audit changes

`docs/reviews/token-rule-audit-implementation-spec.md` accepts further changes that are **not in HEAD**. Three affect this design:

| Accepted change | Adapter requirement |
| --- | --- |
| Brace globs in `applyTo` | Split only on commas outside braces |
| Glob corrections | None; patterns are translated as found |
| AppSec loses `tools` and sets `strict-tools-list: false` | Handle a missing `tools` field explicitly ([section 5.3](#53-agents)) |

The adapter must work before and after those changes. The same audit rejects adding a `skill` tool to Coordinator; this design does not reintroduce it.

### 2.3 Verified documentation

Accessed 29 December 2026.

| Topic | Source | Facts relied on |
| --- | --- | --- |
| Rules | [Memory](https://code.claude.com/docs/en/memory#organize-rules-with-claude/rules/) | Recursive discovery in `.claude/rules/` and `~/.claude/rules/`. `paths` is the only field read. No `paths` means load at launch. Unparseable YAML also loads unconditionally |
| Skills | [Skills](https://code.claude.com/docs/en/skills) | `<skills dir>/<name>/SKILL.md`; frontmatter must start on line 1; personal skills take precedence over project skills |
| Agents | [Subagents](https://code.claude.com/docs/en/sub-agents) | Identity is the `name` field, not the filename. Project agents take precedence over user agents. Omitted `tools` inherits the available pool. Unknown fields do not stop loading |
| Tool names | [Tools reference](https://code.claude.com/docs/en/tools-reference) | On macOS, Linux and WSL, `Grep` and `Glob` are withheld from a subagent that also lists `Bash` |
| Configuration root | [Environment variables](https://code.claude.com/docs/en/env-vars) | `CLAUDE_CONFIG_DIR` replaces `~/.claude` |
| Permissions and settings | [Permissions](https://code.claude.com/docs/en/permissions), [Settings](https://code.claude.com/docs/en/settings) | Permission rules are separate from guidance; Bash rules are not a security boundary |
| Isolation | [Worktrees](https://code.claude.com/docs/en/worktrees) | Worktree isolation starts from the default branch unless `worktree.baseRef` is `"head"` |
| Feature choice | [Features overview](https://code.claude.com/docs/en/features-overview) | Roles of rules, skills and subagents |
| Inspection | [Debug your configuration](https://code.claude.com/docs/en/debug-your-config), [Commands](https://code.claude.com/docs/en/commands), [Hooks](https://code.claude.com/docs/en/hooks#instructionsloaded) | `/context all`, `/skills`, `/memory`, `/doctor`; the `InstructionsLoaded` event |
| Validation | [Plugin CLI reference](https://code.claude.com/docs/en/plugins/cli-reference) | `claude plugin validate <path>` checks `skills`, `agents` and `commands` under a `.claude` directory. It does not check rules |
| Copilot overlap | [Copilot CLI reference](https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-command-reference) | Copilot also reads `.claude/rules/`, `.claude/skills/` and `.claude/agents/` in a project |

### 2.4 Probe evidence

A throwaway prototype of the transformations in section 5 was run on the canonical files. The output was loaded by Claude Code **2.1.358** on macOS with an isolated home directory, no credentials, and a local mock API that scripted the tool calls. No prototype code was kept.

| Check | Observed result |
| --- | --- |
| Discovery | All 3 agents, 6 skills and exactly the 4 core rules present at session start |
| Conditional rules | Reading `src/a.ts` loaded the 7 matching rules; `.env.example` loaded `runtime-configuration`; `.github/workflows/ci.yml` loaded `dependency-ci-security` |
| User scope | Same rule behaviour using `CLAUDE_CONFIG_DIR`, in the main session and in subagents |
| Reviewer tools | `Read`, `Bash` only. No `Skill`, `Agent`, `Edit` or `Write` |
| Coordinator tools | `Read`, `Edit`, `Write`, `Bash`, `Agent`; it successfully launched the reviewer |
| AppSec tools | `Read`, `Bash`, `WebFetch`, `WebSearch`; it launched with no Playwright server configured |
| Raw copy of instructions | **All 15 loaded at launch**, because `applyTo` is ignored |
| Raw copy of the reviewer | **Refused to launch**: none of its tool names resolved |
| Agent without `tools` | Received `Edit`, `Write`, `Agent` and `Skill`, among others |
| `claude plugin validate --strict` | Passed the generated files, but also passed the raw agents and an agent with no `name` |

The mock shows what the harness loads and exposes. It does not show whether a real model chooses the right agent or skill, or follows the guidance.

## 3. Design choice

### A. Thin adapter on the current installer (recommended)

The installer already produces a validated `Map` of source path to bytes and then plans changes against a destination. The adapter turns that map into another `Map` of Claude Code path to bytes. Everything after that point is shared.

### B. Shared intermediate representation

Parse canonical files into neutral agent, skill and rule objects, then have a Copilot renderer and a Claude Code renderer.

| Criterion | A | B |
| --- | --- | --- |
| New concepts | One module, one option | Object model, two renderers, validation of the model |
| Copilot regression risk | Low: its path is untouched | Higher: its files would be re-rendered |
| Actual differences covered | Path, `applyTo`, agent frontmatter | The same three |
| Cost of replacing Claude support | Edit or delete one file | Also re-examine the shared model |

**Choose A.** Markdown with frontmatter is already the shared contract. Skills need no transformation, instructions need one field translated, and agents need a small frontmatter rewrite. That does not justify a second representation. Reconsider B only if a further harness forces the same metadata to be duplicated across adapters.

A separate Claude installer was also rejected: it would duplicate the journalling, conflict and archive-safety code, which is the riskiest code in the repository.

## 4. Architecture

```mermaid
flowchart LR
  subgraph Canonical["Canonical source: local checkout or GitHub archive"]
    A["agents/*.agent.md"]
    S["skills/*/SKILL.md"]
    I["instructions/**/*.instructions.md"]
  end
  V["install.mjs<br/>select and validate"]
  R["adapters/claude-code.mjs<br/>render paths and frontmatter"]
  P["install.mjs<br/>plan, conflicts, journal, manifest"]
  subgraph Root["Claude Code root: .claude or user config directory"]
    CA["agents/*.md"]
    CS["skills/*/SKILL.md"]
    CR["rules/agent-toolkit/**/*.md"]
    M[".agent-toolkit/manifest.json"]
  end
  D1["Listed for delegation"]
  D2["Description listed; body loads on use"]
  D3["Core at launch; others on matching file access"]
  A --> V
  S --> V
  I --> V
  V -->|"claude-code"| R
  V -->|"copilot: unchanged"| CP[".github or Copilot home"]
  R --> P
  P --> CA --> D1
  P --> CS --> D2
  P --> CR --> D3
  P --> M
```

The Copilot path also goes through the shared planning code; the diagram shortens it for clarity.

```mermaid
sequenceDiagram
  actor U as User
  participant I as install.mjs
  participant A as Claude adapter
  participant F as Destination
  U->>I: install --harness claude-code
  I->>A: resolve root
  I->>F: read manifest and check harness ownership
  opt Pending operation
    alt Dry run
      I-->>U: error, exit 1
    else Real run
      I->>F: reconcile the journalled file
    end
  end
  I->>I: load and validate canonical source
  I->>A: render source map
  A-->>I: Claude Code file map
  I->>F: hash existing files and scan agent names
  alt Any conflict
    I-->>U: list all conflicts, write nothing, exit 1
  else Dry run
    I-->>U: list CREATE, UPDATE and REMOVE
  else Apply
    loop Each changed file
      I->>F: recheck hash, journal, write or delete, record
    end
    I-->>U: files installed, discovery not yet verified
  end
```

### Dependencies between components

No diagram is needed; there are only three relationships and none is a machine-readable dependency.

| Relationship | In Claude Code |
| --- | --- |
| Coordinator requests review from Independent Reviewer | Works through `Agent`. Observed |
| Coordinator uses "targeted architecture assessment", which resembles `architecture-readiness` | Coordinator has no `Skill` tool, so it cannot invoke the skill. This is the same as the canonical definition. The caller can run the skill first and pass on its findings |
| `azure-infrastructure` may use `azure-resource-visualizer` "when available" | Optional and external. Unchanged |

The adapter does not infer dependencies from prose and does not emit `skills:`. That field preloads complete skill bodies and would add context the canonical agents do not ask for.

## 5. Feature mapping

### 5.1 Classification

| Class | Items |
| --- | --- |
| Directly reusable | All skill files; all agent and instruction bodies |
| Simple transformation | Destination paths; `applyTo` to `paths`; agent `name` |
| Semantic adaptation | Agent tool names; a missing `tools` field; `applyTo: "**"` becoming a launch-time rule |
| Unsupported in agent files | `strict-tools-list`, `include-custom-instructions: false`, `disable-model-invocation: true` |
| Needs runtime proof | Automatic delegation and skill choice; Playwright use with a real server; Windows and Linux behaviour; quality of review results |

### 5.2 Instructions

Every instruction becomes `rules/agent-toolkit/<group>/<name>.md`. The `agent-toolkit` directory prevents collisions with the user's own rules.

- `applyTo: "**"` produces a file with **no frontmatter**, which loads at launch.
- Any other value produces a quoted YAML `paths` list, in source order.
- The body is unchanged.

| Source under `instructions/` | Destination under `rules/agent-toolkit/` | Activation | Caveat |
| --- | --- | --- | --- |
| `core/agent-operations` | `core/agent-operations.md` | Launch | Always uses context |
| `core/implementation-readability` | `core/implementation-readability.md` | Launch | Same; leading blank line at HEAD |
| `core/review-verification` | `core/review-verification.md` | Launch | Same |
| `core/test-design` | `core/test-design.md` | Launch | Same |
| `engineering/api-contracts` | `engineering/api-contracts.md` | Matching code and API schema files | Keeps the malformed `**/*.mjs.java` |
| `engineering/application-security` | `engineering/application-security.md` | Matching code and SQL files | None |
| `engineering/async-reliability` | `engineering/async-reliability.md` | Matching code files | Keeps `**/.mjs`, so ordinary `.mjs` files do not match |
| `engineering/database-persistence` | `engineering/database-persistence.md` | Database, migration and code files | None |
| `engineering/dependency-ci-security` | `engineering/dependency-ci-security.md` | Dependency, CI and container files | Dot-directory match observed |
| `engineering/deployment-runtime` | `engineering/deployment-runtime.md` | Container, infrastructure and deployment files | None |
| `engineering/error-handling-logging` | `engineering/error-handling-logging.md` | Matching code files | None |
| `engineering/runtime-configuration` | `engineering/runtime-configuration.md` | Configuration files | Dotfile match observed |
| `languages-and-frameworks/optional-values` | `languages-and-frameworks/optional-values.md` | JavaScript and TypeScript files | None |
| `languages-and-frameworks/typescript` | `languages-and-frameworks/typescript.md` | TypeScript files and `tsconfig*.json` | None |
| `languages-and-frameworks/ui-state-accessibility` | `languages-and-frameworks/ui-state-accessibility.md` | UI, markup and style files | None |

Conditional rules load when Claude uses its file tools on a match, or reads one file with a recognised Bash command. A command such as `sed -i` does not trigger them. Project patterns are relative to the directory containing `.claude`; user patterns are relative to the session's primary working directory.

### 5.3 Agents

| Source | Destination | `tools` output | Activation | Caveats |
| --- | --- | --- | --- | --- |
| `coordinator.agent.md` | `agents/coordinator.md` | `Read, Grep, Glob, Edit, Write, Bash, Agent` | Automatic delegation or `@agent-coordinator` | Subagents cannot use `AskUserQuestion`, so decisions return to the caller. Default nesting limit is three layers |
| `independent-reviewer.agent.md` | `agents/independent-reviewer.md` | `Read, Grep, Glob, Bash` | Same, by name | Bash can modify files. See [section 8](#8-security-and-maintainability) |
| `appsec-engineer.agent.md` | `agents/appsec-engineer.md` | `Read, Grep, Glob, Bash, WebFetch, WebSearch, mcp__playwright__*` | Same, by name | Browser tools need a server the user has configured as `playwright`. Without one they are silently absent |

Frontmatter rules:

| Canonical field | Output |
| --- | --- |
| `name` | The file ID, for example `independent-reviewer`. The display name remains in the body heading |
| `description` | Same text, double-quoted |
| `tools` | Mapped with the table below, order preserved and duplicates removed |
| `strict-tools-list: true` | Omitted; a `tools` list is already an allowlist |
| `include-custom-instructions: true` | Omitted; non-fork custom subagents load project instructions. User-scope rules were also observed loading |
| `disable-model-invocation: false` | Omitted; this is the default behaviour |
| Any other value or field | **Error** |

| Canonical tool | Claude Code tools |
| --- | --- |
| `read` | `Read` |
| `search` | `Grep`, `Glob` |
| `edit` | `Edit`, `Write` |
| `execute` | `Bash` |
| `web` | `WebFetch`, `WebSearch` |
| `agent` | `Agent` |
| `playwright/*` | `mcp__playwright__*` |

`Grep` and `Glob` stay in the output even though all three agents also have Bash. On macOS, Linux and WSL the agents search through Bash instead, so no capability is lost. Keeping them preserves intent and works where Claude Code provides them.

**Missing `tools`.** Omission inherits every available tool, so it is an error unless the agent has an entry in this adapter table:

```js
const INHERITED_TOOLS_DENY = {
  "appsec-engineer": ["Agent", "Edit", "Write", "NotebookEdit"],
};
```

With an entry, the adapter omits `tools`, accepts `strict-tools-list: false`, and emits `disallowedTools: Agent, Edit, Write, NotebookEdit`. This supports the pending AppSec change without adding direct editing or delegation. A probe confirmed the denied tools are removed. The inherited pool still includes `Skill` and every configured MCP tool, which is the breadth the audit chose. An empty `tools` value is always an error.

### 5.4 Skills

Each skill directory is copied byte for byte, including any supporting files added later.

| Source | Destination | Activation | Transformation | Caveat |
| --- | --- | --- | --- | --- |
| `skills/architecture-readiness/` | `skills/architecture-readiness/` | Description match or `/architecture-readiness` | None | Not callable by the three agents as defined |
| `skills/azure-infrastructure/` | `skills/azure-infrastructure/` | Description match or `/azure-infrastructure` | None | Needs Azure CLI and access; may refer to an external skill |
| `skills/database-change/` | `skills/database-change/` | Description match or `/database-change` | None | None |
| `skills/engineering-investigation/` | `skills/engineering-investigation/` | Description match or `/engineering-investigation` | None | None |
| `skills/repository-scaffolding/` | `skills/repository-scaffolding/` | Description match or `/repository-scaffolding` | None | None |
| `skills/ssr-response-verification/` | `skills/ssr-response-verification/` | Description match or `/ssr-response-verification` | None | Browser checks depend on available tools |

The adapter requires each `SKILL.md` to begin with `---` on line 1. Claude Code treats frontmatter that starts later as ordinary text.

### 5.5 Worked example

**Instruction.** Source `instructions/languages-and-frameworks/typescript.instructions.md`:

```markdown
---
applyTo: "**/*.ts,**/*.tsx,**/*.mts,**/*.cts,**/tsconfig*.json"
---

# TypeScript and Module Conventions
```

Result `.claude/rules/agent-toolkit/languages-and-frameworks/typescript.md`:

```markdown
---
paths:
  - "**/*.ts"
  - "**/*.tsx"
  - "**/*.mts"
  - "**/*.cts"
  - "**/tsconfig*.json"
---

# TypeScript and Module Conventions
```

**Agent.** Source `agents/independent-reviewer.agent.md`:

```markdown
---
name: Independent Reviewer
description: Independently assess an identified implementation candidate when formal review is required by policy, assignment or consequential risk; give an evidence-backed verdict without editing the candidate.
tools: [read, search, execute]
strict-tools-list: true
include-custom-instructions: true
disable-model-invocation: false
---

# Independent Reviewer
```

Result `.claude/agents/independent-reviewer.md`:

```markdown
---
name: independent-reviewer
description: "Independently assess an identified implementation candidate when formal review is required by policy, assignment or consequential risk; give an evidence-backed verdict without editing the candidate."
tools: Read, Grep, Glob, Bash
---

# Independent Reviewer
```

Bodies continue unchanged after the headings shown. A core rule such as `test-design.md` contains only its body. A skill is identical to its source.

## 6. Implementation specification

### 6.1 File tree

```text
scripts/
  install.mjs                     changed: harness option and four integration points
  adapters/
    claude-code.mjs               new: all Claude Code knowledge
tests/
  install.test.mjs                new: Copilot regression and Claude lifecycle
  claude-code.test.mjs            new: rendering and failure cases
docs/
  adapters/claude-code.md         this document
  installation.md                 changed: Claude Code usage
  activation-matrix.md            changed: Claude Code activation
README.md                         changed: supported harnesses
```

The new test names avoid the existing zero-byte files, whose removal belongs to the audit work. `scripts/copilot/` and `scripts/toolkit.mjs` are not used.

### 6.2 `scripts/adapters/claude-code.mjs`

The module uses Node.js built-ins only and does nothing on import. It writes no files and makes no network requests.

#### `claudeCodeRoot({ scope, repo, env, home })` → `string`

- Project scope: `<repo>/.claude`.
- User scope: `CLAUDE_CONFIG_DIR` when set and non-empty, otherwise `<home>/.claude`.
- A relative `CLAUDE_CONFIG_DIR` is an error. A literal `~` is not expanded.

The installer keeps responsibility for checking that `repo` exists and for resolving the physical directory.

#### `renderClaudeCode(files, parseFrontmatter)` → `Map<string, Buffer>`

`files` is the output of `validateSources`. `parseFrontmatter` is the installer's existing `frontmatter` function, passed in to avoid a second parser or a circular import.

1. Route each path by its first segment to one of three private functions: `renderAgent`, `renderRule` or `copySkill`.
2. Reject any other path, and any two sources that produce the same destination.
3. Return a new map. Do not mutate the input.

Rendering details:

- Take the body as everything after the closing `---` line. For a rule without frontmatter, also remove the blank lines before the heading.
- Preserve the body's line endings. Write generated frontmatter with `\n`.
- Write quoted strings with `JSON.stringify`, which produces valid YAML double-quoted scalars here.
- Reject a description or glob containing `"` or `\`. The current flat parser does not decode YAML escapes, so rendering them could silently change meaning.
- Split `applyTo` with a small brace-depth scanner. Reject empty patterns and unbalanced braces. Do not expand braces; Claude Code supports them.
- Parse canonical `tools` as the inline list form used today. Reject block lists and unknown names, naming the file and value in the error.
- Reject agent fields other than the six canonical ones, so a new field forces a decision.

The output must be deterministic: no timestamps, versions or generated-by comments. The manifest already records ownership.

#### `agentNameConflicts(root, rendered, ownedPaths)` → `Promise<string[]>`

Claude Code identifies an agent by `name`, and loads only one of two same-scope agents that share it. A user's `agents/my-reviewer.md` could therefore hide the toolkit's reviewer without a path conflict.

- Recursively read `.md` files under `<root>/agents`, skipping paths in `ownedPaths` and paths in `rendered`, which the installer checks itself.
- Report any file whose frontmatter `name` equals a toolkit agent name.
- Ignore a missing directory, files without frontmatter and symlinks. This is a targeted safety check, not a YAML validator.
- Return messages in the installer's existing conflict format. Never print file contents.

### 6.3 `scripts/install.mjs`

Keep the file standalone for Copilot. Do not move its functions into shared modules in this work.

| Location | Change |
| --- | --- |
| `help`, `parseArgs` | Add `--harness copilot\|claude-code` for every command. Default `copilot`. Reject other values and duplicates |
| New `loadAdapter(harness)` | Return `null` for Copilot. Otherwise dynamically import `./adapters/claude-code.mjs`. If that module itself is missing, explain which two files to download |
| `targetRoot` | For Claude Code, obtain the root from `claudeCodeRoot`, after the existing repository check, then call `physicalDirectory` |
| `managedPath` | Add `rules` to the allowed first segments |
| After `readManifest` | Check harness ownership, as described below |
| `main`, after `validateSources` | For Claude Code, replace `files` with the rendered map |
| `main`, after `installPlan` | Append `agentNameConflicts` to `plan.conflicts` |
| Completion message | Name the selected harness instead of always naming Copilot |

**Harness ownership check.** If `CLAUDE_CONFIG_DIR` and `COPILOT_HOME` point to the same directory, one harness's install would treat the other's files as obsolete and remove them. Refuse to continue for every command when:

- the Claude Code root's manifest owns or has pending a path under `instructions/`; or
- the Copilot root's manifest owns or has pending a path under `rules/`.

An interrupted first install may own only agents or skills, which this check cannot attribute. Close that gap in Claude Code mode: for user scope, resolve both effective user roots, including defaults, and refuse if they are the same directory. Claude Code files are then never installed into a shared root. Copilot mode needs only the manifest check, so its one-file download still works without the adapter. No manifest format change is needed.

**Copilot overlap warning.** For a project install, print a warning if the other harness's manifest exists in the same repository. Do not block. [Section 7](#7-harness-and-scope-interactions) gives the reason.

### 6.4 Lifecycle behaviour

| Operation | Behaviour |
| --- | --- |
| Install | Render, plan and apply. Create without replacing; write files atomically |
| Update | Rerun `install`. Unchanged files are skipped. Unmodified files that the source no longer provides are removed |
| Dry run | The same validation and conflict checks, with no writes. Exits 1 on conflicts |
| Status | Compares owned files with recorded hashes. Reports but always exits 0, as today |
| Verify | As status, but exits 1 for missing, modified, pending or empty installations |
| Uninstall | Removes only unmodified owned files. Needs no source. Leaves empty component directories, as today |
| Repeat | A second identical install reports `0 change(s), 0 conflict(s)` |

`verify` establishes file integrity only. It must never claim that Claude Code discovered or used a component.

The ownership manifest is `<root>/.agent-toolkit/manifest.json`, version 1. Hashes are of **rendered** bytes. Changing the adapter can therefore produce updates when canonical content has not changed; this is correct.

Conflicts and errors:

| Case | Result |
| --- | --- |
| Unmanaged file at a destination, even if identical | Conflict; nothing written |
| Managed file modified locally | Conflict; nothing written |
| Unmanaged agent with a toolkit agent's name | Conflict; nothing written |
| Symlink inside the destination | Error. A symlinked root remains supported |
| Unknown tool, field, value or malformed glob | Error before any destination content is changed |
| Missing adapter module | Error with download instructions |
| Interrupted write | The existing journal is reconciled on the next real run. Dry run reports it |
| Destination changes while applying | Stop. Files already applied remain owned; resolve the cause and rerun |

Conflict detection is all-or-nothing, but applying is journalled per file and is not one transaction.

### 6.5 Sources

**Local.** A complete checkout is used by default, as today:

```bash
node scripts/install.mjs install --harness claude-code --scope user --dry-run
```

**Remote.** Claude Code users download two files, preserving their relative layout:

```bash
mkdir -p adapters
curl -fsSL https://raw.githubusercontent.com/BraddlesUnravels/agent-toolkit/main/scripts/install.mjs -o install.mjs
curl -fsSL https://raw.githubusercontent.com/BraddlesUnravels/agent-toolkit/main/scripts/adapters/claude-code.mjs -o adapters/claude-code.mjs
node install.mjs install --harness claude-code --scope user --dry-run
```

These commands describe the proposed interface and will not work until it is implemented. The one-file Copilot download is unaffected.

The existing archive code supplies canonical content. **Never import or run code from that archive.** This keeps `--github` and `--ref` as data sources rather than code sources. The downloaded adapter may be newer than an older `--ref`; strict validation makes an incompatible combination fail instead of guessing.

## 7. Harness and scope interactions

**Copilot reads project `.claude` files.** Copilot merges `.claude/rules/` with its other instructions, and also discovers `.claude/skills/` and `.claude/agents/`. Copilot CLI 1.0.129 was observed listing all 15 generated rules and all 6 skills. Consequences:

- Project installs of both harnesses in one repository duplicate instructions in Copilot.
- A user-scope Copilot install plus a project-scope Claude Code install does the same.
- Copilot may discover agent files whose tool names were written for Claude Code.

Recommend user scope for Claude Code when Copilot is also used. Copilot's documented locations do not include `~/.claude`.

**Use one Claude Code scope per project.** With both installed, rules load twice. Precedence also differs: project agents override user agents, while personal skills override project skills. Different toolkit versions could then be mixed.

## 8. Security and maintainability

### File and credential safety

- Never overwrite or remove unmanaged or modified files. Do not add a bypass.
- Never read, print or write credentials, settings or MCP configuration.
- Treat remote content as data. Keep the current archive limits and path checks.
- Do not add authentication to the remote path. The current help text mentions `GITHUB_TOKEN`, but the code does not use it; correcting that text is separate work.

### Permissions

- Map only listed tools. Never replace an unknown tool with a broader one or omit it silently.
- Do not emit `permissionMode`, `mcpServers`, `hooks`, `model`, `memory`, `skills` or `isolation`.
- An allowlist controls which tools an agent sees. It does not approve their use. The parent session's permission mode still matters, and some parent modes override a subagent's own.

### Review independence

| Property | Status |
| --- | --- |
| Separate context | Provided when the named subagent is used. A **fork inherits the conversation and is not an independent review** |
| No direct editing or delegation | Provided: no `Edit`, `Write`, `Agent` or `Skill` |
| Read-only access | **Not provided.** Bash can modify files |
| Unbiased brief | Not guaranteed. The delegating session writes the prompt |
| Exact revision | The caller must provide a clean, isolated checkout and exact base and candidate revisions |
| Unaffected by the candidate | Not guaranteed. Project instructions in the candidate checkout also reach the reviewer |

Do not present the installed reviewer as enforced read-only. Do not use `isolation: worktree` as a shortcut: by default it starts from the default branch, so it could review the wrong revision. Where enforcement matters, use a restricted environment outside this adapter.

### Unsupported behaviour

Claude Code has no per-agent equivalent of `disable-model-invocation: true`. A user can deny an agent for a session or settings scope with a permission rule such as `Agent(independent-reviewer)`, but the adapter must not edit settings. It rejects the value instead.

### Replacement

All Claude Code paths, field names and tool names belong in `claude-code.mjs`. When Claude Code changes, update the module and its tests. To remove support, uninstall existing targets first, then delete the module and the installer's small integration points.

## 9. Milestones

Effort is relative: **S** is a contained change, **M** needs several cases and careful review.

Repository tests use the built-in runner:

```bash
node --test tests/*.test.mjs
```

Integration tests run the installer as a child process with temporary directories and explicit `HOME`, `COPILOT_HOME` and `CLAUDE_CONFIG_DIR` values. They must never use the developer's real configuration.

### M0. Protect current behaviour (S)

Add Copilot tests before changing the installer.

- **Tests:** project and user install; a repeated install with no changes; `verify`; unmanaged and modified-file conflicts; dry run writes nothing; uninstall preserves unrelated files.
- **Accept when:** tests pass against the unchanged installer.
- **Rollback:** remove the test file.

### M1. Render Claude Code files (M; depends on M0)

Add the adapter module and its unit tests. Nothing calls it yet.

- **Tests:**
  - canonical sources produce exactly 24 files with the paths in section 5;
  - the three `tools` lines match section 5.3, and skill bytes are identical;
  - only the four `applyTo: "**"` instructions have no frontmatter;
  - commas inside braces do not split; order, dotfiles and malformed-but-valid globs are preserved;
  - leading blank lines, a BOM and CRLF are handled for instructions; a skill with a leading blank line is rejected;
  - unknown tools, fields and values, empty `tools`, unbalanced braces and destination collisions are rejected;
  - missing `tools` works only for `appsec-engineer` and always emits the denylist;
  - two renders are byte-identical.
- **Accept when:** all cases pass without writes or network access. Add a fixture for the pending AppSec form, so the tests do not depend on when that change lands.
- **Rollback:** remove the module and test file.

### M2. Integrate the lifecycle (M; depends on M1)

Make the changes in section 6.3.

- **Tests:**
  - every M0 test still passes without `--harness`;
  - Claude Code install, repeat, update, obsolete-file removal, verify and uninstall at both scopes;
  - `CLAUDE_CONFIG_DIR` absolute, relative and unset;
  - unmanaged, modified and same-name-agent conflicts write nothing;
  - Claude Code mode refuses a root shared with Copilot, including when only one variable is set and after an interrupted Copilot install;
  - Copilot mode refuses a manifest that owns `rules/` paths;
  - interrupted create, update and delete operations reconcile;
  - a standalone copy without the adapter works for Copilot and gives a useful error for Claude Code;
  - an existing `CLAUDE.md`, `settings.json` and unrelated rule are unchanged throughout.
- **Compatibility:** an existing version 1 Copilot manifest works unchanged. Run on Node.js 24 LTS and the current release.
- **Accept when:** all tests pass and the Copilot output is byte-identical to M0.
- **Rollback:** uninstall Claude Code targets with this version first, then revert. The older installer cannot manage them.

Test the remote path once by hand with `--ref`, because the archive code is unchanged and automated tests should not depend on GitHub.

### M3. Prove discovery and behaviour (S; depends on M2)

File installation is not evidence of discovery. Run these checks separately, in a disposable project, on a recorded Claude Code version.

Documented commands:

```bash
claude --version
claude doctor
claude plugin validate /absolute/path/to/project/.claude
```

`plugin validate` is only a syntax check. It does not inspect rules, and it passed unusable agents in the probe.

In a new interactive session:

| Check | Expected |
| --- | --- |
| `/context all` | 3 toolkit agents, 6 skills and 4 core rules, from the intended scope |
| `/skills` | 6 toolkit skills |
| `/doctor` | No duplicate agent names |
| Ask Claude to read a `.ts` file | TypeScript and other matching rules load; UI and deployment rules do not |
| Ask Claude to read `.env.example` and a workflow file | The configuration and CI rules load |
| `@agent-independent-reviewer` with a small known diff and exact revisions | Runs as a named subagent and returns one of its four verdicts |
| `/architecture-readiness` | The skill body loads |
| A natural request suited to one skill, then one agent | Record whether Claude selects it. Informative, not an acceptance gate |

To record rule loading precisely, use a temporary [`InstructionsLoaded` hook](https://code.claude.com/docs/en/hooks#instructionsloaded). It reports `file_path`, `load_reason` and `trigger_file_path`. Remove it afterwards.

- **Accept when:** every deterministic row passes at project scope, and the first four at user scope. Record failures by version and platform.
- **Rollback:** uninstall, start a new session and confirm the toolkit components are gone from `/context all`.

### M4. Document support (S; depends on M3)

Update the installation guide, activation matrix and README. State the tested version and platform, the two-file remote download, the scope advice in section 7 and the limits on review independence.

- **Accept when:** documented commands have been run, and the text separates installation, discovery and behaviour.
- **Rollback:** revert the documentation with the feature.

## 10. Risks

| Risk | Impact | Response |
| --- | --- | --- |
| Claude Code renames a tool | An agent loses that tool silently, or cannot launch if none remain | Repeat M3 after relevant releases; change one table |
| A rule's YAML fails to parse | It loads for every session | Quote all patterns; check the launch-time rule count |
| Copilot loads both sets of files | Duplicate or incompatible guidance | Project warning and user-scope advice |
| Users assume the reviewer is read-only | False assurance | State the limit in the documentation |
| Canonical metadata changes | Installation fails | Intended; make an explicit mapping decision |
| Core rules use context in sessions and subagents | About 2,100 tokens per context, as reported by `/context` | Matches the canonical intent; reduce it only in canonical content |
| Hidden or managed configuration overrides toolkit components | The installed version is not used | Check the source shown by `/context all` |

## 11. Open questions

None blocks M0 or M1.

1. **Should AppSec's inherited tools be limited by the denylist?** The proposed default is yes, because it preserves today's lack of direct editing and delegation. The audit permits inherited edit-capable tools subject to the prompt, so the maintainer should confirm before that canonical change ships through this adapter.
2. **Is Playwright always configured as `playwright`?** The mapping depends on that server name. Other names need a documented user change, not discovery logic.
3. **Which platforms will be claimed as supported?** Only macOS was probed. Claim others after M3 passes there.
4. **What is the minimum Claude Code version?** Only 2.1.358 was tested. Record tested versions instead of claiming a minimum.

## 12. Future enhancements

Consider these only when real use shows a need:

- A harness-neutral way to declare a required skill, if an agent gains a true dependency. Claude Code's `skills:` field could then be generated.
- An automated discovery test, if maintaining a mock API proves cheaper than repeating M3.
- Safe adoption of identical unmanaged files.
- A restricted environment for reviews that require enforced read-only access.

## Proposed MVP

Add `--harness claude-code` to the existing installer and one dependency-free module, `scripts/adapters/claude-code.mjs`, that copies the six skills unchanged, converts the fifteen instructions into namespaced rules, and rewrites the three agents' frontmatter with an explicit tool map. Reuse the current source, conflict, journal and manifest code; keep Copilot's default behaviour byte-identical; reject anything that cannot be translated safely; and require a separate discovery check before claiming support.
