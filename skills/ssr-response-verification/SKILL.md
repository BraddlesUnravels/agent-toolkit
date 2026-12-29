---
name: ssr-response-verification
description: Verify server-rendered routes through the real HTTP response and browser hydration when status, redirects, caching, request isolation, streaming or first-load behaviour matters.
---

# Server-rendered response verification

1. Identify the framework/version, deployment adapter and original navigation path through proxy, request context, data loading, rendering and browser entry. Distinguish server-rendered, prerendered and client-only routes.
2. At the built application's network entry point, inspect the response **before browser JavaScript**: status, redirects, cookies and cache headers, metadata and initial body. Include affected error and redirect paths; a hydrated DOM does not prove server-response correctness.
3. For personalised or request-dependent routes, compare independent synthetic identities or contexts. Inspect HTML, serialised state and shared-cache behaviour for cross-request disclosure or incorrect reuse.
4. For streaming, determine when headers/status become committed and exercise relevant late failures or cancellation. For prerendered routes, verify freshness and invalidation assumptions where affected.
5. In a browser, verify hydration or resumability, the first interaction and subsequent client navigation. Compare initial and client-side behaviour, including locale- or time-dependent output where relevant.
6. Report the tested URL and environment, raw-response evidence, browser results and any unverified paths.
