# ADR-0004 — Selectable, extensible professional standards registry

- **Status:** Accepted (owner-locked)
- **Date:** 2026-12-30
- **Source:** §B.7, §C.5, §I.4 (OWN-005)

## Context

Professional workspaces must support the applicable standards for their disciplines
in different countries and regions. A single hardcoded regional standard would
narrow the product and become a permanent blocker.

## Decision

- Build an internal standards registry where standard packages are selectable,
  extensible, versioned, and project-aware.
- Project jurisdiction and discipline may propose defaults; the user can select
  any supported standard.
- Eurocode is neither exclusive nor the permanent first priority; AISC/ACI and
  other regional/discipline packages are peers in the registry.
- Each package must declare its scope, version, source references, and validation
  evidence before it is offered as certified.

## Consequences

- Standards packages are plugins with their own validation suites; certification
  scope is recorded in the capability register.
- Initial package selection and expert validation are engineering/roadmap work,
  not an owner decision.
