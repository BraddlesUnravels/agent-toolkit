# Agent Toolkit — Architectural and Authoring Principles

**Purpose:** Durable design guidance for reviewing agent profiles, skills, and instructions. This belongs in toolkit authoring/architecture documentation; do not inject it into every routine coding prompt merely because it exists.

## 1. Value relative to context cost

**Maximise instruction value relative to context cost; do not minimise tokens at all costs.**

A rule earns its place when it:

1. Prevents a meaningful mistake.
2. Establishes a convention the assistant might otherwise overlook.
3. Is not adequately covered by another applicable instruction.

**Genuine improvement is not the same as stylistic compression.** Retain specificity that improves correctness, safety or consistency. Remove duplicated or low-value guidance. Consider activation breadth, not only per-file word counts. Path-scoped `applyTo` text and agent/skill descriptions occupy context even when their bodies are not loaded; keep globs compact. Frontmatter must start on line 1, or Copilot CLI loads a scoped instruction unconditionally.

## 2. Agent justification — highest priority

**An agent earns its place only when it needs a genuinely distinct responsibility, authority boundary, toolset or isolated context. Otherwise, use an existing agent with an appropriate skill.**

Assess responsibility, authority, toolset, context isolation and overlap with existing agents/built-ins. One meaningful distinction can suffice; no agent should exist merely because it represents a named specialty. An extra agent has routing, context, coordination, latency and maintenance costs.

**Default:** a skill or improvement to an existing agent, not a new agent.

## 3. Execution and verification

- Execute authorised, low-risk work autonomously. Do not require ritualised approvals, planning or handoffs.
- Match investigation, review and verification to the actual risk. Preserve genuine security, correctness and independence needs.
- Do not weaken verification, hide unexpected failures or pretend unrun checks passed.
- Keep edits focused, preserve the working tree and other contributors' work, and clean up only resources owned by the task.
- No AI-generated attribution or co-author trailers without explicit request.

## 4. Role of each component

- **Standards:** recurring constraints, engineering conventions and safety baselines, compiled into harness-specific instructions or rules and loaded where applicable.
- **Skills:** task-specific expertise, reusable workflows and supporting resources, loaded when needed.
- **Agents:** meaningful separation of responsibility, authority, tools or context.

Do not use an agent for what a skill can safely accomplish. Do not use an
always-on standard for a specialised procedure best loaded on demand. Avoid
duplicating standards in agent bodies or skills. Maintain canonical agents in
`agents/<id>/AGENT.md`, standards in `standards/<id>/STANDARD.md` and Agent
Skills in `skills/<name>/SKILL.md`; generated harness paths are not source.

## 5. Authoring/decision discipline

- Preserve established decisions and existing useful behaviour; revise for a **demonstrable** gain, not for novelty.
- State real trade-offs and uncertainties. Verify changing platform features against the current official Copilot CLI specification.
- Prefer concise, complete, actionable guidance. Avoid boilerplate, contrived numeric limits, unnecessary process and future-proofing without a real requirement.
- Base proposals on the actual repository and existing files; never claim a user's local file was changed merely because a draft was provided.

**Decision test:** If removing a proposed rule or agent would not increase meaningful risk, lose a real convention, or weaken a necessary boundary, its ongoing context/maintenance cost is probably not justified.
