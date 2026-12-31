# Adapter architecture

```mermaid
flowchart LR
  A["agents/<id>/AGENT.md"]
  T["standards/<id>/STANDARD.md"]
  S["skills/<name>/SKILL.md"]
  C["compileToolkit<br/>strict metadata + resources"]
  I["ToolkitIR v1"]
  R["render(ir, context)<br/>pure selected adapter"]
  P["executeLifecycle<br/>shared planner + journals"]
  D["Explicit native target roots"]

  A --> C
  T --> C
  S --> C
  C --> I --> R --> P --> D
```

## Ownership boundary

The compiler owns canonical discovery, YAML parsing, validation, body/resource
bytes and provenance. It is not aware of a harness and has no path or tool-name
translation for Copilot.

An adapter accepts `ToolkitIR v1` only. It owns native filenames, native
metadata, neutral-capability translation and skill-tree destinations. It is
pure: no filesystem, network, process execution or canonical-source parsing.

The trusted installer owns local/remote source acquisition, physical target
resolution, compatibility-policy enforcement, all-root preflight, SHA-256
ownership, conflict refusal, atomic writes and per-file recovery.

## Shared render contract

The installer exposes one trusted, in-process render contract:

```js
render(ir, context) -> {
  harness,
  targets: [{
    id,
    root,
    allowedPaths,
    files: Map<relativePath, Buffer>,
    resources: Set<relativePath>,
    protectedPaths
  }],
  coverage: [{
    component,
    features: [{ feature, phase, required, acknowledgement }]
  }],
  activationRequirements: [{
    component,
    requirement,
    detail
  }],
  compatibility: [{
    component: { kind, id },
    feature,
    state,
    phase,
    required,
    acknowledgement,
    detail
  }]
}
```

`context` supplies the explicit target root selected by the trusted CLI.
Relative target paths are adapter-allowlisted, POSIX-style and portable. `files`
contains native bytes; `resources` identifies supporting component resources
within that map. A target cannot manage `AGENTS.md`, `CLAUDE.md`, settings files
or paths outside its allowlist.

Compatibility state is one of `native`, `translated`, `degraded`, `unsupported`
or `unverified`. Phase is one of `render`, `discover`, `activate` or `enforce`.
This separates rendered evidence from runtime discovery, actual activation and
behavioral enforcement. Required `unsupported` semantics fail installation. A
required `degraded` semantic fails unless the adapter permits acknowledgement
and the caller supplies `--accept-degraded`.

`coverage` is the adapter's complete declared component/feature inventory.
Every declared feature must have exactly one compatibility diagnostic, no
diagnostic may be undeclared, every component must declare at least one render
feature and every component must have an activation requirement. Empty or
partial coverage fails before lifecycle planning.

`render()` is fixed trusted dispatch to the built-in Copilot, Claude Code and
Codex renderers. There is no plugin loader, dynamic import or adapter execution
from downloaded content.

## Implemented adapter mappings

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

| Canonical concept | Claude Code output |
| --- | --- |
| Agent component | `agents/<id>.md` |
| Agent capabilities | native Claude tool names; inherit mode omits `tools` |
| Standard | isolated `rules/agent-toolkit/<id>.md` |
| Path standard | native `paths` frontmatter, without broadening activation |
| Skill | unchanged `skills/<name>/` tree |

| Canonical concept | Codex output |
| --- | --- |
| Agent | `$CODEX_HOME/agents/<id>.toml` or `.codex/agents/<id>.toml` |
| Agent tools | omitted per-agent restriction; parent tools, sandbox and approvals govern execution |
| Standard | non-executable `agent-toolkit/standards/<id>/REFERENCE.md` plus an index |
| Skill | unchanged `$HOME/.agents/skills/<name>/` or `.agents/skills/<name>/` tree |

Copilot, Claude Code and Codex are implemented in the fixed adapter registry
(`src/adapters/index.ts:8-40`). `--harness` defaults to Copilot and never
installs more than one harness implicitly. Codex standards use the approved
degraded reference strategy, so a full install requires `--accept-degraded`.

