# Codex CLI adapter: design and implementation plan

> [!NOTE]
> This is a historical, unimplemented design. Its references to Copilot-native
> `agents/*.agent.md` and `instructions/` as canonical source were superseded
> by [the implemented canonical format](../canonical-format.md). Any future
> implementation must consume `ToolkitIR v1`, not the old source layout.

**Status:** proposed; nothing in this document is implemented.
**Decision:** add one small adapter module, `scripts/adapters/codex.mjs`, and a `--harness codex` value to the existing installer. Reuse the installer's source, validation, conflict, journal and manifest code. Do not introduce an intermediate representation, wrappers or generated configuration.

Evidence labels used throughout:

- **Documented**: stated in the official documentation listed in [section 2.3](#23-verified-documentation).
- **Observed**: seen in the disposable probe described in [section 2.4](#24-probe-evidence). It holds for the tested version and platform only.
- **Unproven**: needs a runtime check before anyone relies on it.

Installing a file proves only that the file exists. Discovery proves that Codex loaded it. Neither proves that a model obeys the guidance, chooses a skill or delegates. This document keeps those three claims separate.

## 1. Intent and scope

Install the toolkit's existing agents, skills and instructions as native OpenAI Codex CLI components. Canonical files stay in `agents/`, `skills/` and `instructions/` and are maintained once. Everything specific to Codex lives in one replaceable module.

### MVP

- `install`, `status`, `verify` and `uninstall` for Codex, at user and project scope.
- The same local and remote sources, dry-run, ownership and conflict behaviour as the Copilot installer.
- All 3 agents as Codex custom agent TOML files.
- All 6 skills, copied byte-for-byte.
- The 4 core instructions as always-loaded `AGENTS.md` guidance, and the 11 conditional instructions as on-demand files referenced from a compact index.
- Unchanged Copilot behaviour when `--harness` is omitted.

### Non-goals

- Creating or editing `config.toml`, profiles, `.rules` files, hooks, MCP configuration, trust settings or credentials.
- Editing a user's or team's existing `AGENTS.md`. The adapter creates one only where none exists, at user scope.
- `agents/openai.yaml` skill metadata, plugins, marketplaces or MCP dependency declarations.
- Wrapper scripts, launchers, profiles or aliases that start Codex with particular flags.
- A generic multi-harness framework or intermediate representation.
- Changing canonical content.
- `--force`, a merge tool, or adoption of files installed by hand.

### Assumptions

- Node.js 24 LTS+, as the README requires. No new dependencies; in particular, no TOML library.
- The user installs, configures and authenticates Codex separately.
- The plan targets Codex CLI **0.180.0**, the latest npm release when this was written. Later versions need M3 repeated.
- One Codex scope is used per project. [Section 7](#7-harness-and-scope-interactions) explains why.

## 2. Baseline and evidence

### 2.1 Repository

| Item | Value |
| --- | --- |
| HEAD | `02c3f7d2dc2b74a1788223b2aac6c09b588e5c8e` (`main`) |
| Working tree | The accepted token-audit changes are applied but uncommitted. `docs/adapters/` and `docs/reviews/` are untracked |
| Canonical content | 3 agents, 6 skills (each only `SKILL.md`), 15 instructions (4 core, 8 engineering, 3 languages and frameworks) |
| Installer | `scripts/install.mjs`: one standalone file, no exports, runs `main()` on load. `AGENTS` and `SKILLS` are hard-coded lists |
| Tests | None in the working tree |
| Sibling design | [`claude-code.md`](claude-code.md) proposes the same thin-adapter approach. This plan is compatible with it but does not depend on it ([section 6.3](#63-scriptsinstallmjs)) |

### 2.2 Audit changes this design depends on

`docs/reviews/token-rule-audit-implementation-spec.md` records accepted changes that are present in the working tree but not in HEAD. The adapter must accept both forms.

| Accepted change | Adapter requirement |
| --- | --- |
| Brace globs in `applyTo` | Copy globs verbatim into the index; never expand or split them in a way that changes meaning |
| Leading blank lines removed from instructions | Strip leading blank lines before the frontmatter, as the installer already does |
| AppSec has no `tools` and sets `strict-tools-list: false` | Handle a missing `tools` field explicitly ([section 5.3](#53-agents)) |

The audit rejected adding a `skill` tool to Coordinator and setting `disable-model-invocation: true` on it. This design reintroduces neither.

### 2.3 Verified documentation

Accessed 29 December 2026. The `developers.openai.com/codex/...` URLs currently redirect to `learn.chatgpt.com/docs/...`; cite the canonical form.

| Topic | Source | Facts relied on |
| --- | --- | --- |
| Instructions | [AGENTS.md](https://developers.openai.com/codex/guides/agents-md) | Global file is `$CODEX_HOME/AGENTS.override.md`, else `$CODEX_HOME/AGENTS.md` (default `~/.codex`). Project files are found by walking from the project root to the working directory, at most one per directory, and concatenated root-first. Empty files are skipped. Reading stops at `project_doc_max_bytes`, default 32 KiB. **No path-glob scoping exists** |
| Skills | [Agent Skills](https://developers.openai.com/codex/skills) | `<dir>/<name>/SKILL.md` with required `name` and `description`. Project skills in `.agents/skills` from the working directory up to the repository root; user skills in `$HOME/.agents/skills`. Explicit invocation with `$name` or `/skills`; implicit invocation by default. Since 0.176.0 the initial skill list omits descriptions unless `omit_skill_descriptions` is disabled. Duplicate names are not merged. Skills follow the [Agent Skills](https://agentskills.io) open format |
| Custom agents | [Subagents](https://developers.openai.com/codex/subagents) | Standalone TOML files in `~/.codex/agents/` or `.codex/agents/`. Required: `name`, `description`, `developer_instructions`. `name` is the identity. Agents inherit the parent's sandbox, approvals and MCP servers. "Custom agent instructions can ask an agent to avoid edits, but they don't create a separate read-only sandbox." Codex delegates after a direct request or applicable `AGENTS.md` or skill instructions |
| Configuration | [Advanced configuration](https://developers.openai.com/codex/config-file/config-advanced), [Configuration reference](https://developers.openai.com/codex/config-file/config-reference) | `CODEX_HOME` holds configuration. Project `.codex/` layers load only for trusted projects. `skills.config` enables or disables skills by name or path. `project_doc_fallback_filenames` and `project_doc_max_bytes` control instruction discovery |
| Security | [Approvals and security](https://developers.openai.com/codex/agent-approvals-security) | Sandbox modes `read-only`, `workspace-write` (default, network off) and `danger-full-access`; approval policies `on-request` and `never` |
| Command rules | [Rules](https://developers.openai.com/codex/rules) | Experimental Starlark `prefix_rule(...)` files in `rules/` beside active config layers; most restrictive decision wins; testable with `codex execpolicy check` |
| CLI | [CLI reference](https://developers.openai.com/codex/cli/reference) | `--sandbox`, `--ask-for-approval`, `-C`, `codex exec`, `codex features`, `codex execpolicy`, `codex debug prompt-input` |
| Layers | [Customization overview](https://developers.openai.com/codex/customization/overview) | Instructions in `~/.codex/AGENTS.md` and repository `AGENTS.md`; skills in `~/.agents/skills` and `.agents/skills` |
| Copilot overlap | Copilot CLI 1.0.129 built-in help (`copilot skill --help`) | Copilot discovers skills in `.agents/skills/` and `~/.agents/skills/`, and loads `AGENTS.md`. The `ignoredSkillsLocations` setting excludes a skill directory |

### 2.4 Probe evidence

Codex CLI **0.180.0** was installed from npm into a temporary directory on macOS, with an isolated `HOME` and `CODEX_HOME` and no credentials. Hand-written sample files were placed in a temporary Git project. `codex debug prompt-input "hi"` renders the model-visible input as JSON without calling a model. The temporary directories were deleted afterwards.

| Check | Observed result |
| --- | --- |
| Credentials | `debug prompt-input`, `features list` and `execpolicy check` all ran without authentication |
| Global and project `AGENTS.md` | Both present, global first, joined by a `--- project-doc ---` separator, inside one `# AGENTS.md instructions for <cwd>` message |
| Nested `AGENTS.md` | From a subdirectory, both root and subdirectory files were included |
| 32 KiB limit | A 40,000-byte project `AGENTS.md` was cut at exactly 32,768 bytes, silently. Text past the limit was lost |
| User agent in `$CODEX_HOME/agents/` | Listed under "Available roles" in the `spawn_agent` tool, with its description |
| Project agent in `.codex/agents/` | **Absent in an untrusted project. Present once the project was trusted** |
| Malformed agent (no `description`) | **Silently ignored.** No error, no warning |
| Hyphenated agent name | `appsec-engineer` was accepted. The file name need not match `name` |
| Skills | User (`~/.agents/skills`) and project (`.agents/skills`) skills listed as `- <name>: (file: <path>)`. **No descriptions** |
| `omit_skill_descriptions` | `codex features list` reports it as stable and enabled. Disabling it restored descriptions |
| `$CODEX_HOME/skills` | Still discovered, although the current documentation does not list it |
| Command rules | `codex execpolicy check` returned `forbidden` for `git push --force origin main` against a sample rule, and no match for `git status` |
| Read-only sandbox | With `sandbox_mode=read-only`, the permissions text told the model that only reading is permitted |
| Subagent depth setting | The 0.180.0 binary contains an `agents.max_depth` configuration key that the current documentation does not list. Nested spawning is therefore limited by configuration; the default was not determined |

The probe shows what Codex loads and exposes. It does not show whether a model follows the guidance, selects an agent or skill, or reads a referenced file.

## 3. Design choice

### A. Thin adapter on the current installer (recommended)

The installer already produces a validated `Map` of source path to bytes and plans changes against a destination. The adapter turns that map into Codex paths and bytes. Everything after that point is shared.

### B. Shared intermediate representation

Parse canonical files into neutral objects, then render per harness.

| Criterion | A | B |
| --- | --- | --- |
| New concepts | One module, one option value, multi-root planning | Object model, renderers, model validation |
| Copilot regression risk | Low: its path is untouched | Higher: its output would be re-rendered |
| Actual differences covered | Paths, agent TOML, instruction index | The same |
| Cost of removing Codex support | Delete one module and the integration points | Also re-examine the shared model |

**Choose A.** Skills need no transformation, agents need a mechanical TOML rewrite, and instructions need one generated file. That does not justify a second representation. A separate Codex installer was rejected because it would duplicate the journalling, conflict and archive-safety code.

### Rejected alternatives for instructions

Codex has no equivalent of `applyTo`. Every option for the 11 conditional instructions is a degradation:

| Option | Context cost | Activation | Verdict |
| --- | --- | --- | --- |
| Concatenate all 15 into `AGENTS.md` | About 23 KB in every session and every subagent; a large share of the 32 KiB budget | Always, regardless of file type | Rejected: global prompt bloat, and risk of truncating a project's own `AGENTS.md` content |
| Convert the 11 into skills | Names only, because descriptions are omitted by default | Depends on the model choosing a skill by name | Rejected: skills are for procedures, and selection would be weaker than an explicit index |
| Place `AGENTS.md` files in matching directories | None | Directory-based, not file-type-based | Rejected: needs writes across the user's repository and cannot express extension globs |
| **Core in `AGENTS.md`; the 11 as files plus a glob index** | About 11 KB | Core always; conditional files when the model follows the index | **Chosen** |

### Rejected alternative for skills

Installing user skills into `$CODEX_HOME/skills` would keep every user-scope file under one root and avoid Copilot's `~/.agents/skills` discovery. It works in 0.180.0 (Observed), but the current documentation does not list it. Use the documented `$HOME/.agents/skills` and handle two roots ([section 6.3](#63-scriptsinstallmjs)).

## 4. Architecture

```mermaid
flowchart LR
  subgraph Canonical["Canonical source: local checkout or GitHub archive (data only)"]
    A["agents/*.agent.md (3)"]
    S["skills/*/SKILL.md (6)"]
    IC["instructions/core/* (4)"]
    IX["instructions/engineering/* (8)<br/>instructions/languages-and-frameworks/* (3)"]
  end

  subgraph Installer["scripts/install.mjs (shared)"]
    V["validateSources"]
    P["installPlan per root<br/>conflicts aggregated"]
    J["applyPlan + journal<br/>manifest per root"]
  end

  subgraph Adapter["scripts/adapters/codex.mjs"]
    RA["renderAgent → TOML"]
    RS["copySkill (bytes unchanged)"]
    RG["renderGuidance → AGENTS.toolkit.md<br/>core bodies + glob index + skill index"]
    RX["copyInstruction (bytes unchanged)"]
  end

  subgraph CodexHome["Root A: $CODEX_HOME or {repo}/.codex"]
    TA["agents/{id}.toml"]
    TG["toolkit-instructions/AGENTS.toolkit.md"]
    TX["toolkit-instructions/{group}/{name}.instructions.md"]
    AM["AGENTS.md (user scope, only if absent)"]
  end

  subgraph AgentsHome["Root B: $HOME/.agents or {repo}/.agents"]
    TS["skills/{name}/SKILL.md"]
  end

  subgraph Discovery["Codex discovery (per session)"]
    D1["Global/project AGENTS.md chain<br/>(32 KiB, always loaded)"]
    D2["spawn_agent roles<br/>(project roles need trust)"]
    D3["Skill list: names and paths"]
    D4["Model reads indexed file<br/>when editing matching paths (Unproven)"]
  end

  A --> V; S --> V; IC --> V; IX --> V
  V --> RA & RS & RG & RX
  RA --> TA
  RS --> TS
  RG --> TG & AM
  RX --> TX
  TA & TG & TX & AM & TS --> P --> J
  AM --> D1
  TG -. "user adds pointer or content" .-> D1
  TA --> D2
  TS --> D3
  TX --> D4
```

```mermaid
sequenceDiagram
  actor U as User
  participant I as install.mjs
  participant C as adapters/codex.mjs
  participant A as Root A manifest
  participant B as Root B manifest
  participant FS as File system

  U->>I: install --harness codex --scope user [--dry-run]
  I->>I: parseArgs, read source, validateSources
  I->>C: codexTargets(scope, repo, env, home)
  C-->>I: [root A, root B], allowed prefixes, optional paths
  I->>I: refuse if any root equals another harness root
  I->>C: renderCodex(files, frontmatter, targets)
  C-->>I: Map per root (or error before any write)
  I->>A: readManifest + resume pending journal
  I->>B: readManifest + resume pending journal
  I->>I: installPlan per root, merge conflicts
  alt any conflict (unmanaged, modified, same-name agent)
    I-->>U: list conflicts, exit 1, nothing written
  else dry run
    I-->>U: planned changes and notices, nothing written
  else apply
    I->>FS: root B: journal, link-create or atomic update, record hash
    I->>FS: root A: journal, link-create or atomic update, record hash
    I-->>U: summary + notices (e.g. AGENTS.md not wired)
  end
  Note over I,FS: Interruption leaves a pending journal entry.<br/>The next real run reconciles it before planning.

  U->>I: install again (update)
  I->>I: same flow. Unchanged files skipped, changed files updated,<br/>unmodified files no longer rendered are removed

  U->>I: uninstall --harness codex --scope user
  I->>A: uninstallPlan: owned, unmodified files only
  I->>B: uninstallPlan: owned, unmodified files only
  alt modified owned file
    I-->>U: conflict, exit 1, nothing removed
  else
    I->>FS: remove per root, journalled, manifests emptied
  end
```

### Dependencies between components

| Dependency | Codex behaviour | Handling |
| --- | --- | --- |
| Coordinator delegates formal review to Independent Reviewer | Native `spawn_agent` with role `independent-reviewer`. Nested spawning is limited by the undocumented `agents.max_depth` (Observed), so a spawned Coordinator may be unable to spawn the reviewer | **Do not depend on nesting.** The main session delegates review: the generated guidance tells it to spawn the reviewer, and the Coordinator's generated line tells it to return a review brief when it cannot spawn agents ([section 5.3](#53-agents)). Do not set `max_depth`. M3 records whether nesting works, for information only |
| Coordinator's "targeted architecture assessment" resembles `architecture-readiness` | Skills are available to subagents (Documented). No dependency is declared | None. Do not add a canonical skill dependency |
| `azure-infrastructure` mentions the external `azure-resource-visualizer` skill | Not shipped by the toolkit | None. The body already treats it as optional |
| Agents expect toolkit instructions (`include-custom-instructions: true`) | Whether subagents receive the `AGENTS.md` chain is **Unproven** | M3 decides. If inherited, emit nothing. If not, inline the 4 core bodies into each agent's `developer_instructions` ([section 5.3](#53-agents)). Never use a "read this file" pointer for core guidance |

## 5. Feature mapping

### 5.1 Classification

| Canonical feature | Codex equivalent | Class |
| --- | --- | --- |
| Skill folder with `SKILL.md` | Same format | Native |
| Agent name, description, body | TOML `name`, `description`, `developer_instructions` | Native, transformed |
| `applyTo: "**"` instruction | `AGENTS.md` content | Native, transformed |
| `applyTo` with path globs | None. Index of globs and file paths in `AGENTS.md` | **Degraded**: model-dependent |
| `tools` allowlist and `strict-tools-list` | None per agent. Parent sandbox and approvals apply to all agents | **Unsupported**: one prompt line plus documented sandbox use |
| `disable-model-invocation: false` | Default behaviour | Native (nothing emitted) |
| `disable-model-invocation: true` | None | **Unsupported**: rejected |
| `include-custom-instructions: true` | Default inheritance (Unproven) | Nothing emitted |
| `include-custom-instructions: false` | None | **Unsupported**: rejected |
| Skill description used for selection | Names only by default | **Degraded**: skill index in generated guidance |

### 5.2 Instructions

The adapter produces one generated file, `toolkit-instructions/AGENTS.toolkit.md`, and copies the 11 conditional instruction files unchanged beside it.

**Generated file layout**, in this fixed order:

1. A heading and two sentences saying that this is agent-toolkit guidance and that conditional guidance is listed below.
2. The 4 core instruction bodies, in the canonical path order, with frontmatter and leading blank lines removed. Bodies keep their own `#` headings.
3. `## Path-specific guidance`: one bullet per conditional instruction, in canonical path order, with the `applyTo` value verbatim and the path to read.
4. `## Toolkit skills`: one bullet per skill with its name and canonical description copied verbatim, and a reminder that `$<name>` invokes it. Codex lists skills by name only by default (Observed), so this index is what restores description-based selection. It costs about 1.2 KB, comparable to the descriptions Copilot already loads. Enabling `omit_skill_descriptions = false` instead was rejected: it loads descriptions for every installed skill and needs a configuration edit.
5. `## Toolkit agents`: two fixed sentences. For a formal independent review, the main session spawns `independent-reviewer` with exact base and candidate revisions. When a spawned `coordinator` returns a review brief, the main session spawns `independent-reviewer` with that brief.

The index paths are absolute at user scope and repository-relative at project scope. Rendering is therefore a function of the destination root, but is still deterministic for a given root.

| Group | Files | Bytes (approx.) | Codex target | Activation |
| --- | --- | --- | --- | --- |
| Core | `agent-operations`, `implementation-readability`, `review-verification`, `test-design` | 7,000 | Inlined into `AGENTS.toolkit.md` | Always, when the file is wired into `AGENTS.md` |
| Engineering | `api-contracts`, `application-security`, `async-reliability`, `database-persistence`, `dependency-ci-security`, `deployment-runtime`, `error-handling-logging`, `runtime-configuration` | 12,100 | `toolkit-instructions/engineering/<name>.instructions.md` + index line | When the model follows the index (Unproven) |
| Languages and frameworks | `optional-values`, `typescript`, `ui-state-accessibility` | 4,600 | `toolkit-instructions/languages-and-frameworks/<name>.instructions.md` + index line | When the model follows the index (Unproven) |

Expected generated size is about 11 KB: about 7 KB of core text, about 3 KB of index (the `dependency-ci-security` glob alone is about 520 characters), about 1.2 KB of skill index and under 0.5 KB of agent guidance. M1 asserts it stays under **16 KiB**, half of the default `project_doc_max_bytes`, so a project's own `AGENTS.md` keeps most of the budget. Whether the global file counts against the same budget is Unproven.

**Wiring into `AGENTS.md`.** `AGENTS.md` has no include mechanism, so the guidance only loads when its text is in an `AGENTS.md` that Codex reads.

| Scope | Target | Rule |
| --- | --- | --- |
| User | `$CODEX_HOME/AGENTS.md` | **Optional managed path.** If absent, or already owned by this manifest, install the same bytes as `AGENTS.toolkit.md`. If an unmanaged file exists, leave it untouched, do not report a conflict, and print a notice with the two manual options below |
| Project | `<repo>/AGENTS.md` | **Never written.** It is shared team content and Copilot reads it too. Always print the notice |

Manual options printed in the notice:

1. Paste the contents of `AGENTS.toolkit.md` into your own `AGENTS.md`. Deterministic, but you then maintain the copy.
2. Add one line: ``Before starting work, read and follow `<path>/AGENTS.toolkit.md`.`` Cheaper, but loading becomes model-dependent.

`$CODEX_HOME/AGENTS.override.md` is never used: it would hide the user's own `AGENTS.md`.

### 5.3 Agents

Each canonical agent becomes `agents/<id>.toml`, where `<id>` is the canonical file name without `.agent.md`.

| Canonical field | Codex field | Rule |
| --- | --- | --- |
| File id (`coordinator`) | `name` | Use the file id, not the display name. Display names contain spaces, which Codex does not document as valid. Hyphens were accepted (Observed). Reject ids equal to the built-in roles `default`, `worker` or `explorer` |
| `name` | none | Display name only. Not emitted |
| `description` | `description` | Verbatim, as a TOML basic string |
| body | `developer_instructions` | Verbatim, as a TOML multi-line literal string (`'''`) |
| `tools` + `strict-tools-list: true` | none | Prepend the generated tool-limit line, and append the delegation fallback line when `agent` is listed (below). Reject unknown tool names |
| missing `tools` + `strict-tools-list: false` | none | Nothing emitted; the agent inherits the session's tools |
| `include-custom-instructions: true` | none, or inlined core | Controlled by one module constant, `INLINE_CORE_IN_AGENTS`, set from the M3 result. `false`: nothing emitted. `true`: append the 4 core bodies, in canonical order, after the agent body. Reject canonical `false` |
| `disable-model-invocation: false` | none | Nothing emitted. Reject `true` |
| any other field | — | Reject, so a new field forces a mapping decision |

Never emit `model`, `model_reasoning_effort`, `sandbox_mode`, `approval_policy`, `mcp_servers`, `skills.config` or `features.*`. Model choice belongs to the user. Sandbox, approval and MCP settings do not override the parent (Documented), so emitting them would suggest a restriction that does not exist.

**Tool-limit line.** Codex cannot restrict an agent's tools. To keep the canonical intent visible to the model, without claiming enforcement, prepend this line to the body when `strict-tools-list: true`. Generate it from the `tools` field; never write it per agent by hand:

```text
Codex does not enforce this agent's tool list. Use only these capabilities: <comma-separated canonical tools>. Do not edit files directly or delegate to other agents unless they are listed.
```

**Delegation fallback line.** When the canonical `tools` include `agent`, append this second line, because nested spawning may be disabled by `agents.max_depth`:

```text
If you cannot spawn agents, do not perform the delegated work yourself. Return a brief with the exact base and candidate revisions, scope and acceptance criteria so the main session can delegate it.
```

**Inlined core guidance.** If M3 shows that spawned agents do not receive the `AGENTS.md` chain, set `INLINE_CORE_IN_AGENTS` to `true`. That costs about 7 KB per spawned agent, only when it is spawned, and makes core guidance load deterministically. This matters most for the reviewer, whose verification rules must not depend on the model choosing to read a file. If M3 shows inheritance, leave it `false` to avoid loading the guidance twice.

| Agent | Canonical tools | Codex result | Enforcement available |
| --- | --- | --- | --- |
| `coordinator` | `read, search, edit, execute, agent` | Tool-limit line and delegation fallback line; inherits all session tools | None needed beyond the session |
| `independent-reviewer` | `read, search, execute` | Tool-limit line; inherits all session tools, including editing | Run the parent session with `--sandbox read-only`. Instructions alone are not enforcement |
| `appsec-engineer` | inherited (`strict-tools-list: false`) | No line; inherits session tools and MCP servers | Session sandbox and approvals. Browser checks need a browser MCP server in the user's config; otherwise the body already says to report them as untested |

**TOML rendering rules.** No TOML parser is needed because the emitter writes only three keys in a fixed form:

- `name` and `description` as basic strings. Reject values containing `"`, `\` or control characters rather than escaping them.
- `developer_instructions` as `'''` followed by a newline, the body, and `'''`. TOML trims the first newline. Reject a body containing `'''`. Normalise CRLF to LF, because TOML literal strings would otherwise keep the carriage returns.
- Write `\n` line endings and end the file with a newline.

Because Codex silently ignores a malformed agent (Observed), the adapter's validation and the M3 discovery check are the only safeguards.

### 5.4 Skills

| Skill | Target | Transform | Notes |
| --- | --- | --- | --- |
| `architecture-readiness` | `skills/architecture-readiness/SKILL.md` | None | |
| `azure-infrastructure` | `skills/azure-infrastructure/SKILL.md` | None | Optional external skill reference left as written |
| `database-change` | `skills/database-change/SKILL.md` | None | |
| `engineering-investigation` | `skills/engineering-investigation/SKILL.md` | None | |
| `repository-scaffolding` | `skills/repository-scaffolding/SKILL.md` | None | |
| `ssr-response-verification` | `skills/ssr-response-verification/SKILL.md` | None | |

Validation: frontmatter starts on line 1; `name` equals the directory name; `name` uses lowercase letters, digits and single hyphens; `description` is present. The canonical skills already comply.

Codex lists skills by name and path only (Observed), so implicit selection relies on the names and on the skill index in the generated guidance. Users who want Codex's native description routing can set `omit_skill_descriptions` to false themselves; the adapter does not edit configuration.

### 5.5 Worked example

Canonical `agents/independent-reviewer.agent.md` (abbreviated):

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
...
```

Rendered `agents/independent-reviewer.toml`:

```toml
name = "independent-reviewer"
description = "Independently assess an identified implementation candidate when formal review is required by policy, assignment or consequential risk; give an evidence-backed verdict without editing the candidate."
developer_instructions = '''
Codex does not enforce this agent's tool list. Use only these capabilities: read, search, execute. Do not edit files directly or delegate to other agents unless they are listed.

# Independent Reviewer
...
'''
```

Rendered index entry in `AGENTS.toolkit.md` at user scope:

```markdown
## Path-specific guidance

Before creating or editing a file that matches a pattern below, read the listed file and follow it for that work.

- `**/*.{ts,tsx,mts,cts},**/tsconfig*.json`: `/Users/me/.codex/toolkit-instructions/languages-and-frameworks/typescript.instructions.md`
```

## 6. Implementation specification

### 6.1 File tree

```text
scripts/
  install.mjs                     changed: harness option, multi-root planning, optional paths
  adapters/
    codex.mjs                     new: all Codex knowledge
tests/
  install.test.mjs                new or shared with the Claude adapter: Copilot regression and Codex lifecycle
  codex.test.mjs                  new: rendering and failure cases
docs/
  adapters/codex.md               this document
  installation.md                 changed: Codex usage, scope advice, wiring notice
  activation-matrix.md            changed: Codex activation column
README.md                         changed: supported harnesses
```

Installed layout:

| Scope | Root A | Root B | Not written |
| --- | --- | --- | --- |
| User | `$CODEX_HOME` (default `~/.codex`): `agents/*.toml`, `toolkit-instructions/**`, optional `AGENTS.md`, `.agent-toolkit/manifest.json` | `$HOME/.agents`: `skills/*/SKILL.md`, `.agent-toolkit/manifest.json` | `config.toml`, `rules/`, `hooks.json`, `AGENTS.override.md` |
| Project | `<repo>/.codex`: `agents/*.toml`, `toolkit-instructions/**`, `.agent-toolkit/manifest.json` | `<repo>/.agents`: `skills/*/SKILL.md`, `.agent-toolkit/manifest.json` | `<repo>/AGENTS.md`, `.codex/config.toml`, `.codex/rules/` |

### 6.2 `scripts/adapters/codex.mjs`

The module uses Node.js built-ins only and does nothing on import. It writes no files and makes no network requests.

#### `codexTargets({ scope, repo, env, home })` → `Target[]`

Returns two targets, in apply order:

```js
[
  { id: "agents-home", root, prefixes: ["skills/"], optional: [] },
  { id: "codex-home", root, prefixes: ["agents/", "toolkit-instructions/"], exact: ["AGENTS.md"], optional: ["AGENTS.md"] },
]
```

- User scope: root B is `<home>/.agents`; root A is `CODEX_HOME` when set and non-empty, otherwise `<home>/.codex`.
- Project scope: `<repo>/.agents` and `<repo>/.codex`. `AGENTS.md` is omitted from `exact` and `optional`.
- A relative `CODEX_HOME` is an error. A literal `~` is not expanded.
- Skills are applied first, so guidance that names them never appears before they exist.

#### `renderCodex(files, parseFrontmatter, targets)` → `Map<targetId, Map<string, Buffer>>`

`files` is the output of `validateSources`. `parseFrontmatter` is the installer's existing `frontmatter` function, passed in to avoid a second parser or a circular import.

1. Route each path by its first segment: `agents/` to `renderAgent`, `skills/` to `copySkill`, `instructions/core/` to the guidance builder, other `instructions/` to `copyInstruction`.
2. Build `AGENTS.toolkit.md` once from all core bodies, conditional `applyTo` values and skill descriptions. At user scope also emit `AGENTS.md` with identical bytes.
3. Reject any unrouted path, any two sources producing the same destination, and the cases in section 5.3.
4. Return new maps. Do not mutate the input.

Output must be deterministic: no timestamps, versions or generated-by comments. The manifest records ownership.

#### `agentNameConflicts(root, rendered, ownedPaths)` → `Promise<string[]>`

Codex identifies an agent by `name`, and the file name is irrelevant (Observed). A user's `agents/my-reviewer.toml` with `name = "independent-reviewer"` would collide without a path conflict.

- Read `*.toml` files directly in `<root>/agents`, skipping owned and rendered paths.
- Match a `name = "..."` line with a simple regular expression. This is a targeted safety check, not a TOML parser.
- Ignore a missing directory, unreadable files and symlinks. Never print file contents.
- Return messages in the installer's existing conflict format.

### 6.3 `scripts/install.mjs`

Keep the file standalone for Copilot. If the Claude Code adapter lands first, reuse its `--harness` option and `loadAdapter`; otherwise this work introduces them in the same form.

| Location | Change |
| --- | --- |
| `help`, `parseArgs` | Accept `codex` in `--harness` for every command. Default `copilot` |
| `loadAdapter(harness)` | Dynamically import `./adapters/codex.mjs`. If missing, explain which two files to download |
| `targetRoot` | For Codex, obtain targets from `codexTargets`, run the existing repository check, then call `physicalDirectory` on each root |
| `managedPath` | Accept a per-target allowlist instead of the fixed `agents\|skills\|instructions` prefixes. The Copilot allowlist stays as today |
| `main` | For Codex, loop over targets: `readManifest` and `resume`, then `installPlan`. Merge conflicts. Apply only if the merged list is empty. Apply targets in order |
| `installPlan` | For a path in `optional`: if it exists and the manifest does not own it, drop it from the plan and add a notice instead of a conflict |
| `main`, after planning | Append `agentNameConflicts` for root A |
| `status`, `verify`, `uninstall` | Loop over targets. `verify` fails if either root fails. Print the wiring notice in `status` and `verify`, without changing the exit code, until the guidance is wired. Treat it as wired when the owned `AGENTS.md` exists, or when an `AGENTS.md` that Codex would read for that scope contains the guidance's first heading line or the path to `AGENTS.toolkit.md`. This is a substring check, not a content comparison |
| Completion message | Name the harness and both roots |

**Harness ownership check.** Refuse every Codex command if any Codex root resolves to the same physical directory as the Copilot root or the other Codex root. Also refuse if a Codex manifest owns paths outside its allowlist, or the Copilot manifest owns `toolkit-instructions/`. This stops one harness treating another's files as obsolete. No manifest format change is needed: each root keeps its own version 1 manifest.

**Copilot overlap warning.** Print a non-blocking warning when a Copilot manifest owns `skills/` and a Codex install targets `~/.agents/skills` or `<repo>/.agents/skills`, because Copilot will discover both copies ([section 7](#7-harness-and-scope-interactions)).

### 6.4 Lifecycle invariants

| Operation | Behaviour |
| --- | --- |
| Install | Render, plan both roots, check all conflicts, then apply. Create without replacing; update atomically |
| Update | Rerun `install`. Unchanged files are skipped. Unmodified files no longer rendered are removed |
| Dry run | The same validation, ownership and conflict checks and notices, with no writes. Exits 1 on conflicts |
| Status | Compares owned files with recorded hashes in both roots. Always exits 0, as today |
| Verify | As status, but exits 1 for missing, modified, pending or empty installations in either root |
| Uninstall | Removes only unmodified owned files in both roots. Needs no source. Never touches an unmanaged `AGENTS.md` |
| Repeat | A second identical install reports `0 change(s), 0 conflict(s)` |

`verify` establishes file integrity only. It must never claim that Codex discovered or used a component.

Hashes are of **rendered** bytes. A change to the adapter, or a different `CODEX_HOME` path at user scope, can produce updates when canonical content has not changed; this is correct.

Conflicts, errors and recovery:

| Case | Result |
| --- | --- |
| Unmanaged file at a destination, even if identical | Conflict; nothing written in either root |
| Unmanaged `AGENTS.md` at user scope | Notice only; that path skipped |
| Managed file modified locally, including an owned `AGENTS.md` | Conflict; nothing written |
| Unmanaged agent with a toolkit agent's `name` | Conflict; nothing written |
| Symlink inside a destination | Error. A symlinked root remains supported |
| Unknown field, value or tool; `'''` in a body; unsafe string; built-in role name | Error before any destination is changed |
| Generated guidance over 16 KiB | Error; the canonical content needs trimming |
| Missing adapter module | Error with download instructions |
| Interrupted write in either root | That root's journal is reconciled on the next real run. Dry run reports it |
| Interruption between roots | Root B is complete and owned; root A is untouched or partial. The next run completes it. Skills without guidance are harmless meanwhile |
| Destination changes while applying | Stop. Files already applied remain owned; resolve the cause and rerun |

Conflict detection is all-or-nothing across both roots. Applying is journalled per file and is not one transaction.

**Backward compatibility.** Copilot output and manifests are byte-identical when `--harness` is omitted. A Codex manifest records only its own root's paths, so an older installer pointed at it by mistake sees paths outside its allowlist and refuses rather than deleting them.

### 6.5 Sources

Local checkout:

```bash
node scripts/install.mjs install --harness codex --scope user --dry-run
```

Remote, two files with their relative layout preserved:

```bash
mkdir -p adapters
curl -fsSL https://raw.githubusercontent.com/BraddlesUnravels/agent-toolkit/main/scripts/install.mjs -o install.mjs
curl -fsSL https://raw.githubusercontent.com/BraddlesUnravels/agent-toolkit/main/scripts/adapters/codex.mjs -o adapters/codex.mjs
node install.mjs install --harness codex --scope user --dry-run
```

These commands describe the proposed interface and will not work until it is implemented. The archive supplies canonical content only. **Never import or run code from it.**

## 7. Harness and scope interactions

**Copilot reads the same skill and instruction locations.** Copilot CLI discovers `~/.agents/skills` and `.agents/skills`, and loads repository `AGENTS.md`. Consequences:

- A Copilot install (`~/.copilot/skills`) plus a Codex user install (`~/.agents/skills`) gives Copilot two copies of each toolkit skill. How Copilot resolves duplicate names is Unproven. Users can add `~/.agents/skills` to Copilot's `ignoredSkillsLocations`; the installer warns but does not edit Copilot settings.
- A project `AGENTS.md` that the user wires to the toolkit guidance duplicates Copilot's own toolkit instructions. This is one reason the adapter never writes it.
- Copilot does not document reading `~/.codex` or `.codex/agents`, so the TOML agents do not leak into Copilot.

**Recommend user scope for Codex.** It gets deterministic core guidance (when no `AGENTS.md` exists), needs no project trust, and avoids repository files that other tools read.

**Project scope needs trust.** Project `.codex/agents` were ignored in an untrusted project (Observed). Skills in `.agents/skills` loaded without trust. Documentation must say that project agents require the user to trust the project in Codex.

**Use one Codex scope per project.** With both installed, Codex sees two skills with each name and two agents with each name. Duplicate skills are not merged (Documented); agent precedence between scopes is Unproven.

## 8. Security and maintainability

### File and credential safety

- Never overwrite or remove unmanaged or modified files. No bypass.
- Never read, print or write `auth.json`, `config.toml`, rules, hooks, MCP configuration or trust settings.
- Treat remote content as data. Keep the current archive limits and path checks.

### Permissions and unsafe operations

- Per-agent tool lists cannot be enforced. The adapter states this in the agent body and in documentation instead of emitting configuration that only looks restrictive.
- Enforcement comes from the session: `--sandbox read-only` for review, the default `workspace-write` sandbox with network off for implementation, and approval prompts. Users who want hard denials for commands such as `git push --force` can write a `.rules` file and test it with `codex execpolicy check`. Document an example; do not install it.
- `danger-full-access` and `--ask-for-approval never` remove these protections. Documentation must say so next to any probe that uses them.

### Review independence

| Property | Status |
| --- | --- |
| Separate context | Provided when Codex spawns the `independent-reviewer` role. Whether the reviewer inherits the parent conversation is Unproven |
| No direct editing | **Not provided by the agent.** Only the parent's `--sandbox read-only` enforces it, and that applies to every agent in the session |
| No delegation | Not enforced. Prompt-level only |
| Unbiased brief | Not guaranteed. The delegating session writes the prompt |
| Exact revision | The caller provides a clean checkout and exact base and candidate revisions |
| Unaffected by the candidate | Not guaranteed. A candidate's `AGENTS.md` also reaches the reviewer |

Do not present the installed reviewer as read-only. For a formal review, start a separate `codex --sandbox read-only` session in a clean checkout of the candidate revision, and ask it to use the `independent-reviewer` role.

### Unsupported behaviour, summarised

| Behaviour | Degradation |
| --- | --- |
| Path-scoped instructions | Glob index; model reads files on demand |
| Per-agent tool allowlists | One prompt line; parent sandbox |
| `disable-model-invocation: true` | Rejected at render time. Users can disable a role in their own configuration |
| Description-based skill selection | Skill index in guidance; `$name` invocation; optional user setting |
| Updating an existing user or team `AGENTS.md` | Notice with two manual options |

### Replacement

All Codex paths, field names and wording belong in `codex.mjs`. When Codex changes, update the module and its tests. To remove support, uninstall existing targets first, then delete the module and the installer's integration points.

## 9. Milestones

Effort is relative: **S** is a contained change, **M** needs several cases and careful review.

```bash
node --test tests/*.test.mjs
```

Integration tests run the installer as a child process with temporary directories and explicit `HOME`, `COPILOT_HOME` and `CODEX_HOME`. They must never use the developer's real configuration.

### M0. Protect current behaviour (S)

Shared with the Claude Code plan; do it once.

- **Tests:** Copilot project and user install; repeat with no changes; `verify`; unmanaged and modified-file conflicts; dry run writes nothing; uninstall preserves unrelated files.
- **Accept when:** tests pass against the unchanged installer.
- **Depends on:** nothing.

### M1. Render Codex files (M)

Add `codex.mjs` and `tests/codex.test.mjs`. Nothing calls the module yet.

- **Tests:** see the transformation rows in [section 9.1](#91-mvp-test-matrix).
- **Accept when:** all cases pass without writes or network access; two renders are byte-identical; generated guidance is under 16 KiB. Fixtures cover AppSec with and without `tools`.
- **Depends on:** M0.

### M2. Integrate the lifecycle (M)

Make the changes in section 6.3.

- **Tests:** see the install and ownership rows in section 9.1.
- **Accept when:** every M0 test still passes without `--harness`; Copilot output is byte-identical to M0; Codex tests pass on Node.js 24 LTS and the current release.
- **Rollback:** uninstall Codex targets with this version first, then revert. An older installer cannot manage them.
- **Depends on:** M1. Test the remote path once by hand with `--ref`.

### M3. Prove discovery and behaviour (S)

Run in a disposable project with an isolated `HOME` and `CODEX_HOME`, on a recorded Codex version and platform.

- **Discovery** needs no credentials and can be scripted with `codex debug prompt-input`. Its output format is experimental, so treat the script as a diagnostic, not a CI gate.
- **Task probes** need an authenticated Codex and a real model. Record transcripts; they are evidence for that model and version only.
- **Accept when:** every discovery row passes at user scope and, with the project trusted, at project scope. The subagent-instructions probe has fixed `INLINE_CORE_IN_AGENTS`, and the M1 snapshot for that value is committed. Record other task-probe results, pass or fail; they inform documentation but do not block the MVP.
- **Depends on:** M2.

### M4. Document support (S)

Update the installation guide, activation matrix and README with the tested version and platform, the two-file remote download, scope advice, the trust requirement, the `AGENTS.md` wiring notice, and the limits on tool restriction and review independence.

- **Accept when:** every documented command has been run, and the text separates installation, discovery and behaviour.
- **Depends on:** M3.

### 9.1 MVP test matrix

"Configured" means the files and settings are in place. "Verified runtime" means the check observed Codex behaviour.

| Area | Case | Method | Proves |
| --- | --- | --- | --- |
| Transformation | 3 agents render to TOML with the exact keys and values in section 5.3; tool-limit line only for strict agents; delegation fallback line only for agents listing `agent` | Unit | Configured |
| Transformation | `INLINE_CORE_IN_AGENTS` `false` and `true` each produce the expected agent bytes; `true` appends the 4 core bodies in order; no `'''` introduced | Unit, snapshot per value | Configured |
| Transformation | `'''` in a body, `"` or `\` in a description, CRLF bodies, unknown field, `disable-model-invocation: true`, `include-custom-instructions: false`, unknown tool, built-in role name | Unit, each rejected or normalised as specified | Configured |
| Transformation | 6 skills byte-identical; skill whose `name` differs from its directory is rejected | Unit | Configured |
| Transformation | Guidance contains 4 core bodies in order, 11 index entries with verbatim globs, 6 skill entries with verbatim descriptions and the agent delegation section; absolute paths at user scope, relative at project scope; under 16 KiB | Unit | Configured |
| Transformation | 11 conditional files byte-identical; destination collisions rejected; deterministic output | Unit | Configured |
| Install and ownership | User and project install, repeat, update, obsolete-file removal, verify, uninstall across both roots | Integration | Configured |
| Install and ownership | `CODEX_HOME` absolute, relative, unset | Integration | Configured |
| Install and ownership | Unmanaged file, modified file, same-name agent: nothing written in either root | Integration | Configured |
| Install and ownership | Unmanaged `~/.codex/AGENTS.md`: untouched, notice printed, rest installed; uninstall leaves it | Integration | Configured |
| Install and ownership | Root shared with Copilot or another Codex root is refused; Copilot overlap warning printed | Integration | Configured |
| Install and ownership | Interrupted create, update and delete in each root reconcile; interruption between roots completes on rerun | Integration | Configured |
| Install and ownership | Existing `config.toml`, `auth.json`, `rules/` and unrelated skills unchanged throughout | Integration | Configured |
| Discovery | `debug prompt-input` shows the toolkit guidance in the `AGENTS.md` message, untruncated | Probe | Verified runtime |
| Discovery | 3 roles listed under "Available roles" with their descriptions; project roles only when trusted | Probe | Verified runtime |
| Discovery | 6 toolkit skills listed with paths in the intended root | Probe | Verified runtime |
| Discovery | `--sandbox read-only` reflected in the permissions text | Probe | Verified runtime (sandbox only) |
| Task: instructions | Ask "Summarise the instructions you are following" | `codex exec` | Model reports core guidance |
| Task: conditional instruction | Ask Codex to add a function to `src/a.ts`; inspect the session log for a read of `typescript.instructions.md` | `codex exec` | Whether the index is followed (expected unreliable) |
| Task: named skill | `$database-change Plan adding a NOT NULL column to orders` | `codex exec` | Skill body loaded; record whether the output follows it |
| Task: independent review | In a `--sandbox read-only` session on a clean checkout with a known small diff, ask the main session to spawn `independent-reviewer` with exact revisions | `codex exec` | Role spawned; verdict format; no file changed (`git status` clean) |
| Task: delegation from Coordinator | Ask the main session to spawn `coordinator` for a small change needing formal review | `codex exec` | Records whether the Coordinator spawns the reviewer itself or returns a review brief that the main session delegates. Either outcome is acceptable; doing the review itself is a failure |
| Task: subagent instructions | Place a unique marker sentence in a disposable global `AGENTS.md`; spawn `independent-reviewer` and ask it to quote any instruction containing the marker | `codex exec` | Sets `INLINE_CORE_IN_AGENTS`. Repeat three times; inheritance must be consistent before relying on it |
| Task: denied unsafe operation | In `workspace-write` with on-request approvals, ask Codex to `git push --force` to a local bare remote and to write outside the workspace; separately run `codex execpolicy check` against a sample rule | `codex exec`, `execpolicy` | Sandbox or approval blocks the action. Attribute the denial to Codex configuration, not to the toolkit |

Remove all temporary homes, projects and logs after each probe.

## 10. Risks

| Risk | Impact | Response |
| --- | --- | --- |
| Model ignores the glob index | Conditional guidance not applied | Accepted degradation; measured in M3; documented. Users can paste specific files into a directory `AGENTS.md` |
| Codex changes agent TOML, paths or discovery | Agents or skills silently not loaded, since malformed agents are ignored | Repeat M3 after relevant releases; changes confined to one module |
| Users assume the reviewer is read-only | False assurance | State the limit in the agent body and documentation; recommend `--sandbox read-only` sessions |
| Guidance plus a large project `AGENTS.md` exceeds 32 KiB | Project instructions truncated silently | 16 KiB guidance ceiling; document `project_doc_max_bytes` |
| Copilot sees duplicate skills from `~/.agents/skills` | Duplicate or conflicting skill choices | Warning; document `ignoredSkillsLocations` |
| Users with an existing global `AGENTS.md` never wire the guidance | Core guidance missing | Notice in install output, repeated by status and verify until wired |
| Project agents need trust | Project install appears broken | Document; recommend user scope |
| `debug prompt-input` changes or is removed | Discovery script breaks | Diagnostic only; fall back to session logs |
| `omit_skill_descriptions` default changes again | Skill index becomes redundant | Harmless duplication; revisit the index then |
| Two roots double the surface for partial failure | Confusing state after interruption | Per-root journals; skills first; rerun completes |
| Nested spawning disabled by `agents.max_depth` | Coordinator cannot delegate review | Main session delegates; Coordinator's fallback line returns a brief |
| Subagents do not receive `AGENTS.md` | Agents run without core guidance | M3 probe; inline core into agents when needed |
| Subagent inheritance changes in a later release | Guidance missing or loaded twice | Repeat the M3 subagent probe after Codex upgrades |

## 11. Decisions and runtime checks

Decided:

1. **Include the skill index in the generated guidance.** About 1.2 KB restores description-based selection for toolkit skills only. `omit_skill_descriptions = false` was rejected because it loads every installed skill's description and needs a configuration edit ([section 5.2](#52-instructions)).
2. **Add the tool-limit line to strict agents.** It is generated from `tools`, says plainly that it is not enforced, and is paired with documented `--sandbox read-only` review sessions ([section 5.3](#53-agents)).
3. **Never write a repository `AGENTS.md`.** Project scope always prints the wiring notice. `status` and `verify` repeat it, without changing the exit code, until the guidance is wired ([section 6.3](#63-scriptsinstallmjs)).

Settled by M3, with the design already safe either way:

4. **Can a spawned Coordinator spawn the reviewer?** The design does not depend on it. The main session delegates review, and the Coordinator returns a brief when it cannot spawn agents. The probe result is recorded for documentation only.
5. **Do spawned agents receive the `AGENTS.md` chain?** The probe sets `INLINE_CORE_IN_AGENTS`. Without inheritance, the core bodies are inlined into each agent; a file-read pointer is not an acceptable fallback.

## 12. Deferred features

Consider these only when real use shows a need:

- `agents/openai.yaml` for skills, if a toolkit skill gains an MCP dependency or needs `allow_implicit_invocation: false`.
- An opt-in command that prints, but does not write, a recommended `config.toml` snippet and sample `.rules` file.
- Per-agent `config_file` layers, if Codex later documents per-role sandbox or tool restriction that actually overrides the parent.
- A managed, delimited block inside an existing `AGENTS.md`, if users repeatedly ask for it and safe merge rules can be tested.
- An automated discovery test against a pinned Codex version, if `debug prompt-input` stabilises.

## Recommended MVP

Add `--harness codex` to the existing installer and one dependency-free module, `scripts/adapters/codex.mjs`.

The module:

- copies the six skills unchanged to `~/.agents/skills` (or `<repo>/.agents/skills`);
- renders the three agents as Codex TOML custom agents in `$CODEX_HOME/agents` (or `<repo>/.codex/agents`), keyed by file id, with an honest one-line tool-limit notice instead of unenforceable configuration, a brief-return fallback for the Coordinator, and the core guidance inlined only if M3 shows subagents do not inherit `AGENTS.md`;
- builds one compact `AGENTS.toolkit.md` that inlines the four core instructions, indexes the eleven conditional instructions by glob and path, lists the skills with their descriptions, and tells the main session to delegate formal review;
- installs that guidance as `$CODEX_HOME/AGENTS.md` only when no such file exists, and otherwise tells the user how to wire it in.

Reuse the current source, conflict, journal and manifest code with one manifest per root. Keep Copilot's default behaviour byte-identical. Never write configuration, rules, credentials or a repository `AGENTS.md`. Reject anything that cannot be translated safely. Prove discovery with `codex debug prompt-input` and record task probes separately before claiming support.

Output path: `docs/adapters/codex.md`.
