---
id: application-security
category: engineering
activation:
  kind: paths
  patterns:
    - '**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs,py,sql,sh,bash,zsh}'
---

# Application Security

Protect trust boundaries and sensitive data. Follow the repository's security architecture and apply these principles where relevant to the change.

- Authorise protected operations at trusted boundaries using verified identity and the specific action, resource, ownership, and tenant scope. Authentication or client-side checks alone are not sufficient.
- Preserve least-privilege access and existing database security policies. Deny access when authorisation cannot be established; never bypass controls for convenience.
- Validate untrusted input at the appropriate boundary. Use parameterised queries, safe process execution, and context-appropriate output escaping or sanitisation to prevent injection.
- Keep credentials, tokens, session data, privileged clients, and sensitive payloads out of client bundles, commits, fixtures, screenshots, logs, and public responses.
- Prevent errors from exposing internal or sensitive information. Preserve required security audit events; follow the separate error-handling and logging conventions for ordinary failures and operational logs.
- Verify affected security boundaries in proportion to risk, including denied access where relevant. Fix security regressions introduced by the change; report unrelated findings without expanding scope unless they present an immediate serious risk.