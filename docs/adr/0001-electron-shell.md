# ADR-0001 — Electron desktop shell

- **Status:** Accepted (locked by the plan, §F.1)
- **Date:** 2026-12-30
- **Source:** `docs/plans/HI-COMPLETE-IMPLEMENTATION-BLUEPRINT.md` §F.1, §0

## Context

HI is currently a Vite + React/TypeScript web prototype. The product scope is a
suite of 11 professional desktop apps with a shared document/command core, local
processes (terminals, language servers, model runtimes), trusted filesystem access,
and deterministic rendering for canvas/vector/raster/CAD workspaces. The first
launch platform is Windows 10/11 x64, with macOS and Linux in longer-term scope.

## Decision

Use Electron with the existing React/TypeScript renderer, a Node main process, a
per-project document host, and worker processes. Tauri remains the named fallback
only if the shell's size/memory budgets fail and a Node-sidecar approach proves
unacceptable.

## Consequences

- The renderer is bundled Chromium, giving one rendering target for Monaco, canvas,
  WebGL/WebGPU, fonts, and PDF preview across platforms.
- Electron must be hardened explicitly: process isolation, sandboxing, CSP,
  validated IPC, and the security checklist in §F.9.
- Packaging, code signing/notarization, and auto-update are engineering/release
  work, not owner product decisions.
- Size, memory, and startup budgets are measured in spike S1 before broader work.

## Alternatives considered

- Tauri (+ Node sidecar): smaller footprint, but Rust host plus Node sidecar adds a
  second runtime and an IPC hop for the same Node service need.
- PWA: no trusted filesystem, terminal, solver, or model runtime integration.
- Qt/Flutter/.NET rewrite: discards the existing React codebase and skills.
- Cloud-only: violates offline use and sensitive-data requirements.
