export type ComponentKind = "agent" | "standard" | "skill";
export type Capability =
  "read" | "search" | "edit" | "execute" | "delegate" | "web";

export interface ToolkitResource {
  path: string;
  bytes: Buffer;
  sha256: string;
}

export interface ToolkitProvenance {
  path: string;
  sha256: string;
}

export interface ToolkitAgent {
  id: string;
  name: string;
  description: string;
  invocation: { automatic: boolean; explicit: boolean };
  tools:
    { mode: "inherit" } | { mode: "allowlist"; capabilities: Capability[] };
  instructions: { inherit: boolean };
  body: Buffer;
  resources: ToolkitResource[];
  source: ToolkitProvenance;
}

export interface ToolkitStandard {
  id: string;
  category: string | undefined;
  activation: { kind: "global" } | { kind: "paths"; patterns: string[] };
  body: Buffer;
  resources: ToolkitResource[];
  source: ToolkitProvenance;
}

export interface ToolkitSkill {
  name: string;
  description: string;
  metadata: Record<string, unknown>;
  principal: Buffer;
  body: Buffer;
  resources: ToolkitResource[];
  source: ToolkitProvenance;
}

export interface ToolkitIR {
  version: 1;
  source: { revision: string };
  agents: ToolkitAgent[];
  standards: ToolkitStandard[];
  skills: ToolkitSkill[];
}

export type CompatibilityState =
  "native" | "translated" | "degraded" | "unsupported" | "unverified";
export type CompatibilityPhase = "render" | "discover" | "activate" | "enforce";
export type Acknowledgement = "not-required" | "permitted" | "forbidden";
export type ComponentRef = { kind: ComponentKind; id: string };

export interface ActivationRequirement {
  component: ComponentRef;
  requirement: "discovery" | "activation" | "enforcement";
  detail: string;
}

export interface CompatibilityCoverage {
  component: ComponentRef;
  features: Array<{
    feature: string;
    phase: CompatibilityPhase;
    required: boolean;
    acknowledgement: Acknowledgement;
  }>;
}

export interface CompatibilityDiagnostic {
  component: ComponentRef;
  feature: string;
  state: CompatibilityState;
  phase: CompatibilityPhase;
  required: boolean;
  acknowledgement: Acknowledgement;
  detail: string;
}

export interface RenderTarget {
  id: string;
  root: string;
  allowedPaths: string[];
  files: Map<string, Buffer>;
  resources: Set<string>;
  protectedPaths?: string[];
  identityClaims?: Array<{
    directory: string;
    field: string;
    extensions: string[];
    values: string[];
    format?: "frontmatter" | "toml";
  }>;
}

export interface TargetLocation {
  id: string;
  root: string;
  allowedPaths: readonly string[];
  protectedPaths?: readonly string[];
}

export interface RenderResult {
  harness: string;
  targets: RenderTarget[];
  coverage: CompatibilityCoverage[];
  activationRequirements: ActivationRequirement[];
  compatibility: CompatibilityDiagnostic[];
  // Copilot-only convenience fields retained for existing callers.
  files?: Map<string, Buffer>;
  diagnostics?: string[];
}

export interface RenderContext {
  harness?: string;
  root?: string;
  targetId?: string;
  targetLocations?: TargetLocation[];
  sourceRevision?: string;
  allowedPaths?: string[];
  protectedPaths?: string[];
}

export interface CanonicalSource {
  files: Map<string, Buffer>;
  revision: string;
  commit?: string | null;
}

export interface ManifestSource {
  kind: "github" | "local";
  repository?: string;
  ref?: string;
  commit: string | null;
  installer: string;
}

export interface PendingOperation {
  action: "write" | "delete";
  path: string;
  before: string | null;
  after: string | null;
}

export interface OwnershipManifest {
  version: 1;
  files: Record<string, string>;
  pending: PendingOperation | null;
  source?: ManifestSource;
}

export interface PlannedAction extends PendingOperation {
  bytes?: Buffer;
}

export interface TargetPlan {
  actions: PlannedAction[];
  conflicts: string[];
}

export interface TargetState {
  target: RenderTarget;
  manifest: OwnershipManifest;
}

export type LifecycleCommand = "install" | "status" | "verify" | "uninstall";

export interface RootRequest {
  scope: "user" | "project";
  repo?: string | undefined;
  env: Record<string, string | undefined>;
  homeDirectory: string;
}

export interface HarnessAdapter {
  id: string;
  allowedPaths: readonly string[];
  locateTargets(request: RootRequest): Array<{
    id: string;
    root: string;
    allowedPaths: readonly string[];
    protectedPaths?: readonly string[];
    requiredDirectory?: string;
    conflictingRoots?: string[];
  }>;
  render(ir: ToolkitIR, context?: RenderContext): RenderResult;
}

export interface VerifiedFile {
  path: string;
  status: string;
}

export interface TargetReport {
  id: string;
  root: string;
  pending?: PendingOperation | null;
  files?: VerifiedFile[];
  ok?: boolean;
  actions?: PlannedAction[];
  conflicts?: string[];
  source?: ManifestSource | null;
}

export interface LifecycleReport {
  harness: string;
  targets: TargetReport[];
  actions: Array<PlannedAction & { target: string }>;
  conflicts: Array<{ target: string; message: string }>;
  ok?: boolean;
}

export interface LifecycleOptions {
  dryRun?: boolean;
  acceptDegraded?: boolean;
  provenance?: ManifestSource;
}

export interface CliOptions {
  command: LifecycleCommand;
  dryRun: boolean;
  harness: string;
  acceptDegraded: boolean;
  scope: "user" | "project";
  repo?: string | undefined;
  github?: string | undefined;
  ref?: string | undefined;
}
