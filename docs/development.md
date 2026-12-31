# Development

The installer is written in strict TypeScript under `src/` and bundled into the
committed, standalone `scripts/install.mjs`.

```sh
npm ci
npm run build   # regenerate scripts/install.mjs after changing src/
npm run check
node --test tests/cross-harness-smoke.test.mjs
node scripts/install.mjs --version
shasum -a 256 scripts/install.mjs  # macOS
sha256sum scripts/install.mjs      # Linux
```

- Relative imports are extensionless; ESLint runs typed `typescript-eslint`
  strict rules.
- Prettier formats toolchain code only (`src/`, `tests/`, configs). Canonical
  agents, standards, skills and docs are never reformatted.
- Run `npm run typecheck`, `npm run lint`, `npm run format:check`,
  `npm run build:check`, and `npm test` as the full source and artifact gate.
  `npm run check` runs those commands in order.
- Never edit `scripts/install.mjs` by hand. Only `npm run build` produces the
  committed standalone artifact; CI rejects drift with `npm run build:check`.
- The standalone smoke test supplements, but does not replace, the full check.
- Before release acceptance, an independent reviewer must inspect the exact
  candidate revision in a separate context. The author must not approve their
  own changes. Record the verdict and any material re-review in the Stage 07
  verification record.
- Release evidence must include the installer version output and the actual
  `scripts/install.mjs` SHA-256 digest. The version/tag and release publication
  are owner-controlled actions.
- Run repository checks explicitly; no Husky hook is part of the release gate.

## Node support policy

The installer artifact and development toolchain require Node.js 24 LTS or
newer (`>=24`). CI exercises the committed standalone artifact on Node 24.
Raising this minimum again requires an explicit support-policy decision and
coordinated documentation, CI and artifact-target updates.
