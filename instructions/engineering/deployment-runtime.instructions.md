
---
applyTo: "**/Dockerfile,**/Dockerfile.*,**/compose.yml,**/compose.yaml,**/docker-compose*.yml,**/docker-compose*.yaml,**/k8s/**,**/kubernetes/**,**/helm/**,**/charts/**,**/deploy/**,**/deployment/**,**/infra/**,**/infrastructure/**,**/*.tf,**/*.bicep,**/serverless.yml,**/serverless.yaml,**/fly.toml,**/render.yaml,**/Procfile,**/.github/workflows/*deploy*.yml,**/.github/workflows/*deploy*.yaml,**/.github/workflows/*release*.yml,**/.github/workflows/*release*.yaml"
---

# Deployment and Runtime Lifecycle

Keep deployments compatible and recoverable, and handle application lifecycle transitions safely.

- Deploy identifiable, verified artefacts through the repository's release process. Avoid silently deploying a different build from the one validated.
- Preserve compatibility between overlapping application versions, configuration, stored data, and dependent services during non-atomic rollouts. Sequence incompatible changes safely.
- Respect the runtime lifecycle: complete required startup work before accepting traffic, distinguish readiness from liveness where supported, and stop or drain owned work during shutdown before releasing resources.
- For consequential changes, establish a practical rollback or forward-recovery path, especially where data or external side effects make reversal difficult.
