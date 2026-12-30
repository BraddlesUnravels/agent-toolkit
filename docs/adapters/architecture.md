# Adapter architecture

```mermaid
flowchart LR
  A["agents/<id>/AGENT.md"]
  T["standards/<id>/STANDARD.md"]
  S["skills/<name>/SKILL.md"]
  C["compileToolkit<br/>strict metadata + resources"]
  I["ToolkitIR v1"]
  R["renderCopilot<br/>pure adapter"]
  P["existing planner<br/>manifest + journal"]
  D["Copilot native targets"]

  A --> C
  T --> C
  S --> C
  C --> I --> R --> P --> D
```

## Ownership boundary

The compiler owns canonical discovery, YAML parsing, validation, body/resource
bytes and provenance. It is not aware of a harness and has no path or tool-name
translation for Copilot.

The Copilot adapter accepts `ToolkitIR v1` only. It owns native filenames,
`agents/*.agent.md` frontmatter, `instructions/**/*.instructions.md` metadata,
neutral-capability to native-tool mapping and skill-tree destinations. It is
pure: no filesystem, network or source parsing.

The installer owns local/remote source acquisition, target-root resolution,
all-or-nothing planning, SHA-256 ownership, conflict refusal, atomic writes,
per-file recovery and the existing CLI.

## First adapter mapping

| Canonical concept | Copilot output |
| --- | --- |
| Agent component | `agents/<id>.agent.md` |
| Agent capability `delegate` | native tool alias `agent` |
| Agent inherit mode | omitted `tools`; `strict-tools-list: false` |
| Agent explicit/automatic flags | Copilot invocation fields, retaining defaults when equivalent |
| Standard `category` | optional legacy `instructions/<category>/` path |
| Standard global activation | authored body without native `applyTo` metadata |
| Standard path activation | safely quoted `applyTo` with patterns joined in order |
| Skill component | unchanged `skills/<name>/` tree |

Only Copilot is implemented in Stage 01. Future adapters must consume `ToolkitIR
v1`; they must not read canonical YAML directly.

## Distribution and trust boundary

`scripts/install.mjs` remains one downloadable Node.js file. The compiler and
Copilot renderer are embedded in it so a user who reviewed that one file does
not load executable modules from another local or remote location.

A remote repository archive is bounded, unpacked and validated as content only.
`scripts/install.mjs`, executable attachments and any other source-archive code
are never imported or run. Only canonical component files can enter the
compiler, and only adapter-rendered native files can enter the planner.

The existing manifest version 1 and pending journal remain unchanged. Generated
agent/standard bytes are regression-tested against the historical Copilot
outputs, and skill bytes remain unchanged.
