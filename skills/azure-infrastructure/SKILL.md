---
name: azure-infrastructure
description: Inspect, troubleshoot, map and safely change Azure resources or infrastructure-as-code using the Azure CLI and existing deployment tooling; use for Azure subscriptions, resource architecture, identity, networking, deployments and operational verification.
---

# Azure infrastructure

Establish the intended Azure tenant, subscription, resource group(s), environment and requested outcome. Inspect the active account context and use explicit subscription and resource identifiers in commands; never assume the default subscription is the target. Use read-only discovery to establish current state before making changes.

For architecture mapping, inventory the selected scope and trace relationships through resource properties, IDs and configuration rather than naming conventions. Distinguish verified connections from inferred or inaccessible ones. Use the `azure-resource-visualizer` skill when available for detailed maps; otherwise produce a concise labelled Mermaid diagram supported by the inventory.

For configuration or deployment changes, follow the repository's existing Bicep, Terraform, ARM or CLI workflow. Inspect the proposed change with supported plan/what-if/diff mechanisms where available; assess affected dependencies, access, networking, availability, costs and rollback. Do not treat plan output as a guarantee of runtime impact.

Execute authorised low-risk operations within the agreed scope. Obtain explicit approval for destructive or difficult-to-reverse actions, production-impacting changes, privilege or public-exposure changes, and material cost increases. Do not broaden resource scope to make a command succeed. Protect credentials and avoid displaying tokens or secret values.

Verify the resulting resource state and relevant service behaviour using the actual Azure control plane or deployed endpoint. Report the target scope, changes or observations, decisive commands and outcomes, unresolved access/inventory gaps and recovery considerations where material.
