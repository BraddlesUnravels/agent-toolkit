---
id: runtime-configuration
category: engineering
activation:
  kind: paths
  patterns:
    - '**/{config,configuration}/**'
    - '**/{config,settings}.{ts,js,py}'
    - '**/env.{ts,js}'
    - '**/.env.{example,sample,template}'
    - '**/application*.{yml,yaml}'
    - '**/appsettings*.json'
---

# Runtime Configuration

Keep runtime configuration explicit, validated, and consistent across environments.

- Validate required configuration before dependent operations begin. Fail clearly on missing, malformed, or unsupported values rather than silently applying unsafe defaults.
- Define configuration names, types, and intentional defaults in an authoritative location. Avoid scattered environment-variable reads and inconsistent interpretation across modules.
- Distinguish build-time from runtime configuration and client-exposed from server-only values. Follow the repository's security conventions for sensitive configuration.
- When configuration requirements change, update affected consumers, deployment definitions, and safe example files. Do not rely on undocumented environment-specific assumptions.