## Shared lifecycle

`executeLifecycle()` accepts the explicit rendered targets. Before writing, it:

- resolves every configured root and detects equivalent, case-colliding or
  overlapping roots;
- canonicalizes every planned native file and manifest destination, then
  rejects exact, case-colliding and file-versus-directory path relationships;
- validates every relative path, allowlist, protected path and case collision;
- rejects symlinks below physical roots and checks writable ancestors;
- validates each root's version 1 ownership manifest and pending journal;
- plans ownership conflicts for every target and refuses the whole plan if any
  target conflicts.

Each physical root retains `.agent-toolkit/manifest.json` with its existing
`files` hashes and one-file `pending` journal. A multi-target plan is therefore
recoverable and idempotent but **not a global filesystem transaction**. A crash
may leave one root updated before another; rerunning reconciles each completed,
unchanged or conflicting journal entry before continuing.

`status` and `verify` inspect recorded ownership only. `install`, `uninstall`
and dry-run use the same preflight and ownership rules. Unmanaged files,
locally modified owned files, unmanaged `AGENTS.md`/`CLAUDE.md`, settings and
manifest-forbidden paths are never overwritten.

## Lifecycle invariants

- An unmanaged existing destination, a modified owned file, or a modified file
  selected for removal is a planning conflict and is not overwritten or
  removed (`src/lifecycle/plan.ts:22-76`).
- The lifecycle prepares every rendered target and records every target's
  actions and conflicts before application; any conflict or dry run returns
  without writes (`src/lifecycle/preflight.ts:195-218`,
  `src/lifecycle/execute.ts:71-93`, `src/lifecycle/execute.ts:136-162`).
- Each physical root has its own one-entry `pending` journal in the version 1
  manifest. The journal is saved before a file action and cleared after it
  (`src/lifecycle/apply.ts:54-84`). Recovery is per root, not a global
  multi-root transaction.
- Uninstall pruning removes only empty directories strictly below an adapter
  allowlist prefix. It never removes the allowlist directory itself, the target
  root or a non-empty directory (`src/lifecycle/prune.ts:16-65`).
- Fresh content files request mode `0644`; ownership manifests request `0600`
  (`src/lifecycle/fs.ts:104-126`,
  `src/lifecycle/manifest-store.ts:39-47`). The process umask and existing
  unchanged files can retain more restrictive modes.
- Automatic local acquisition requires all canonical roots plus
  `package.json`, `src/`, `src/main.ts`, the `agent-toolkit` package name and an
  installer physically belonging to that checkout. Canonical-looking trees
  that fail the marker are ignored in favour of the remote source
  (`src/source/local.ts:139-193`, `src/app/acquire.ts:26-71`).
- Every physical root keeps a version 1 manifest. A missing `source` field is
  accepted, while a present field is strictly validated, so older manifests
  remain compatible with source provenance
  (`src/lifecycle/manifest.ts:141-188`).

## Distribution and trust boundary

`scripts/install.mjs` remains one downloadable Node.js file, but it is now a
**generated, committed artifact** built by esbuild from the TypeScript modules
in `src/`. It imports only `node:` built-ins and has no runtime npm
dependencies, so a user who reviewed that one file does not load executable
modules from another local or remote location. Never edit it by hand: change
`src/`, run `npm run build` and commit the result. `npm run build:check` and CI
fail if the committed file is not byte-identical to a fresh build.

## Module layout

