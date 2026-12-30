---
id: async-reliability
category: engineering
activation:
  kind: paths
  patterns:
    - '**/*.{ts,tsx,js,jsx,mjs,py,java}'
---

# Asynchronous Operations and Reliability

Keep asynchronous work correct under concurrency, timeouts, cancellation, retries, and partial failure. Follow the repository's reliability and error-handling conventions.

- Prefer `async/await` for ordinary orchestration. Run independent operations concurrently only when ordering, shared state, and failure behaviour permit it; bound concurrency to downstream capacity.
- Set appropriate timeouts for external operations and propagate cancellation where supported. Release owned connections, streams, timers, and temporary resources on success, failure, and cancellation.
- Retry only failures that are reasonably transient, within a bounded attempt or time budget. Respect rate limits and retry guidance; use backoff and jitter when repeated attempts could overload a dependency. Avoid compounding retries across layers.
- Treat a timed-out write as an uncertain outcome, not proof of failure. Use idempotency, conditional operations, deduplication, or outcome reconciliation before retrying side effects; account for duplicate message delivery and partial completion where applicable.
- Preserve consistency when operations overlap or only partly succeed. Use the appropriate database or service guarantees for durable writes rather than assuming asynchronous execution is atomic.
- Verify material changes to retry, cancellation, concurrency, or failure handling by exercising relevant conditions and checking observable or durable outcomes. Measure meaningful performance changes against comparable workloads and preserve response semantics.
