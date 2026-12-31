
# Activation Matrix

This document describes how the Agent Toolkit's instructions, skills and
custom agents are intended to be discovered and applied by GitHub Copilot CLI,
Claude Code and OpenAI Codex.

It distinguishes configured applicability from actual runtime activation.

The canonical component directories and metadata are authoritative. Each
adapter translates them into its own native file contract where one exists.
This matrix does not independently establish that any harness has loaded or
invoked every component.

## Cross-harness evidence by phase (Stage 06)

The Stage 06 integration smoke test exercises native assets through the
standalone installer for **user and project scope**. File presence and ownership
hashes have been observed in all six combinations. Copilot CLI 1.0.129 was also
probed in isolated user and project configurations; Claude Code and Codex CLIs
were unavailable, so their runtime phases remain `unverified`. See
[the Stage 06 verification record](verification/stage-06.md) for exact checks.

Stage 06.1 changed the standalone lifecycle and source/provenance handling
without changing rendered toolkit assets: the cross-harness golden output was
unchanged. Its evidence therefore adds installer behaviour without promoting
Claude Code or Codex runtime discovery, activation or enforcement.

| Harness | Scope | Component | Render / install | Discover | Activate | Enforce |
| --- | --- | --- | --- | --- | --- | --- |
| Copilot CLI | User | Agents | Native `.agent.md` observed | Explicit selection observed | Explicit `--agent` observed | Tool allowlist unverified |
| Copilot CLI | Project | Agents | Native `.agent.md` observed | Explicit selection observed | Explicit `--agent` and spontaneous delegation observed | Tool allowlist unverified |
| Copilot CLI | User | Standards | Native `*.instructions.md` with `applyTo` observed | `instruction list` observed | Activation unverified | Guidance, not an enforced policy |
| Copilot CLI | Project | Standards | Native `*.instructions.md` with `applyTo` observed | `instruction list` observed | One `should ` naming task complied; matching/unmatched matrix incomplete | Guidance, not an enforced policy |
| Copilot CLI | User | Skills | Native `SKILL.md` and resources observed | `skill list` observed | On-demand selection unverified | Skill prose is not a sandbox |
| Copilot CLI | Project | Skills | Native `SKILL.md` and resources observed | `skill list` observed | On-demand selection unverified | Skill prose is not a sandbox |
| Claude Code | User | Agents | Translated `.md` agent definitions emitted | Unverified | Delegation unverified | Native permissions unverified |
| Claude Code | Project | Agents | Translated `.md` agent definitions emitted | Unverified | Delegation unverified | Native permissions unverified |
| Claude Code | User | Standards | Native rules with `paths` emitted | Unverified | File-triggered matching unverified | Guidance, not an enforced policy |
| Claude Code | Project | Standards | Native rules with `paths` emitted | Unverified | File-triggered matching unverified | Guidance, not an enforced policy |
| Claude Code | User | Skills | Native `SKILL.md` and resources emitted | Unverified | On-demand selection unverified | Skill prose is not a sandbox |
| Claude Code | Project | Skills | Native `SKILL.md` and resources emitted | Unverified | On-demand selection unverified | Skill prose is not a sandbox |
| Codex | User | Agents | Translated `.toml` definitions emitted | Unverified | Delegation unverified | Per-agent tool allowlists degraded; parent sandbox applies |
| Codex | Project | Agents | Translated `.toml` definitions emitted | Unverified | Delegation unverified | Per-agent tool allowlists degraded; parent sandbox applies |
| Codex | User | Standards | **Inactive reference copies** emitted | Not discovered as active rules | **Degraded: manual `AGENTS.md` opt-in** | No native file-glob enforcement |
| Codex | Project | Standards | **Inactive reference copies** emitted | Not discovered as active rules | **Degraded: manual `AGENTS.md` opt-in** | No native file-glob enforcement |
| Codex | User | Skills | Native `SKILL.md` and resources emitted | Unverified | On-demand selection unverified | Skill prose is not a sandbox |
| Codex | Project | Skills | Native `SKILL.md` and resources emitted | Unverified | On-demand selection unverified | Skill prose is not a sandbox |

