# Development

The installer is written in strict TypeScript under `src/` and bundled into the
committed, standalone `scripts/install.mjs`.

```sh
npm ci
npm run check   # typecheck, lint, format:check, build:check, test
npm run build   # regenerate scripts/install.mjs after changing src/
```

- Relative imports are extensionless; ESLint runs typed `typescript-eslint`
  strict rules.
- Prettier formats toolchain code only (`src/`, `tests/`, configs). Canonical
  agents, standards, skills and docs are never reformatted.
- Never edit `scripts/install.mjs` by hand; CI rejects drift.

## Node support policy

The installer artifact and development toolchain require Node.js 24 LTS or
newer (`>=24`). CI exercises the committed standalone artifact on Node 24.
Raising this minimum again requires an explicit support-policy decision and
coordinated documentation, CI and artifact-target updates.
