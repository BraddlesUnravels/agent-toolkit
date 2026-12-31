# GitHub Copilot CLI adapter

**Status:** implemented and preserved by Stage 02.

Copilot is the first adapter over `ToolkitIR v1`. The compiler owns canonical
metadata and the adapter owns Copilot metadata, filenames and paths. See
[adapter architecture](architecture.md) and the
[canonical format](../canonical-format.md).

## Native mapping

| IR component | Native output |
| --- | --- |
| Agent | `agents/<id>.agent.md` |
| Standard | `instructions/<category>/<id>.instructions.md`, or `instructions/<id>.instructions.md` without category |
| Skill | unchanged `skills/<name>/` tree |

Agent translation:

| Canonical metadata | Copilot metadata |
| --- | --- |
| `invocation.automatic` | inverse of `disable-model-invocation` |
| `invocation.explicit: false` | `user-invocable: false`; `true` retains Copilot's default |
| `tools.mode: inherit` | no `tools`; `strict-tools-list: false` |
| `tools.mode: allowlist` | native tool list; `strict-tools-list: true` |
| `instructions.inherit` | `include-custom-instructions` |

Neutral `delegate` maps to Copilot's `agent` tool alias. Other implemented
capabilities use the same native aliases: `read`, `search`, `edit`, `execute`
and `web`.

`tools.mode: inherit` means all tools available in the agent's Copilot execution
context. It is not a security policy. The Application Security Engineer body
still constrains the assessment authority and requires authorised, low-risk
execution.

Standard `activation.patterns` become the ordered comma-separated `applyTo`
value. Brace expansions remain intact as one canonical pattern. The four broad
legacy standards emit `applyTo: "**"` and remain broad path-scoped components;
they do not become an adapter-specific global mode.

Canonical `activation.kind: global` renders the authored standard body without
an `applyTo` field, preserving its intentional unconditional meaning. Copilot
path activation remains a distinct emitted form. A no-frontmatter modular
instruction is discovered and loaded without a path match by Copilot CLI
1.0.129; path-scoped rules remain controlled by `applyTo`.

## Compatibility

Stage 01 renders the same 24 Copilot files as baseline
`6bfdbadcd5d7b4e0e59ff843f9ba529d1ca2c1e3` byte for byte. There is no ownership
hash migration. See [the migration map](../canonical-migration.md) for every
source/output pair and SHA-256.

The adapter intentionally preserves:

- User and project destinations.
- Existing ownership manifest version and SHA-256 values.
- Per-file pending journal and recovery.
- All-or-nothing conflict planning.
- Dry-run, install, status, verify and uninstall modes.
- Local and public archive sources.
- One-file `curl` distribution.

Stage 02 wraps the same native bytes in the common
[`render()` contract](architecture.md). Copilot reports translated/native render
semantics and explicitly marks runtime discovery, activation and tool
enforcement as unverified. The compatibility report does not weaken the
Copilot manifest or output goldens.

Agent tool metadata needs one important distinction. `tools` filters the
available tool groups, and `strict-tools-list: true` prevents Copilot from
adding its usual delegated-subagent tools. It does not make a custom agent a
security sandbox, and the CLI does not apply the same strictness when the
profile is selected as the main session. `include-custom-instructions: true`
matters for delegated subagents; a directly selected session follows normal
custom-instruction loading unless the CLI option disables it globally.

## Stage 03 executable evidence

The adapter was checked against GitHub Copilot CLI 1.0.129 on 2026-12-30 with
Node.js 24.14.1. The probes used isolated `COPILOT_HOME` and repository roots;
they did not install into the developer's personal Copilot directory.

| Component | Rendered bytes | Native discovery | Actual activation | Enforcement |
| --- | --- | --- | --- | --- |
| Agents | All 3 profiles render valid native metadata and deterministic bytes. `delegate` becomes `agent`. | CLI session events discovered all 3 project agents and all 3 personal agents with the expected IDs, tools and invocation flags. | All 3 could be selected explicitly. A request delegated to `independent-reviewer` produced a real `task` subagent trace. Automatic routing remains model-dependent. | The delegated reviewer received exactly `read`, `search` and `execute`. This is tool selection, not an enforceable read-only security boundary; `execute` can modify files and permissions still apply. |
| Standards | All 15 instruction files render with stable paths. Legacy broad standards retain `applyTo: "**"`; a synthetic global standard emitted only its authored body. | `copilot instruction list --json` found all 15 files in both project and personal scope, including nested category directories. Brace patterns remained ordered and intact. | In a fresh session, a synthetic no-frontmatter rule loaded without a file match; `src/**/*.{ts,tsx}` loaded for a TypeScript file; a Ruby rule did not load for the same file; the TS rule did not load for Markdown. | No behavioural enforcement is claimed. Applicability is file matching, and task relevance within the loaded text remains contextual. |
| Skills | All 6 skill trees render with principal bytes unchanged; synthetic nested resources are copied byte-for-byte. | `copilot skill list --json` found all 6 at project scope and all 6 at personal scope with the physical source paths. | `/architecture-readiness` was manually invoked and followed its verdict procedure. A synthetic skill with a nested token resource was discovered and returned that resource token when invoked. An unrelated arithmetic control returned ordinary output, but output alone cannot prove that a skill was not silently loaded. | Skill discovery exposes resources when selected. `allowed-tools` is not a CLI permission sandbox, and automatic selection remains model-dependent. |

The evidence map in `RenderResult` is executable: every live component has
complete render coverage, at least one activation requirement and exactly one
compatibility diagnostic per declared feature/phase. The installer cannot
assume a particular Copilot CLI version or perform authenticated runtime checks
during installation, so its static discovery, activation and enforcement
diagnostics intentionally remain `unverified` even when a representative
version-specific smoke test has been recorded.

## Verification boundary

The installer verifies files, not model behaviour. `verify` means that recorded
managed files match their owned hashes. It does not prove Copilot discovered a
component, applied a standard, selected a skill or invoked an agent.

Discovery and model-selection checks remain versioned runtime observations.
Stage 03 does not claim automatic routing or universal tool enforcement beyond
the generated Copilot metadata and the recorded CLI 1.0.129 evidence.

`--harness` defaults to `copilot`. Naming `copilot` explicitly is equivalent.
Later stages added fixed trusted renderers for `claude-code` and `codex`;
their activation semantics are documented separately.

## Tests

Run:

```bash
npm run check
```

The tests compile the live repository, reject malformed components and unsafe
resources, compare all 24 output hashes, exercise user/project lifecycle,
conflicts, symlinks, recovery and uninstall, and preload a synthetic remote
archive while proving the copied standalone installer never executes archive
code.
