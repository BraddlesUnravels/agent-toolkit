---
name: repository-scaffolding
description: Establish or substantially update a runnable repository foundation with reproducible setup, working start/build commands, a meaningful smoke check and safe repeat execution.
---

# Repository scaffolding

1. Identify the target directory, existing files and conventions, required runtime, package manager, deployment target and initial entry point. Extend an existing foundation without replacing unrelated code, data or local configuration.
2. Create the smallest functional structure with committed toolchain and dependency declarations, a runnable entry point, usable setup/start/build/check commands where applicable, and safe example configuration.
3. Make smoke checks exercise an observable user or caller path. Do not count empty suites, no-op scripts or placeholder CI as verification.
4. From a clean disposable checkout using committed files, execute the documented first-run steps. Verify installation, start/build and an end-to-end smoke path as applicable; check that rerunning setup preserves local configuration and existing data.
5. Report prerequisites, exact commands and observed results, any unsupported environments and remaining manual setup.
