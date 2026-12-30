export const CANONICAL_ROOTS = ["agents", "standards", "skills"];

export function wantedSource(name: string) {
  return CANONICAL_ROOTS.includes(name.split("/")[0]);
}

export const COMPONENT_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const CAPABILITIES = new Set([
  "read",
  "search",
  "edit",
  "execute",
  "delegate",
  "web",
]);

export const SKILL_METADATA_KEYS = new Set([
  "name",
  "description",
  "license",
  "compatibility",
  "metadata",
  "allowed-tools",
]);

/**
 * @typedef {{ path: string, bytes: Buffer, sha256: string }} ToolkitResource
 * @typedef {{ path: string, sha256: string }} ToolkitProvenance
 * @typedef {{
 *   id: string,
 *   name: string,
 *   description: string,
 *   invocation: { automatic: boolean, explicit: boolean },
 *   tools: { mode: "inherit" } | { mode: "allowlist", capabilities: string[] },
 *   instructions: { inherit: boolean },
 *   body: Buffer,
 *   resources: ToolkitResource[],
 *   source: ToolkitProvenance
 * }} ToolkitAgent
 * @typedef {{
 *   id: string,
 *   category: string | undefined,
 *   activation:
 *     | { kind: "global" }
 *     | { kind: "paths", patterns: string[] },
 *   body: Buffer,
 *   resources: ToolkitResource[],
 *   source: ToolkitProvenance
 * }} ToolkitStandard
 * @typedef {{
 *   name: string,
 *   description: string,
 *   metadata: Record<string, unknown>,
 *   principal: Buffer,
 *   body: Buffer,
 *   resources: ToolkitResource[],
 *   source: ToolkitProvenance
 * }} ToolkitSkill
 * @typedef {{
 *   version: 1,
 *   source: { revision: string },
 *   agents: ToolkitAgent[],
 *   standards: ToolkitStandard[],
 *   skills: ToolkitSkill[]
 * }} ToolkitIR
 * @typedef {{
 *   component: { kind: "agent" | "standard" | "skill", id: string },
 *   requirement: "discovery" | "activation" | "enforcement",
 *   detail: string
 * }} ActivationRequirement
 * @typedef {{
 *   component: { kind: "agent" | "standard" | "skill", id: string },
 *   features: Array<{
 *     feature: string,
 *     phase: "render" | "discover" | "activate" | "enforce",
 *     required: boolean,
 *     acknowledgement: "not-required" | "permitted" | "forbidden"
 *   }>
 * }} CompatibilityCoverage
 * @typedef {{
 *   component: { kind: "agent" | "standard" | "skill", id: string },
 *   feature: string,
 *   state: "native" | "translated" | "degraded" | "unsupported" | "unverified",
 *   phase: "render" | "discover" | "activate" | "enforce",
 *   required: boolean,
 *   acknowledgement: "not-required" | "permitted" | "forbidden",
 *   detail: string
 * }} CompatibilityDiagnostic
 * @typedef {{
 *   id: string,
 *   root: string,
 *   allowedPaths: string[],
 *   files: Map<string, Buffer>,
 *   resources: Set<string>,
 *   protectedPaths?: string[]
 * }} RenderTarget
 * @typedef {{
 *   harness: string,
 *   targets: RenderTarget[],
 *   coverage: CompatibilityCoverage[],
 *   activationRequirements: ActivationRequirement[],
 *   compatibility: CompatibilityDiagnostic[]
 * }} RenderResult
 */
