---
id: error-handling-logging
category: engineering
activation:
  kind: paths
  patterns:
    - '**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs,py,java}'
---

# Error Handling and Logging

Prefer error propagation and centralised logging over incidental log statements. Follow the repository's error types, response contracts, and logging infrastructure where defined.

- Log HTTP requests and responses through dedicated middleware, not individual handlers or services.
- Represent anticipated application failures with `AppError` (or the repository's equivalent), carrying an explicit response status and safe client-facing message. Treat unrecognised failures as HTTP 500 and return a generic message without internal details.
- Throw errors and let them reach the responsible top-level error handler. Catch locally only to recover, translate an error, add meaningful context, or release resources; avoid logging and rethrowing the same failure.
- Log unexpected errors once at the handling boundary with useful diagnostic context. Do not routinely error-log expected client failures. Preserve separately required security or audit events.
- Give background jobs, message consumers, and other non-HTTP entry points equivalent error boundaries, using their own failure and retry semantics.
- Keep business logic free of routine logging. Add a local log only when it captures an operationally important event unavailable at the boundary.
- Correlate request and error records where supported. Preserve underlying causes for diagnosis, and never expose secrets or sensitive data in logs or public errors.