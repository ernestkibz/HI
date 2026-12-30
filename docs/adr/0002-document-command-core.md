# ADR-0002 — One document host and command path for humans and AI

- **Status:** Accepted — seed implementation in `src/core/documentHost.ts`
- **Date:** 2026-12-30
- **Source:** §0 (decisions 4, 13), §D.2.6, §F.4
- **Related:** OWN-010

## Context

The current workspaces each hold local mock state with no shared command path.
The HWP requires both human and AI participants to author the same native artifact
with serialized commits, base-revision checks, provenance, undo, and recovery.

## Decision

Every state mutation, for both participants, goes through a registered command on
a per-document `DocumentHost`:

- commands are typed with a name, risk class, reversibility, optional validate,
  and pure `apply`;
- commits are serialized and every commit advances the revision by one;
- a commit whose `baseRevision` is stale is refused (`StaleRevisionError`), never
  silently rebased over newer work;
- AI change sets can be staged as `ChangeProposal` records that have no effect
  until accepted;
- undo is a new journaled `history.undo` entry that restores the prior state and
  is refused when later changes exist.

## Consequences

- This seed service is not yet wired into the app shell, project storage, or
  persistence; those remain M1 work.
- Workspace state must migrate onto document hosts; prototype-local state is not
  a valid implementation path for shipped features.
- Undo of an older entry while newer commits exist is refused; selective revert
  is a later capability.

## Status note

No workspace feature is claimed to exist because of this ADR. Evidence is the unit
test suite `src/core/documentHost.test.ts`.
