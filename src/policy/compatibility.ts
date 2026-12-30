import { validateRenderResult } from "../contracts/render-result";
import type { RenderResult } from "../contracts/types";

export function assertCompatibilityPolicy(
  input: unknown,
  { acceptDegraded = false }: { acceptDegraded?: boolean } = {},
): RenderResult {
  const result = validateRenderResult(input);

  for (const report of result.compatibility) {
    if (report.state === "unsupported" && report.required) {
      throw Error(
        `Unsupported required semantic: ${report.component.kind} ` +
          `${report.component.id} / ${report.feature} / ${report.phase}`,
      );
    }

    if (report.state !== "degraded" || !report.required) continue;

    if (report.acknowledgement !== "permitted") {
      throw Error(
        `Degraded required semantic cannot be acknowledged: ` +
          `${report.component.kind} ${report.component.id} / ${report.feature}`,
      );
    }

    if (!acceptDegraded) {
      throw Error(
        `Degraded required semantics require --accept-degraded: ` +
          `${report.component.kind} ${report.component.id} / ${report.feature}`,
      );
    }
  }

  return result;
}