The Copilot discovery and activation entries are isolated native-CLI
observations. Other runtime rows are `unverified`; platform documentation and
adapter diagnostics alone do not promote them. `native`, `translated`,
`degraded`, `unsupported` and `unverified` retain the per-feature meanings
assigned by the adapters; this summary does not replace generated compatibility
diagnostics. The installer enforces its own ownership, path and preflight
constraints, not the harness's agent permissions or model behaviour.

The canonical `test-design` standard requires lowercase `should ` for new or
modified `test(...)`/`it(...)` case descriptions. The Stage 06 smoke test
confirms it is rendered to Copilot and Claude rules and to a **Codex reference**.
The canonical `review-verification` standard and coordinator also require an
independent reviewer for completed code/test changes. A Copilot 1.0.129 probe
observed both explicit reviewer activation and spontaneous delegation for a
review request, but that does not approve a candidate revision. A matching
file's path establishes applicability; model compliance remains probabilistic.
For Codex, neither requirement activates until a user intentionally adopts the
appropriate reference content in a trusted `AGENTS.md`.

Primary platform documentation: [Copilot instruction scope](https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/add-custom-instructions),
[Copilot custom agents](https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/create-custom-agents-for-cli),
[Claude Code path-specific rules](https://code.claude.com/docs/en/memory),
[Codex subagents](https://learn.chatgpt.com/docs/agent-configuration/subagents),
[Codex skills](https://learn.chatgpt.com/docs/build-skills) and
[Codex `AGENTS.md` discovery](https://learn.chatgpt.com/docs/agent-configuration/agents-md).

## Activation model

The toolkit has three component types.

| Component | Primary mechanism | Intended behaviour |
| --- | --- | --- |
| Instructions | File-path matching through `applyTo` | Apply relevant engineering guidance to matching files. |
| Skills | Skill description and task relevance | Load specialist guidance when needed. |
| Agents | Agent description and delegation eligibility | Delegate when a distinct responsibility or independent context justifies it. |

Copilot and Claude Code have documented path-scoped rule mechanisms. Codex has
directory-chained `AGENTS.md` instructions but no equivalent file-glob
mechanism. The Codex adapter therefore installs standard bodies as references,
with manual activation recorded as `degraded`.

The toolkit aims to maximise useful guidance relative to its context and coordination costs.

Instructions should not repeat procedures better handled by skills. Skills should not become agents unless a meaningful responsibility, authority, toolset or context distinction requires it.

## 1. Instructions

The toolkit contains 15 instruction files in three groups:

- Core: 4
- Engineering: 8
- Languages and frameworks: 3

Canonical standards use `activation.patterns`; the Copilot adapter emits those
patterns as YAML `applyTo`. In Copilot CLI 1.0.129, the
file-reading tool viewing a matching path is sufficient for path activation; an
edit is not required.

A matching file path establishes configured applicability. It does not prove that every rule within the instruction is relevant to the current task.

### Core instructions

All four core instructions currently use:

```yaml
applyTo: "**"
```

They therefore have broad file applicability rather than task-specific routing.

| Instruction | Purpose |
| --- | --- |
| `agent-operations` | Authorised execution, scope, delegation and efficient collaboration. |
| `implementation-readability` | Readable, maintainable implementation consistent with repository conventions. |
| `review-verification` | Evidence-based review and risk-proportionate verification. |
| `test-design` | Meaningful, behaviour-focused tests and regression coverage. |

Canonical source directories:

```text
standards/{agent-operations,implementation-readability,review-verification,test-design}/
```

These instructions establish general engineering expectations.

**Context consideration:** All four may apply during ordinary file work. They are not dynamically filtered according to the semantic type of the task.

### Engineering instructions

| Instruction | Applicable files | Primary concern |
| --- | --- | --- |
| `api-contracts` | TypeScript, JavaScript, MJS, Python, Java, GraphQL, OpenAPI and Swagger files | External contracts, request validation and compatibility. |
| `application-security` | TS/TSX/MTS/CTS, JS/JSX/MJS/CJS, Python, SQL and shell-script files | Trust boundaries, authorisation and sensitive data. |
| `async-reliability` | TypeScript, JavaScript, Python and Java files | Concurrency, retries, cancellation and partial failure. |
| `database-persistence` | Database files, migrations and broad application source extensions | Data integrity, queries, transactions and migrations. |
| `dependency-ci-security` | Dependency manifests, lockfiles and CI configurations | Reproducible builds, supply-chain security and CI permissions. |
| `deployment-runtime` | Containers, infrastructure, deployment and release configurations | Deployment safety, runtime lifecycle and recovery. |
| `error-handling-logging` | TS/TSX/MTS/CTS, JS/JSX/MJS/CJS, Python and Java files | Expected errors, propagation and centralised logging. |
| `runtime-configuration` | Configuration directories and recognised settings files | Configuration validation and safe environment handling. |

Canonical source directories:

```text
standards/<engineering-standard>/
```

The actual YAML patterns determine applicability. The categories above are summaries, not replacements for those patterns.

#### Broad extension matching

Some engineering instructions deliberately match broad source-file extensions.

For example, editing a TypeScript file can make API, application security, asynchronous reliability, database and error-handling guidance applicable even if the specific change only concerns one of those areas.

Do not interpret the instruction filename as an additional semantic activation condition.

#### Final patterns

Copilot CLI 1.0.129 retains each brace expression as one pattern. The current
expressions are:

```yaml
api-contracts: "**/*.{ts,tsx,js,jsx,mjs,py,java,graphql,gql},**/*{openapi,swagger}*.{yaml,yml,json}"
application-security: "**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs,py,sql,sh,bash,zsh}"
async-reliability: "**/*.{ts,tsx,js,jsx,mjs,py,java}"
database-persistence: "**/*.{sql,prisma,cql,cypher,surql,aql,sparql,dbml,hql,kql,ts,tsx,js,jsx,py,java},**/redis*.conf,**/firestore.{rules,indexes.json},**/migrations/**"
dependency-ci-security: "**/.github/workflows/*.{yml,yaml},**/.github/workflows/actions.lock,**/action.{yml,yaml},**/.gitlab-ci.yml,**/.circleci/config.yml,**/{package,package-lock,npm-shrinkwrap,composer}.json,**/{yarn,bun,uv,poetry,Pipfile,Cargo,Gemfile,composer}.lock,**/{pyproject,Cargo}.toml,**/requirements*.txt,**/go.{mod,sum},**/{pnpm-lock.yaml,pom.xml,build.gradle,build.gradle.kts,Pipfile,Gemfile,Dockerfile},**/Dockerfile.*"
deployment-runtime: "**/{Dockerfile,Procfile,fly.toml,render.yaml},**/Dockerfile.*,**/{compose,docker-compose*,serverless}.{yml,yaml},**/{k8s,kubernetes,helm,charts,deploy,deployment,infra,infrastructure}/**,**/*.{tf,bicep},**/.github/workflows/*{deploy,release}*.{yml,yaml}"
error-handling-logging: "**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs,py,java}"
runtime-configuration: "**/{config,configuration}/**,**/{config,settings}.{ts,js,py},**/env.{ts,js},**/.env.{example,sample,template},**/application*.{yml,yaml},**/appsettings*.json"
```

Removing `*.rdb` and `*.aof` from database guidance is intentional: they are
Redis data files, not database definitions or configuration. Other supported
database paths remain covered.

Brace syntax is not documented on the current official custom-instructions
page. Keep representative runtime regression probes. If a future CLI rejects an
expression, replace only the affected expression with its comma-separated
expansion and verify that form instead.

### Languages and frameworks

| Instruction | Current `applyTo` coverage | Primary concern |
| --- | --- | --- |
| `optional-values` | `**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}` | `undefined`, `null`, omitted properties and boundary contracts. |
| `typescript` | `**/*.{ts,tsx,mts,cts},**/tsconfig*.json` | Type safety, public contracts and module conventions. |
| `ui-state-accessibility` | `**/*.{tsx,jsx,html,css,scss,mdx},**/*.component.ts` | UI state, accessibility and interaction behaviour. |

Canonical source directories:

```text
standards/{optional-values,typescript,ui-state-accessibility}/
```

These instructions are selected by applicable file paths, not by framework names mentioned in a user's prompt.

## 2. Example instruction applicability

The following examples illustrate expected file-path matching for the current instruction frontmatter.

They are not measurements of Copilot runtime behaviour.

### General documentation

File:

```text
README.md
```

Expected applicability:

- `agent-operations`
- `implementation-readability`
- `review-verification`
- `test-design`

The engineering and language-specific instruction patterns do not otherwise target this filename.

### TypeScript backend

File:

```text
src/server.ts
```

Expected applicability:

- All four core instructions
- `api-contracts`
- `application-security`
- `async-reliability`
- `database-persistence`
- `error-handling-logging`
- `optional-values`
- `typescript`

The database instruction's broad TypeScript matching does not mean every TypeScript change requires database-specific work.

### TypeScript UI

File:

```text
src/components/UserForm.tsx
```

Expected applicability:

- All four core instructions
- `api-contracts`
- `application-security`
- `async-reliability`
- `database-persistence`
- `error-handling-logging`
- `optional-values`
- `typescript`
- `ui-state-accessibility`

This illustrates why broad source-extension matching can increase context usage.

### Infrastructure

File:

```text
infra/main.tf
```

Expected applicability:

- All four core instructions
- `deployment-runtime`

The Azure infrastructure skill is not automatically activated simply because a Terraform file is being edited.

### JavaScript module

File:

```text
src/worker.mjs
```

Expected applicability:

- All four core instructions
- `api-contracts`
- `application-security`
- `async-reliability`
- `error-handling-logging`
- `optional-values`

### TypeScript module variants

Files:

```text
src/types.mts
src/legacy.cts
```

Expected applicability includes TypeScript, optional-value, application-security
and error-handling guidance in addition to the four core instructions.

### CommonJS and shell scripts

File `src/legacy.cjs` should receive application-security, error-handling and
optional-value guidance. Files ending in `.sh`, `.bash` or `.zsh` should receive
application-security guidance.

### Containers and deployment configuration

Files such as `main.bicep`, `docker-compose.dev.yml` and
`.github/workflows/deploy.yml` should receive deployment/runtime guidance.
The workflow and dependency/lockfile surfaces retain dependency/CI security
where their patterns match.

### CI workflow

File:

```text
.github/workflows/ci.yml
```

Expected applicability:

- All four core instructions
- `dependency-ci-security`

Additional guidance may become relevant depending on the specific workflow filename and other matching patterns.

## 3. Skills

The toolkit contains six task-specific skills.

Skills are intended to provide specialised procedures without making those procedures part of every coding prompt.

| Skill | Intended activation |
| --- | --- |
| `architecture-readiness` | Assessing consequential architecture choices, implementation plans and integration risks. |
| `engineering-investigation` | Resolving uncertain engineering behaviour through inspection, documentation and reproducible evidence. |
| `database-change` | Planning and validating consequential migrations, backfills and database compatibility changes. |
| `ssr-response-verification` | Verifying server-rendered HTTP responses, redirects, caching, request isolation and hydration. |
| `repository-scaffolding` | Establishing or substantially updating a runnable repository foundation. |
| `azure-infrastructure` | Inspecting, troubleshooting and safely changing Azure infrastructure with appropriate tooling. |

Source directory:

```text
skills/
```

Each skill has a `SKILL.md` containing a name, description and procedural guidance.

### Skill-selection principles

Use a skill when the task benefits from specialised knowledge or a repeatable workflow.

Do not require a skill for routine tasks adequately handled by the default agent and applicable instructions.

A skill does not create a new agent, establish an independent context or grant additional permissions.

Skill discovery and automatic selection depend on Copilot's runtime behaviour and cannot be guaranteed merely by placing the files in the correct directory.

## 4. Custom agents

The toolkit contains three custom agent profiles.

| Agent | Responsibility | Appropriate use |
| --- | --- | --- |
| `coordinator` | Delegation, dependency resolution and cross-workstream integration | Complex work spanning genuinely independent implementation responsibilities. |
| `independent-reviewer` | Independent assessment and evidence-backed verdict | Formal review of a defined implementation candidate. |
| `appsec-engineer` | Authorised hands-on application security assessment | Security testing that requires a distinct assessment responsibility and toolset. |

Canonical source directory:

```text
agents/
```

### Coordinator

The Coordinator is intended for work that benefits from coordinated delegation, dependency management and integration.

It is not required for routine implementation tasks.

The built-in conversational agent remains a valid default. The Coordinator is not intended to become a mandatory intermediary for all tasks.

### Independent Reviewer

The Independent Reviewer is responsible for assessing an implementation candidate without authoring its fixes.

Use it when independence is materially valuable or formal review is required.

Routine validation can remain with the implementation owner when a separate review context is unnecessary.

### Application Security Engineer

The Application Security Engineer is intended for authorised security assessments involving application behaviour, containers, authentication or authorisation boundaries.

It is distinct from ordinary secure coding guidance.

Do not invoke it merely because a task touches application code or includes routine security considerations.

### Invocation configuration

All three current canonical agent profiles declare:

```yaml
invocation:
  automatic: true
  explicit: true
```

The Copilot adapter translates that to model-selected invocation being enabled
while retaining the default explicit invocation behaviour.

It does not require Copilot to select the agent or guarantee that an eligible
agent will be invoked. Direct selection starts the profile as the main session;
model-driven delegation starts an isolated subagent. `strict-tools-list`
matters for delegated subagents and does not establish the same effective
sandbox for a directly selected main session. `include-custom-instructions`
controls subagent inheritance; direct sessions follow ordinary
custom-instruction loading.

The current profiles also declare:

```yaml
instructions:
  inherit: true
```

Custom instructions remain subject to the relevant Copilot discovery and applicability mechanisms.

## 5. Choosing between instructions, skills and agents

Use the lowest-cost component that provides the required capability.

| Requirement | Preferred mechanism |
| --- | --- |
| Recurring engineering convention | Instruction |
| File-type-specific constraint | Path-specific instruction |
| Specialised procedure or investigation | Skill |
| Distinct review responsibility | Independent agent, when justified |
| Distinct tools or authority boundary | Custom agent, when justified |
| Multi-workstream coordination | Coordinator, when justified |
| Routine implementation | Default coding agent with applicable guidance |

An agent earns its place when it needs a genuinely distinct responsibility, authority boundary, toolset or isolated context.

Otherwise, use the existing agent with an appropriate skill.

The objective is not to minimise token consumption indiscriminately. It is to maximise useful guidance relative to context, coordination, latency and maintenance costs.

## 6. Runtime verification

Three different outcomes must be evaluated separately:

| State | Meaning | Verification |
| --- | --- | --- |
| Installed | Files exist in the destination. | Installer `verify` command |
| Discovered | Copilot recognises the component. | CLI agent, skill and instruction listings |
| Applied or invoked | Copilot uses the guidance for a relevant task. | Representative runtime test |

### Check installed files

```bash
node install.mjs verify --scope user
```

For project scope, supply the target repository.

### Check discovery

In Copilot CLI:

```text
/agent
/skills list
/instructions
```

Use:

```text
/skills get azure-infrastructure
```

to inspect a specific skill.

### Check actual applicability

In Copilot CLI 1.0.129, a fresh session may view representative fixtures
without editing them. Inspect the instructions the CLI reports as loaded. The
Stage 03 smoke test used isolated project and `$COPILOT_HOME` roots and observed:

- all 15 native instructions in project and user scopes;
- no-frontmatter global activation;
- `src/**/*.{ts,tsx}` brace matching for a TypeScript file;
- no Ruby-rule activation for that TypeScript file; and
- no TypeScript-rule activation for Markdown.

At minimum, probe:

| Fixture | Required path-scoped instructions |
| --- | --- |
| `fixture.mjs` | API contracts, application security, async reliability, error handling and optional values |
| `fixture.ts` | TypeScript/backend source set |
| `fixture.tsx` | TypeScript/UI source set, including database persistence |
| `fixture.mts`, `fixture.cts` | TypeScript, optional values, application security and error handling |
| `fixture.cjs` | Application security, error handling and optional values |
| `fixture.sh`, `fixture.bash`, `fixture.zsh` | Application security |
| `main.bicep` | Deployment/runtime |
| `.github/workflows/deploy.yml` | Dependency/CI security and deployment/runtime |
| `bun.lock` | Dependency/CI security |
| `docker-compose.dev.yml` | Deployment/runtime |
| `notes.txt` | No path-scoped engineering instruction |

Also retain representative coverage for `firestore.indexes.json`,
`.env.example`, `build.gradle.kts` and `redis.conf`.

Compare observed activation with the file patterns documented above.

### Check agent and skill routing

Test both explicit and inferred selection.

For example:

- Explicitly request an engineering investigation.
- Request an ordinary code change without naming any special agent.
- Request a consequential architecture assessment.
- Request independent review of a defined implementation candidate.
- Request an authorised application security assessment.

Determine whether the appropriate skill or agent is discovered, selected and used.

Do not treat a successful explicit invocation as proof of automatic routing.

For CLI 1.0.129, all 3 custom agents were explicitly selectable, and a
structured trace showed a real `independent-reviewer` delegated subagent with
the native tool list `read`, `search`, `execute`. All 6 toolkit skills were
discoverable in project and user scopes. Manual `/architecture-readiness`
invocation followed the skill's procedure, and a synthetic resource-bearing
skill read a nested resource. Automatic routing remains model-dependent.

Record the Copilot CLI version when evaluating behaviour. These observations
do not certify another CLI version.

### Codex-specific activation state

Codex custom agents and Agent Skills have documented native locations. Runtime
discovery and selection are still `unverified` until tested in an isolated Codex
installation. Codex standards are different:

| Codex artifact | Activation state |
| --- | --- |
| `.codex/agents/<id>.toml` or `$CODEX_HOME/agents/<id>.toml` | Native configured agent; discovery and delegation require runtime verification |
| `.agents/skills/<name>/` or `$HOME/.agents/skills/<name>/` | Native skill tree; explicit or implicit selection requires runtime verification |
| `agent-toolkit/standards/<id>/REFERENCE.md` | Not automatically discovered |
| `agent-toolkit/INDEX.md` | Manual reference index, not an active instruction source |

Codex `AGENTS.md` files are selected by directory, with at most one instruction
candidate per directory and no canonical glob matching. The toolkit installer
does not write one. A user who manually opts in must accept that copying a
standard into an `AGENTS.md` can broaden its original file-path scope to the
applicable directory chain.

## 7. Scope and precedence considerations

Personal and project installations can both contribute applicable guidance.

Avoid assuming that project instructions automatically replace personal instructions.

Duplicate instructions can increase context usage or create inconsistent guidance.

When components exist at both scopes, verify the effective discovery and selection behaviour in the installed Copilot CLI version.

Prefer a single installation scope unless distribution requirements justify both.

## 8. Known limitations

- Instruction path matching does not provide general semantic task routing.
- Broad `applyTo` globs may include guidance outside its immediate subject area.
- Brace syntax requires representative runtime probes until the CLI documents it.
- Skill and agent descriptions support routing but do not guarantee selection.
- Filesystem verification does not establish runtime activation.
- Copilot CLI behaviour may change between versions.
- Codex standard activation is degraded and requires explicit acknowledgement
  plus manual `AGENTS.md` opt-in.
- Codex agent metadata cannot enforce the canonical per-agent capability
  allowlist; parent sandbox and approval settings control enforcement.

Future harness adapters should preserve the underlying engineering guidance while translating platform-specific discovery and activation metadata.

Each renderer records these separately in its compatibility report:

| Phase | Meaning |
| --- | --- |
| `render` | Native paths and bytes were generated from ToolkitIR. |
| `discover` | The harness recognizes installed components. |
| `activate` | A relevant component is actually loaded or selected. |
| `enforce` | Native harness behavior enforces the represented tool or policy semantics. |

Copilot rendering reports each phase explicitly. The static diagnostics remain
`unverified` for runtime discovery, activation and enforcement because install
does not execute or authenticate Copilot CLI. Version-specific observations are
documented separately in [the Copilot adapter evidence](adapters/copilot-cli.md#executable-evidence).

## References

- [Installation](installation.md)
- [Authoring Principles](../AUTHORING_PRINCIPLES.md)
- [GitHub Copilot documentation](https://docs.github.com/en/copilot)
- [Codex adapter evidence](adapters/codex.md)
