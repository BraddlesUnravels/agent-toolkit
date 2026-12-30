import { build, type BuildOptions } from "esbuild";

const BANNER = `// GENERATED FILE - DO NOT EDIT.
// Built from src/ by \`npm run build\`; verified in CI with \`npm run build:check\`.
// Standalone: bundles every dependency and imports only node: built-ins.
`;

export const buildOptions: BuildOptions = {
  entryPoints: ["src/main.ts"],
  outfile: "scripts/install.mjs",
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node24",
  legalComments: "inline",
  banner: { js: BANNER },
  charset: "utf8",
  logLevel: "warning",
};

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const outfile = process.argv[2];
  await build(outfile ? { ...buildOptions, outfile } : buildOptions);
}
