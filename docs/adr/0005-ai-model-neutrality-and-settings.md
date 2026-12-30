# ADR-0005 — AI model neutrality, certification, and Settings-based configuration

- **Status:** Accepted (owner-locked)
- **Date:** 2026-12-30
- **Source:** §D.1, §D.3, §D.4, §I.4 (OWN-007, OWN-008, OWN-009)

## Context

HI must not depend on a single AI provider, model, or paid subscription, and must
not require centrally funded model or dataset purchasing. Technical model
plumbing should not dominate the everyday product experience.

## Decision

- Local Hugging Face models and cloud/API models have equal standing; users add
  their own models, endpoints, API keys, and access.
- Validate each model's licence/terms, compatibility, capabilities, hardware
  requirements, and security. Certify each added model only for the capabilities
  it demonstrably supports; no model is assumed to be able to use every tool.
- Support multiple models and explicit model collaboration/orchestration. The
  visual model-connection workflow appears only when two or more models are
  configured.
- Provider/model/capability/credential/orchestration configuration lives in
  **Settings**. The everyday experience shows HI's actual capabilities.
- Suggest Sketch is the primary/default AI experience. Autopilot is the second
  major AI experience and a genuine workflow execution system.

## Consequences

- Model gateways, capability certification, orchestration, and the Settings UI
  are M2 work; nothing above is implemented yet.
- No default or bundled paid provider is required to use HI.
- Model certification results are recorded per model and hardware class in the
  capability register.
