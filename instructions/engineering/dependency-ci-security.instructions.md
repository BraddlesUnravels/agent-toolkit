
---
applyTo: "**/.github/workflows/*.yml,**/.github/workflows/*.yaml,**/.github/workflows/actions.lock,**/action.yml,**/action.yaml,**/.gitlab-ci.yml,**/.circleci/config.yml,**/package.json,**/package-lock.json,**/npm-shrinkwrap.json,**/pnpm-lock.yaml,**/yarn.lock,**/bun.lock,**/pyproject.toml,**/requirements*.txt,**/uv.lock,**/poetry.lock,**/Pipfile,**/Pipfile.lock,**/go.mod,**/go.sum,**/Cargo.toml,**/Cargo.lock,**/pom.xml,**/build.gradle,**/build.gradle.kts,**/Gemfile,**/Gemfile.lock,**/composer.json,**/composer.lock,**/Dockerfile,**/Dockerfile.*"
---

# Dependencies and CI Security

Keep dependency changes reproducible and CI execution least-privileged. Follow the repository's package manager, supported toolchain, and build conventions.

- Use the repository's package manager and lockfile. Use frozen or otherwise reproducible installation in CI where supported; generate lockfile updates with the package manager rather than editing them manually.
- Add or update dependencies for a concrete benefit. Consider maintenance, transitive dependencies, and security exposure; inspect manifest and lockfile diffs for unintended changes.
- Give workflows, jobs, and tokens only the permissions they require. Keep privileged credentials away from jobs that execute untrusted code, and prefer short-lived credentials where supported.
- Treat workflow inputs, pull-request metadata, checked-out contributions, and downloaded artefacts as untrusted. Pass values as data instead of interpolating them into shell commands; never run untrusted code in a privileged workflow context.
- Pin third-party GitHub Actions to verified full commit SHAs or use an existing supported workflow dependency lockfile. Pin reusable workflow calls to verified full commit SHAs, since action lockfiles do not cover them. Keep upstream releases identifiable.
