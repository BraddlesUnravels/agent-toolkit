import type {
  HarnessAdapter,
  RenderContext,
  RenderResult,
  ToolkitIR,
} from "../contracts/types";
import { claudeCodeAdapter } from "./claude-code/index";
import { copilotAdapter } from "./copilot/index";

const ADAPTERS = new Map<string, HarnessAdapter>([
  [claudeCodeAdapter.id, claudeCodeAdapter],
  [copilotAdapter.id, copilotAdapter],
]);

/**
 * Select a built-in adapter without a plugin or remote adapter loader. This
 * does not read the filesystem or compile canonical source.
 *
 * @param {string} [harness]
 */
export function resolveAdapter(harness = "copilot"): HarnessAdapter {
  const adapter = ADAPTERS.get(harness);

  if (!adapter) {
    throw Error(
      `Unsupported harness "${harness}"; implemented harnesses are ` +
        "copilot and claude-code",
    );
  }

  return adapter;
}

/**
 * Pure render dispatch.
 *
 * @param {import("../contracts/types").ToolkitIR} ir
 * @param {{
 *   harness?: string,
 *   root?: string,
 *   targetId?: string,
 *   sourceRevision?: string
 * }} [context]
 * @returns {import("../contracts/types").RenderResult}
 */
export function render(
  ir: ToolkitIR,
  context: RenderContext = {},
): RenderResult {
  return resolveAdapter(context.harness).render(ir, context);
}

/**
 * A render result with no files, used by commands that only need ownership
 * and journal state (status, verify, uninstall).
 *
 * @param {string} harness
 * @param {string} root
 * @returns {import("../contracts/types").RenderResult}
 */
export function emptyRenderResult(harness: string, root: string): RenderResult {
  const adapter = resolveAdapter(harness);

  return {
    harness: adapter.id,
    targets: [
      {
        id: adapter.id,
        root,
        allowedPaths: [...adapter.allowedPaths],
        files: new Map(),
        resources: new Set(),
        protectedPaths: [],
      },
    ],
    coverage: [],
    activationRequirements: [],
    compatibility: [],
  };
}
