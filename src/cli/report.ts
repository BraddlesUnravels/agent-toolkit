import type { CliOptions, LifecycleReport } from "../contracts/types";

/**
 * Command presentation only: turns a lifecycle report into output lines and
 * an exit code.
 *
 */
export function presentReport(
  options: Pick<CliOptions, "command" | "dryRun">,
  report: LifecycleReport,
): { out: string[]; err: string[]; exitCode: number } {
  const out: string[] = [];
  const err: string[] = [];
  const multipleTargets = report.targets.length > 1;
  const inspecting =
    options.command === "status" || options.command === "verify";

  for (const target of report.targets) {
    out.push(
      `Target${multipleTargets && target.id ? ` [${target.id}]` : ""}: ` +
        target.root,
    );

    if (target.pending) out.push(`PENDING ${target.pending.path}`);

    for (const file of target.files ?? []) {
      out.push(`${file.status.padEnd(8)} ${file.path}`);
    }
  }

  if (!inspecting) {
    for (const item of report.actions) {
      const verb =
        item.action === "delete" ? "REMOVE" : item.before ? "UPDATE" : "CREATE";
      out.push(
        `${verb} ${multipleTargets ? `[${item.target}] ` : ""}${item.path}`,
      );
    }

    for (const conflict of report.conflicts) {
      err.push(
        `CONFLICT ${multipleTargets ? `[${conflict.target}] ` : ""}` +
          conflict.message,
      );
    }

    out.push(
      `${report.actions.length} change(s), ` +
        `${report.conflicts.length} conflict(s)`,
    );
  }

  if (report.conflicts.length) return { out, err, exitCode: 1 };
  if (options.command === "verify" && !report.ok) {
    return { out, err, exitCode: 1 };
  }

  if (!options.dryRun && !inspecting) {
    out.push(
      `${options.command} complete ` +
        `(filesystem checks only; validate ${report.harness} discovery separately).`,
    );
  }

  return { out, err, exitCode: 0 };
}
