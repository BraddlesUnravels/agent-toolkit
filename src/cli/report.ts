import type {
  CliOptions,
  LifecycleReport,
  ManifestSource,
  TargetReport,
} from "../contracts/types";

function sourceLine(source: ManifestSource) {
  if (source.kind === "local")
    return `Source: local checkout, installer ${source.installer}`;
  return (
    `Source: ${source.repository ?? "unknown"}@${source.ref ?? "unknown"} ` +
    `(commit ${source.commit ?? "unknown"}), installer ${source.installer}`
  );
}

function verifyReasons(target: TargetReport) {
  const reasons: string[] = [];
  const files = target.files ?? [];
  if (!files.length) reasons.push("no installation recorded");
  if (target.pending)
    reasons.push(`pending operation on ${target.pending.path}`);

  const missing = files.filter((file) => file.status === "MISSING").length;
  const modified = files.filter((file) => file.status === "MODIFIED").length;
  if (missing) reasons.push(`${missing} missing`);
  if (modified) reasons.push(`${modified} modified`);
  return reasons.join(", ");
}

/**
 * Command presentation only: turns a lifecycle report into output lines and
 * an exit code.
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
    const label = multipleTargets && target.id ? ` [${target.id}]` : "";
    out.push(`Target${label}: ${target.root}`);

    const files = target.files ?? [];
    if (inspecting && !files.length && !target.pending)
      out.push("No toolkit installation recorded");

    if (target.source) out.push(sourceLine(target.source));
    else if (inspecting && files.length)
      out.push(
        "Source: not recorded (installed by an earlier installer version)",
      );

    if (target.pending) out.push(`PENDING ${target.pending.path}`);

    for (const file of files) {
      out.push(`${file.status.padEnd(8)} ${file.path}`);
    }

    if (options.command === "verify" && !target.ok) {
      err.push(`Verify failed${label}: ${verifyReasons(target)}`);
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
