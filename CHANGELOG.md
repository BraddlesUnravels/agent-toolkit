# Changelog

## 1.0.0

First stable release. The toolkit installs for GitHub Copilot CLI, Claude Code and OpenAI Codex.

### Highlights

- Claude Code adapter: agents, skills and standards rendered to native `.claude/` locations.
- Codex adapter: agents as `.toml`, skills under `.agents/skills`, and standards as owned reference files with a generated `INDEX.md`. Requires `--accept-degraded`.
- Installer: `--harness copilot|claude-code|codex`, user and project scope, previews, `status`/`verify`, managed uninstall and one ownership manifest per physical root.
- Rewritten README, installation guide, activation matrix and per-harness adapter docs.

### Breaking changes

- `--harness claude-code` and `--harness codex` no longer fail closed.
- Adapter render-result contracts changed.

### Notes

- The default harness remains `copilot`; harnesses are never targeted implicitly.
- The installer never creates or edits `AGENTS.md` or `CLAUDE.md`.
