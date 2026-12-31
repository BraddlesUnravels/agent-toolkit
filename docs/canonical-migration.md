# Stage 01 canonical migration

Historical baseline: `6bfdbadcd5d7b4e0e59ff843f9ba529d1ca2c1e3`.

The baseline contained three Copilot-native agent files, 15 Copilot-native
instructions and six Agent Skills. Stage 01 moves source ownership to canonical
directories without changing the generated Copilot bytes. The Copilot
destination paths and ownership manifest version remain unchanged.

## Agents

| Legacy source | Canonical source | Copilot output | SHA-256 |
| --- | --- | --- | --- |
| `agents/appsec-engineer.agent.md` | `agents/appsec-engineer/AGENT.md` | `agents/appsec-engineer.agent.md` | `2ca8078082322575aa92efd4f895466ad9c13269aaac85078f31ae87bf593499` |
| `agents/coordinator.agent.md` | `agents/coordinator/AGENT.md` | `agents/coordinator.agent.md` | `71e2eced3583599faddc6cdeabdab7eba388fa60704b471cc7a54664cd5e29ec` |
| `agents/independent-reviewer.agent.md` | `agents/independent-reviewer/AGENT.md` | `agents/independent-reviewer.agent.md` | `c231506c440dbd4e6558de7f513caffa28ee3e3f93dc65b9daf856ef1b82d3ed` |

## Standards

The optional category controls only the legacy Copilot output directory.

| Legacy source | Canonical source | Copilot output | SHA-256 |
| --- | --- | --- | --- |
| `instructions/core/agent-operations.instructions.md` | `standards/agent-operations/STANDARD.md` | `instructions/core/agent-operations.instructions.md` | `1eb8b39df59f0e1593d2211607b6feeddd156ea27c0dcd67989f13a450a378fc` |
| `instructions/core/implementation-readability.instructions.md` | `standards/implementation-readability/STANDARD.md` | `instructions/core/implementation-readability.instructions.md` | `a61643564b0db51ef3b514c7b06ce356f67dc12071b6457c8aa2b09b1b01f6d3` |
| `instructions/core/review-verification.instructions.md` | `standards/review-verification/STANDARD.md` | `instructions/core/review-verification.instructions.md` | `d1f95d44b9bb4950289b461e6d3d095be519a9d92e75adc9f3a0bcaf6b6e7ed7` |
| `instructions/core/test-design.instructions.md` | `standards/test-design/STANDARD.md` | `instructions/core/test-design.instructions.md` | `19fe30006739410f0c59ff1664da217881eed50700d59f5d107827d2cd58a38b` |
| `instructions/engineering/api-contracts.instructions.md` | `standards/api-contracts/STANDARD.md` | `instructions/engineering/api-contracts.instructions.md` | `0879a1680b62c68705f52b11c312cd4c9121cc5799193ff18405b72bd03aabcc` |
| `instructions/engineering/application-security.instructions.md` | `standards/application-security/STANDARD.md` | `instructions/engineering/application-security.instructions.md` | `9c803d10e4f59446678ab266968ac9d21a9d36caad01da09e1531ddd3105bb6b` |
| `instructions/engineering/async-reliability.instructions.md` | `standards/async-reliability/STANDARD.md` | `instructions/engineering/async-reliability.instructions.md` | `e719fcde19e72258731451ec86acf197a6865cde47785f3d6321b67084cbe085` |
| `instructions/engineering/database-persistence.instructions.md` | `standards/database-persistence/STANDARD.md` | `instructions/engineering/database-persistence.instructions.md` | `18a107c98322c8dbb97c835ae525f6da711603a09e56dd3729173a200ea199b2` |
| `instructions/engineering/dependency-ci-security.instructions.md` | `standards/dependency-ci-security/STANDARD.md` | `instructions/engineering/dependency-ci-security.instructions.md` | `10f1b480a5517e88fe76bb3a46e1c2468eae07e152ac8e593f5354e8f16a7774` |
| `instructions/engineering/deployment-runtime.instructions.md` | `standards/deployment-runtime/STANDARD.md` | `instructions/engineering/deployment-runtime.instructions.md` | `b26128c2b897abee4f57e3bc3b07bb92a3748f1dba3729f65233c31c63ca5e9c` |
| `instructions/engineering/error-handling-logging.instructions.md` | `standards/error-handling-logging/STANDARD.md` | `instructions/engineering/error-handling-logging.instructions.md` | `57faf8fffca0bc2b3ae438ae4eb8651555f2870fa98422eaebbfcc9c5a31341c` |
| `instructions/engineering/runtime-configuration.instructions.md` | `standards/runtime-configuration/STANDARD.md` | `instructions/engineering/runtime-configuration.instructions.md` | `e35d57d3fe98b9ea99dcb5c5bd0dcefefeb195c1b2217e3400c1159168df8fb2` |
| `instructions/languages-and-frameworks/optional-values.instructions.md` | `standards/optional-values/STANDARD.md` | `instructions/languages-and-frameworks/optional-values.instructions.md` | `37818e7a3e2518be0d4d5e9710404b980aa2005282ef689bbdb88e2752e113da` |
| `instructions/languages-and-frameworks/typescript.instructions.md` | `standards/typescript/STANDARD.md` | `instructions/languages-and-frameworks/typescript.instructions.md` | `fb7a5790dc05bd53537a6207e211795fc5c2b944f12ec4f0d70e07434e8ee41c` |
| `instructions/languages-and-frameworks/ui-state-accessibility.instructions.md` | `standards/ui-state-accessibility/STANDARD.md` | `instructions/languages-and-frameworks/ui-state-accessibility.instructions.md` | `6489a70782eb5f507cb0c9af4c4c6936914858370f6a382710ef368e7f613d90` |

