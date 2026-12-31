# Agent Toolkit — Coding Agents, Skills & Standards

Portable engineering guidance for **GitHub Copilot CLI**, **Claude Code** and
**OpenAI Codex**: custom coding agents, on-demand agent skills and modular
coding standards. Install at user or repository scope with a standalone
Node.js script—**no Git clone or npm dependencies required**.

The toolkit aims to improve code quality and agent behaviour without loading
every rule into every task. The canonical components compile into native files
for each supported harness.

## Quick start (no clone)

Requires Node.js 24 LTS or newer and the selected coding CLI for use after
installation. Review the installer before running it. Contributors: see
[docs/development.md](docs/development.md); `scripts/install.mjs` is generated
from `src/`.

Download the installer from the current `main` branch:

```bash
curl -fsSL https://raw.githubusercontent.com/BraddlesUnravels/agent-toolkit/main/scripts/install.mjs -o install.mjs
```

For a reproducible installation, download the installer pinned to v1.0.0 and
select the same ref:

```bash
curl -fsSL https://raw.githubusercontent.com/BraddlesUnravels/agent-toolkit/v1.0.0/scripts/install.mjs -o install.mjs
node install.mjs install --scope user --ref v1.0.0
```

> [!NOTE]
> The pinned URL and ref become available once the v1.0.0 tag is published.

After downloading a pinned installer, compare its SHA-256 checksum with the
value published in the v1.0.0 release notes:

```bash
shasum -a 256 install.mjs
```

Preview a **personal Copilot installation**, then install:

```bash
node install.mjs install --scope user --dry-run
node install.mjs install --scope user
```

For a **specific repository**, supply its absolute path instead:

```bash
node install.mjs install --scope project --repo /absolute/path/to/project --dry-run
node install.mjs install --scope project --repo /absolute/path/to/project
```

The standalone installer downloads a GitHub archive for the requested
repository and ref. It does not execute scripts from that archive. Private
repositories are unsupported.

`--harness` defaults to `copilot`. Select `claude-code` for native Claude
agents, rules and skills. Select `codex` for Codex custom-agent TOML, Agent
Skills and inactive standard references:

```bash
node install.mjs install --scope user --harness claude-code
node install.mjs install --scope user --harness codex --accept-degraded
```

Codex has no native file-glob standard equivalent, so `--accept-degraded` is
required. The installer never edits `AGENTS.md`; users opt in to selected
standard references from that file themselves.

Already cloned the toolkit? Run
`node scripts/install.mjs install --scope user` from a genuine checkout. The
installer uses local sources only when required toolkit markers are present.

## Installer version and help

Check the downloaded script itself:

```bash
node install.mjs --version
node install.mjs --help
```

Against the artifact at this documentation base, these began:

```text
0.5.0
agent-toolkit installer 0.5.0
```

The reported value comes from the installer you downloaded; check it rather
than inferring the version from the source ref.

## What's included

| Component | Purpose | Location |
| --- | --- | --- |
| **3 custom agents** | Coordinator, independent reviewer and application-security specialist | [`agents/`](agents/) |
| **6 agent skills** | Architecture readiness, engineering investigation, database change, SSR response verification, repository scaffolding and Azure infrastructure | [`skills/`](skills/) |
| **15 modular standards** | Engineering conventions covering code quality, TypeScript, APIs, database changes, security, testing, reliability and agent operation | [`standards/`](standards/) |
| **Installer** | User/project installation, dry-run, updates, integrity checks and uninstall | [`scripts/install.mjs`](scripts/install.mjs) |

### Design principles

- **Relevant context, not blanket instructions:** Use file-scoped instructions and on-demand skills where appropriate.
- **Agents only when justified:** Add a distinct agent for a real responsibility, authority, toolset or context boundary.
- **Preserve review independence:** Keep security, review and verification boundaries meaningful.
- **One canonical source:** Maintain agents and standards in directory-per-component form; compile them into harness-native files for installation.

See [authoring principles](AUTHORING_PRINCIPLES.md), the
[canonical format](docs/canonical-format.md) and the
[adapter architecture](docs/adapters/architecture.md). This material is
maintenance guidance, not an always-on runtime instruction.

