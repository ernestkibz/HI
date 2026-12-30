# ADR-0006 — Clinical workspace initial scope

- **Status:** Accepted (owner-locked)
- **Date:** 2026-12-30
- **Source:** §B.12, §I.4 (OWN-006)

## Context

Hi Clinical currently presents mock patient charts, orders, and DICOM/PACS panels.
The owner has defined Clinical as a documentation, medical research, and
professional clinical-information workspace, not a certified EHR or hospital
management system.

## Decision

- Initial scope: professional clinical documentation, medical research, evidence
  analysis, and clinical information work.
- No certified EHR or hospital-management functionality; no clinical ordering or
  e-prescribing in the initial scope.
- The initial product is not designed around storing or processing identifiable
  patient records. No real-PHI workflow is part of the initial product.
- Privacy and security controls remain required for research material, documents,
  and any information users work with.
- Existing mock patient/order surfaces must not imply EHR or ordering capability;
  they are retired or explicitly marked as non-clinical prototypes.
- Any future patient-record scope requires a separate product decision and
  regulatory programme.

## Consequences

- Patient-chart, order, DICOM/PACS, and FHIR/SMART clinical connectivity are not
  part of the initial implementation.
- Privacy, encryption, audit, and egress controls are retained for documents and
  research material.
