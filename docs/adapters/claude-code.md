# Claude Code adapter

The Claude Code adapter is implemented over `ToolkitIR v1`. It uses the common
source validation, compatibility reporting, ownership, preflight and recovery
lifecycle.

## Native mapping

| Canonical component | Claude Code output |
| --- | --- |
| Agent | `.claude/agents/<id>.md` or the user config root's `agents/<id>.md` |
| Standard | `.claude/rules/agent-toolkit/<id>.md` or the equivalent user rules directory |
| Skill | `.claude/skills/<name>/SKILL.md` and unchanged resources |

The project root is `<repo>/.claude`. The user root is
`CLAUDE_CONFIG_DIR` when it is set as an absolute path; otherwise it is
`~/.claude`.

Canonical agent IDs become Claude `name` values. Listed neutral capabilities
map to documented Claude tools; inherited tools omit `tools`. Path-activation
patterns become `paths` frontmatter. Canonical broad `**` standards retain
configured applicability, while canonical global standards omit `paths`.
Skill resources remain unchanged and retain their relative layout.

The installer never edits `CLAUDE.md`, `AGENTS.md`, settings, credentials,
permissions, hooks or MCP configuration.

## Compatibility phases

| Phase | Status | Meaning |
| --- | --- | --- |
| Rendered | Verified in filesystem smoke coverage | Native paths and bytes are generated and installed. |
| Discovered | **Unverified** | A Claude Code process must find installed agents, rules and skills. |
| Activated | **Unverified** | A relevant component must be loaded or selected in a task. |
| Enforced | **Unverified** | Permissions and model behaviour must be observed separately from rendered metadata. |

Filesystem installation, compatibility diagnostics and ownership verification
do not establish Claude Code discovery or model behaviour.

## Agent and rule semantics

- Agent `tools` metadata limits the tools made visible to a subagent. It is not
  a security sandbox; Claude permissions and the parent session still apply.
- Omitted `tools` inherits the available tool pool. Canonical constraints that
  cannot be represented safely fail as required unsupported semantics.
- Path-scoped rules load when Claude works on a matching file. Rules without
  `paths` load at session start.
- A `CLAUDE.md` file is separate memory, not a generated toolkit output.
- Toolkit agents, rules and skills installed at project and user scope can
  duplicate or mix across a session. Prefer one scope unless distribution
  needs justify both.

## Runtime inspection

Claude Code runtime discovery and activation remain **unverified by this
project**. The current official documentation lists these inspection routes:

```text
/context all
/skills
/memory
/agents
```

`/context all` shows loaded memory and rule sources. `/skills` lists skills,
which can be invoked directly as `/skill-name`. `/memory` opens the memory-file
view. `/agents` currently prints a reminder to ask Claude to create or manage
subagents, or to edit the user/project agent files directly.

For project rules, Claude Code documentation describes recursive discovery
under `.claude/rules/` and matching through `paths`. A rule without `paths`
loads at session start; a path-scoped rule loads when Claude reads, writes or
edits a matching file.

See the current official [memory and rules](https://code.claude.com/docs/en/memory),
[skills](https://code.claude.com/docs/en/skills),
[subagents](https://code.claude.com/docs/en/sub-agents) and
[commands](https://code.claude.com/docs/en/commands) documentation, accessed
31 December 2026.

## Installation

Use an isolated configuration root when evaluating the adapter:

```bash
node install.mjs install --scope user --harness claude-code --dry-run
node install.mjs install --scope user --harness claude-code
```

For project scope, add `--scope project` and an absolute `--repo` path.
Lifecycle commands use the same harness and scope:

```bash
node install.mjs status --scope user --harness claude-code
node install.mjs verify --scope user --harness claude-code
node install.mjs uninstall --scope user --harness claude-code --dry-run
```

Run all probes with disposable `HOME` and `CLAUDE_CONFIG_DIR` values. Do not
use a personal configuration directory to verify installer behaviour.

## Verification boundary

`verify` means recorded managed files match their owned hashes. It does not
mean Claude discovered an agent, applied a rule, selected a skill or enforced
an agent's tool list.

Runtime checks must record the Claude Code version and platform. Until such an
isolated authenticated observation exists, retain `unverified` for the
discovery, activation and enforcement phases rather than inferring them from
the installer or platform documentation.

## Design notes

The adapter intentionally translates paths and frontmatter inside the shared
lifecycle instead of maintaining a separate installer. Canonical skills were
kept byte-for-byte because their relative principal/resource layout is already
native. Historical one-off design proposals were superseded; the
[canonical format](../canonical-format.md) and the implementation are now
authoritative.
