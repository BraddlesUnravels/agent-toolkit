import { readFileSync } from "node:fs";

import { build, type BuildOptions } from "esbuild";

const BANNER = `// GENERATED FILE - DO NOT EDIT.
// Built from src/ by \`npm run build\`; verified in CI with \`npm run build:check\`.
// Standalone: bundles every dependency and imports only node: built-ins.
`;
const packageValue = JSON.parse(
  readFileSync(new URL("package.json", import.meta.url), "utf8"),
) as { version?: unknown };
if (typeof packageValue.version !== "string")
  throw Error("package.json must contain a version");

export const buildOptions: BuildOptions = {
  entryPoints: ["src/main.ts"],
  outfile: "scripts/install.mjs",
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node24",
  legalComments: "inline",
  charset: "utf8",
  logLevel: "warning",
  banner: { js: BANNER },
  define: {
    __AGENT_TOOLKIT_VERSION__: JSON.stringify(packageValue.version),
  },
};

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const outfile = process.argv[2];
  await build(outfile ? { ...buildOptions, outfile } : buildOptions);
}
