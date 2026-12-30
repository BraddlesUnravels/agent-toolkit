# Canonical component format

The repository's live source is harness-neutral. Components are directories:

```text
agents/<id>/AGENT.md
standards/<id>/STANDARD.md
skills/<name>/SKILL.md
```

`AGENT.md` and `STANDARD.md` are Agent Toolkit conventions. `SKILL.md` follows
the Agent Skills format. The compiler parses principal-file YAML once and
returns `ToolkitIR v1`; harness adapters receive only that IR and authored
resource bytes.

## Shared rules

- Component names use lowercase kebab case and match canonical `id` or skill
  `name` exactly.
- Principal metadata begins with `---` on line 1 and has no duplicate or unknown
  fields.
- A component may contain safe supporting resources below its principal file.
  Resource paths are relative, POSIX-style and cannot contain empty, `.`, `..`,
  colon, backslash or NUL segments.
- Source symlinks and nested principal files are rejected. IDs are unique within
  each component type and case-colliding names are rejected.
- Metadata parsing is strict. Markdown bodies are authored content, not an
  additional machine-readable activation source.

The IR includes deterministic ordered components, original body bytes, resource
bytes, source path and SHA-256 provenance. Buffers remain byte-oriented; the
compiler does not normalise line endings or Markdown.

## Agents

```yaml
---
id: independent-reviewer
name: Independent Reviewer
description: Independently assess an implementation candidate and give an evidence-backed verdict.
invocation:
  automatic: true
  explicit: true
tools:
  mode: allowlist
  capabilities:
    - read
    - search
    - execute
instructions:
  inherit: true
---
```

Required fields:

| Field | Meaning |
| --- | --- |
| `id` | Stable identity matching the directory name. |
| `name` | Author-written display name. |
| `description` | Author-written discovery description, preserved verbatim. |
| `invocation.automatic` | Whether automatic model selection is eligible. |
| `invocation.explicit` | Whether the user may explicitly select the agent. |
| `tools` | `inherit`, or an `allowlist` of neutral capabilities. |
| `instructions.inherit` | Whether normal harness instructions are included. |

Allowed capabilities are `read`, `search`, `edit`, `execute`, `delegate` and
`web`. They describe intent, not a security sandbox. `inherit` cannot include a
hidden or explicit capability list. Application Security uses `mode: inherit`
because it must receive all tools available in its execution context; no
denylist is invented.

Canonical agent metadata does not contain `applyTo`, Copilot tool names,
`strict-tools-list`, `include-custom-instructions`, `.agent.md` suffixes or
other harness YAML.

## Standards

```yaml
---
id: typescript
category: languages-and-frameworks
activation:
  kind: paths
  patterns:
    - '**/*.{ts,tsx,mts,cts}'
    - '**/tsconfig*.json'
---
```

`id` is required and matches the directory. `category` is optional migration
metadata retained from the historical Copilot grouping. It is a path-safe
single component name, not activation policy.

`activation` is exactly one of:

- `kind: global` — intentionally unconditional.
- `kind: paths` with a nonempty `patterns` array — path applicability.

The four legacy `applyTo: "**"` standards remain `paths` with `patterns: ['**']`.
They are broad path-scoped standards, not unconditional global standards.

### Glob interpretation

Candidates and patterns use `/` separators. `*` and `?` stay within one path
segment, `**` crosses segments, and leading `**/` also matches zero segments.
Bracket expressions and brace alternatives are supported. Brace commas remain
part of one list item:

```yaml
patterns:
  - '**/*.{ts,tsx}'
```

Patterns cannot be absolute, contain `\`, NUL, `.`/`..` segments or empty,
control characters, malformed negated classes, descending bracket ranges or
unbalanced brace/bracket expressions. `matchesToolkitGlob()` implements and
tests this neutral interpretation. Adapters still document any deviation in a
harness's native matcher.

Body prose, `applies_when`, `category` and `related` references do not create
hidden activation policy.

## Skills

Skills keep the Agent Skills metadata contract and principal file name. At
minimum:

```yaml
---
name: architecture-readiness
description: Assess consequential implementation designs and plans.
---
```

The compiler accepts the Agent Skills fields `name`, `description`, `license`,
`compatibility`, `metadata` and `allowed-tools`. It does not define a second
toolkit-specific skill schema. `name` matches the directory and skill files and
supporting resources are copied without byte changes.

## Validation failure behaviour

Compilation fails before installation planning for malformed YAML, duplicate or
unknown semantic fields, missing principals, wrong directory identity,
duplicate/case-colliding identities, contradictory tool policy, invalid
activation, unsafe resources, symlinks, nested principals or incomplete live
inventory. No partially valid subset is installed.