## Skills

The six skills stay at their existing canonical locations and are byte-identical.

| Canonical source and Copilot output | SHA-256 |
| --- | --- |
| `skills/architecture-readiness/SKILL.md` | `53b1fb4d80ef49ddfe0b604c4098f3ef1e7ef057022dfd978314b45d0e8a4afe` |
| `skills/azure-infrastructure/SKILL.md` | `0a7feb75856d60ca048b41f6d71510c9d33ce450e5954fa49d8bf4c87e92f957` |
| `skills/database-change/SKILL.md` | `0dc84d4740a7c6f6029bf4bf79469e1942c8aa746e43aaad3418a810fccef032` |
| `skills/engineering-investigation/SKILL.md` | `e2ef38c50565982ce70fd6dd2a6e6384cbfc6d4118d348c1345ddfdf508f0504` |
| `skills/repository-scaffolding/SKILL.md` | `136743bd2c1e34290db3a30736b5d33e637b4a2750a2b41bb508d302cd478336` |
| `skills/ssr-response-verification/SKILL.md` | `41c940962411328b0b54d82d6e5acb9d6512756b2b529bb892f3a50bb1452b41` |

## Compatibility result

- Inventory: 3 agents, 15 standards, 6 skills.
- Output comparison: all 24 native files are byte-identical to the historical
  baseline; no ownership hashes change.
- Manifest: version 1, the same paths and SHA-256 fields.
- Journal, conflict handling, user/project roots, symlink rules and CLI modes:
  preserved.
- Single-file distribution: `scripts/install.mjs` remains standalone and embeds
  the compiler and first adapter.
- Deviation: none in the generated Copilot bytes. The canonical source paths and
  metadata necessarily differ from the old Copilot-owned YAML.

Executable evidence is in `tests/compiler.test.mjs` and
`tests/installation.test.mjs`.

## Stage 02 handoff (historical)

The handoff below applied at the Stage 01 revision
`6bfdbadcd5d7b4e0e59ff843f9ba529d1ca2c1e3`: a later renderer should use the
same `ToolkitIR v1` compiler, canonical source paths and trusted lifecycle
without importing executable adapter code from a selected source archive.

At Stage 07 base
`1f401005e1bc40e1e8bd461664cfaa7e24bfc3e0`, that handoff is implemented.
The fixed registry renders Copilot CLI, Claude Code and OpenAI Codex outputs;
all three use the shared lifecycle. Copilot runtime discovery and activation
were observed on Copilot CLI 1.0.129. Claude Code and Codex runtime discovery
and activation remain unverified.

The historical Stage 01 limits still distinguish what filesystem and runtime
evidence proves:

- installation, ownership, rendering and Copilot CLI 1.0.129 observations do
  not prove model compliance or deterministic agent/skill selection;
- each harness-specific matcher documents and tests its own deviations; and
- runtime treatment of supporting resource files must be demonstrated by that
  harness rather than inferred from successful byte installation.
