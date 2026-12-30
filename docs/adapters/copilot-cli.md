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
path activation remains a distinct emitted form.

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

## Verification boundary

The installer verifies files, not model behaviour. `verify` means that recorded
managed files match their owned hashes. It does not prove Copilot discovered a
component, applied a standard, selected a skill or invoked an agent.

Discovery and model-selection checks remain runtime observations. Stage 01 does
not claim automatic routing or tool enforcement beyond the generated Copilot
metadata and available local CLI evidence.

`--harness` defaults to `copilot`. Naming `copilot` explicitly is equivalent.
`claude-code` and `codex` are rejected as unsupported until their respective
stages add trusted renderers.

## Tests

Run:

```bash
node --test tests/*.test.mjs
```

The tests compile the live repository, reject malformed components and unsafe
resources, compare all 24 output hashes, exercise user/project lifecycle,
conflicts, symlinks, recovery and uninstall, and preload a synthetic remote
archive while proving the copied standalone installer never executes archive
code.
