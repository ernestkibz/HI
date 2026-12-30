# ADR-0003 — Original HI-authored CAD kernels, viewport, and DXF/DWG codecs

- **Status:** Accepted (owner-locked)
- **Date:** 2026-12-30
- **Source:** §B.6, §I.4 (OWN-003, OWN-004), §S13

## Context

Hi CAD must support full 2D and 3D capability. DXF read/write is required from
the initial release. DWG read/write is part of intended scope. The owner has
locked Hi CAD implementation to original HI-authored code.

## Decision

- Implement HI's own 2D geometry kernel, 3D geometry/solid-modelling kernel,
  modelling/editing tools, viewport/rendering path, and DXF and DWG codecs.
- Do not integrate third-party CAD engines, geometry kernels, CAD libraries,
  SDKs, parsers, writers, converters, or copy CAD-application source (including
  ODA, Open CASCADE/OCCT, FreeCAD, LibreCAD, BricsCAD, or AutoCAD code).
- Public specifications, published mathematics, and standards may inform an
  independent implementation. They are not permission to copy code.
- Existing CAD applications and format tools may be used only as black-box
  behavioural and compatibility test oracles.
- A lawful technical path for independently authored DWG must be investigated
  (spike S13). If blocked, report the exact specification/compatibility/legal
  constraint; do not silently substitute a licensed SDK or drop DWG.

## Consequences

- No DXF/DWG compatibility claim is made until the HI-owned codec passes its
  conformance matrix and fixtures.
- The architecture and early PCG slices include 3D; 3D is not deferred out of
  the product scope.
- Engineering work is larger and must be staged against verified tests.