The Application Security Engineer inherits the assessment tools available in
the selected harness rather than relying on a closed tool allowlist. It reports
browser-dependent checks as untested when no browser tooling is available and
does not use inherited write-capable tools to modify the candidate application.

## Installation destinations

| Harness | Agents | Skills | Rules/instructions |
| --- | --- | --- | --- |
| Copilot user | `~/.copilot/agents/` | `~/.copilot/skills/` | `~/.copilot/instructions/` |
| Copilot project | `.github/agents/` | `.github/skills/` | `.github/instructions/` |
| Claude Code user | `~/.claude/agents/` | `~/.claude/skills/` | `~/.claude/rules/agent-toolkit/` |
| Claude Code project | `.claude/agents/` | `.claude/skills/` | `.claude/rules/agent-toolkit/` |
| Codex user | `$CODEX_HOME/agents/` | `~/.agents/skills/` | `$CODEX_HOME/agent-toolkit/` references |
| Codex project | `.codex/agents/` | `.agents/skills/` | `.codex/agent-toolkit/` references |

The installer respects `COPILOT_HOME`, `CLAUDE_CONFIG_DIR` and `CODEX_HOME` and
follows a symlinked configuration root to its physical directory. It refuses
equivalent harness roots. It does not overwrite `copilot-instructions.md`,
`CLAUDE.md`, `AGENTS.md`, `config.toml`, settings, credentials or permission
configuration.

Avoid installing the same instructions at both user and project scope without
reviewing duplication.

## Updates, verification and removal

Rerun the same installation command to fetch or select updated sources:

```bash
node install.mjs install --scope user --dry-run
node install.mjs install --scope user
```

To update the standalone **installer itself**, download `install.mjs` again.

Inspect installed-file status or integrity:

```bash
node install.mjs status --scope user
node install.mjs verify --scope user
```

Preview and uninstall toolkit-owned files:

```bash
node install.mjs uninstall --scope user --dry-run
node install.mjs uninstall --scope user
```

For project scope, replace `--scope user` with
`--scope project --repo /absolute/path/to/project`.

### Safety and ownership

The installer records managed destination paths and content hashes in
`.agent-toolkit/manifest.json`. There is one manifest per **physical target
root**; Copilot and Claude Code each have one root at a scope, while Codex uses
two roots and therefore records two manifests. See the
[destination details](docs/installation.md#what-gets-installed) before changing
or restoring any manifest.

Updates and uninstall operate only on tracked, unmodified files. An
installation preview does not change files. The installer refuses conflicts,
has no `--force` flag and protects user-owned files and harness configuration.

## Check discovery

Installation, discovery, activation and enforcement are separate outcomes:

- **Copilot CLI:** [confirm agents, skills and instructions](docs/installation.md#confirm-discovery-in-copilot-cli). Version 1.0.129 discovery and some activation behaviour were observed.
- **Claude Code:** [inspect agents, rules, memory and skills](docs/installation.md#confirm-discovery-in-claude-code). Runtime discovery and activation remain **unverified by this project**.
- **Codex:** [inspect agents, skills and active instructions](docs/installation.md#confirm-discovery-in-codex). Runtime discovery and activation remain **unverified by this project**; standards are inactive references until manual `AGENTS.md` opt-in.

See the [activation matrix](docs/activation-matrix.md) for the rendered,
discovered, activated and enforced evidence and limits.

## Repository guidance

- Source files under `agents/<id>/AGENT.md`, `standards/<id>/STANDARD.md` and
  `skills/<name>/SKILL.md` are authoritative; do not expect edits to installed
  copies to persist through updates.
- Preserve approved component content and avoid adding agents or globally loaded
  instructions without a clear benefit.
- See [installation documentation](docs/installation.md) for upgrades,
  recovery and adapter-specific checks.

**Current support:** GitHub Copilot CLI, Claude Code and OpenAI Codex. Claude
Code and Codex runtime discovery and activation remain unverified; Codex
standard references require manual `AGENTS.md` opt-in.

## Licence

Licensed under the [MIT Licence](LICENCE.md).