| Directory | Responsibility | May import |
| --- | --- | --- |
| `src/shared` | hashing, path safety, small fs helper | nothing |
| `src/contracts` | `ToolkitIR`, `RenderResult` types and validator | shared |
| `src/compiler` | canonical source to `ToolkitIR` | shared, contracts |
| `src/adapters/{copilot,claude-code,codex}` | pure built-in renderers, native mappings and compatibility evidence | shared, contracts |
| `src/adapters/harness-homes.ts` | default and environment-provided harness roots | shared, contracts |
| `src/adapters/index.ts` | fixed adapter registry and render dispatch | adapters, shared, contracts |
| `src/policy` | compatibility acknowledgement policy | shared, contracts |
| `src/lifecycle` | pure planning (`plan`, `journal`, `manifest`, `topology`) separated from filesystem operations (`fs`, `apply`, `manifest-store`, `preflight`, `recovery`) | shared, contracts, policy |
| `src/lifecycle/native-identity.ts` | conservative YAML/TOML native identity readers | shared |
| `src/lifecycle/prune.ts` | bounded best-effort empty-directory cleanup | shared |
| `src/source` | local directory, tar archive and remote GitHub sources | shared, contracts, compiler |
| `src/app` | source acquisition and render preparation | all of the above |
| `src/cli` | argument parsing, target-root resolution, report presentation | all of the above |
| `src/version.ts` | build-time installer version | none |

The ownership manifest remains version 1 and may contain an optional `source`
record describing the local checkout or resolved GitHub repository, ref,
commit and installer version (`src/contracts/types.ts:153-158`,
`src/lifecycle/manifest.ts:102-140`).

`tests/architecture.test.ts` enforces these import boundaries, so lifecycle
never imports an adapter and adapters never touch the filesystem. Relative
imports are extensionless. The Claude adapter is registered in `src/adapters/index.ts`; no parallel
installer or lifecycle implementation is used.

The trusted CLI now resolves an adapter's complete target-location set before
rendering or inspecting ownership. The lifecycle remains harness-independent:
single-root adapters return one target, while Codex returns distinct skill and
Codex-home roots. Install renders all targets from source; status, verify and
uninstall construct empty files from the same locations without acquiring an
archive. All roots are preflighted together, with one version 1 manifest and
pending journal per physical root.

## Third-party package evaluation

The initial package evaluation measured additions by bundling each package
alone with esbuild against the then-current 77 KB installer. The decisions
remain architectural guardrails, not claims about the current bundle size:

| Package | Added bundle size | Decision | Reason |
| --- | --- | --- | --- |
| `picomatch` 4.0.7 | +60 KB | Rejected | Identical results on every shipped pattern, but differs on negation and escapes that toolkit validation forbids, so it would only replace about 70 lines while adding surface area. |
| `yaml` 2.9.1 | +264 KB | Rejected | Accepts anchors, tags, merge keys and multiple documents, so strict post-validation would be needed anyway; 3.4x artifact growth. |
| `tar-stream` 3.3.0 | +84 KB | Rejected | Stream-based; the bounded synchronous parser with explicit checksum, path and size checks is smaller and fully covered by negative tests. |

Development-only tools (TypeScript, typescript-eslint, esbuild, prettier, tsx)
never enter the artifact.

A remote repository archive is bounded, unpacked and validated as content only.
`scripts/install.mjs`, executable attachments and any other source-archive code
are never imported or run. Only canonical component files can enter the
compiler, and only adapter-rendered native files can enter the planner.

The version 1 manifest and pending journal are shared by all adapters. The
optional `source` record does not require a manifest version increment. Generated
Copilot agent/standard bytes are regression-tested against historical outputs,
and skill bytes remain unchanged.

## Implemented handoff contract

The Copilot, Claude Code and Codex renderers are pure trusted functions. Each
consumes only `ToolkitIR v1` and explicit target context, returns native bytes,
resources and compatibility evidence, and performs no source parsing or
filesystem, network or process I/O. The fixed registry uses `executeLifecycle()`
for installation, status, verification and uninstall. Byte rendering remains
separate from runtime discovery, activation and enforcement evidence.

## Future work

- Establish live Claude Code and Codex runtime discovery, activation and
  enforcement evidence for supported versions.
- Revisit Codex standard activation only if Codex gains a native, path-scoped
  standard mechanism.
- Add adapters only through the explicit trusted registry and shared lifecycle;
  downloaded content must not supply executable adapter code.
