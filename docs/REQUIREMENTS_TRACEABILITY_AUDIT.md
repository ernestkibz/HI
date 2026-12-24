# HI Requirements-to-Capabilities Traceability Audit

**Status:** Audit record for the specification baseline.  
**Owner:** HI lead engineering agent.  
**Scope:** Cross-reference integrity between `requirements.md` and `FEATURE_INVENTORY.md`, and correctness of the corrected capability mappings.  
**Acceptance criteria:** `docs/DOCUMENT_SCOPE_AND_OWNERSHIP.md`.

## Method

`python scripts/verify_specs.py` was executed from the repository root,
re-run after the corrective documentation pass on this branch. The script
checks:

1. Requirement numbers and criterion numbers are unique.
2. Inventory IDs are unique and cover the declared ranges:
   OF-1..35, CD-1..15, DS-1..19, AR-1..16, RS-1..12, CL-1..14, SI-1..12,
   IC-1..5, GTR-01..25. The ID regex accepts one- or two-digit numeric IDs
   (`\d{1,2}`), so references such as OF-1 and GTR-12 are both checked.
3. Every capability ID referenced in `requirements.md` and the inventory
   exists in `FEATURE_INVENTORY.md`.
4. Every one of the 128 inventory capability sections is parsed and checked
   for a Backend / Processing field and an Acceptance Test field. The 25 GTR
   table rows are validated separately as a registry with all required fields,
   and GTR-12's source column is parsed to confirm its DS-19 mapping rather
   than string-matching the whole row.
5. Coverage is checked in both directions: requirement references plus
   prefix-consistent `X-1 through Y` range clauses (mixed-prefix and inverted
   ranges are rejected) must jointly cover every non-withdrawn inventory
   capability and every GTR registry row, and each withdrawn tombstone section
   must carry the `[WITHDRAWN]` backend tag.
6. Every inventory capability carrying `[LIMITATION]` appears in
   `docs/LIMITATIONS_AND_UNRESOLVED_DECISIONS.md`.
7. No `[LIB]` or `[ENGINE]` tag in the inventory names a prohibited
   reference-project library or engine, and removed embedded-editor phrases
   are absent.
8. The duplicate Requirement 3.4 is resolved.

## Verification result

Command:

```text
python scripts/verify_specs.py
```

Output:

```text
Inventory IDs found: 153 (128 capability sections + 25 GTR rows)
Capability sections checked: 128
GTR registry rows checked: 25
Inventory capabilities with [LIMITATION]: 57
Limitations register capability refs: 62
Requirements criterion lines: 277
Requirement ID references checked: 96
Requirement range clauses checked: 24
Requirement coverage check: 153 distinct capability/GTR IDs covered
Inventory capability sections covered: 122 non-withdrawn of 128
Withdrawn tombstones checked: 6 (AR-13, CD-15, DS-17, DS-18, OF-35, RS-12)
ALL STRUCTURAL CHECKS PASSED
```

Exit code: 0.

The previous `\d{2}` ID regex missed one-digit identifiers and reported only
48 distinct requirement references. The corrected `\d{1,2}` regex now checks 96 distinct requirement ID
references and 24 `X-1 through Y` range clauses. All 128 capability sections
are checked for backend and acceptance fields; the GTR registry is checked
separately as 25 table rows with a parsed GTR-12 → DS-19 mapping; all 57
inventory capabilities with a `[LIMITATION]` tag are represented in the
limitations register; and the new bidirectional coverage check confirms that
every non-withdrawn capability (122 of 128 sections) and all 25 GTR rows are
covered by explicit requirement references or range clauses, with all six
withdrawn tombstones (AR-13, CD-15, DS-17, DS-18, OF-35, RS-12) carrying the
`[WITHDRAWN]` backend tag. The criterion detector now matches any `N.N ` line,
not only lines starting with THE/WHEN/IF/WHERE/WHILE, so consolidated and
explanatory criteria (37.1–37.4, 36.4, and similar) are counted and checked
for duplicate IDs.

The script is a structural text check. It does not run application code and
does not prove product correctness. Actual prototype dependencies were
inspected from `app/package.json`, `app/package-lock.json`,
`app/src-tauri/Cargo.toml`, `app/src-tauri/Cargo.lock`, and `app/engines/*.py`
and are recorded separately in `THIRD_PARTY_NOTICES.md` Section 2. The
prototype is non-compliant and is not approved.

## Corrected capability mappings

The following wrong references in the previous requirements were identified
and corrected in `requirements.md`:

| Requirement | Old reference | Corrected reference |
| --- | --- | --- |
| 7.11 | (absent) | New criterion: durable write-ahead intent/outbox no-untracked-data invariant |
| 25.1 | OF-1..29, CD-1..12, DS-1..16, AR-1..12, RS-1..11, CL-1..11 | OF-1..35, CD-1..15, DS-1..19, AR-1..16, RS-1..12, CL-1..14, SI-1..12, IC-1..5, GTR-01..25 |
| 26.1 | OF-1 through OF-9 | OF-1 through OF-10; OF-35 is a withdrawn tombstone |
| 26.6 | (absent) | New criterion: spelling, grammar, and autocorrect (OF-10) |
| 27.1 | OF-10..15, OF-25..26 | OF-11..17, OF-27..29 |
| 27.3 | OF-15 | OF-16 (pivot tables; OF-15 is charts) |
| 27.4 | OF-25, OF-26 | OF-27, OF-28, OF-29 |
| 28.1 | OF-16..19 | OF-18..21 |
| 28.2 | OF-21 | OF-23 (PDF annotation; OF-21 is presenter view) |
| 28.3 | OF-22 | OF-24 (PDF form filling; OF-22 is PDF viewing) |
| 28.5 | OF-27 | OF-30, OF-31 |
| 29.1 | CD-1 through CD-12 | CD-1 through CD-14; CD-15 is a withdrawn tombstone |
| 29.2 | CD-2 | CD-3 |
| 29.3 | CD-7 | CD-8 |
| 29.4 | CD-9 | CD-10 |
| 29.5 | CD-10 | CD-11 |
| 29.6 | CD-11 | CD-12 |
| 29.7 | (absent) | New criterion: read-only notebook display (CD-13) |
| 29.8 | (absent) | New criterion: optional Gitea connector as an external service link only (CD-14) |
| 30.1 | DS-1..16 | DS-1..16, DS-19; DS-17 and DS-18 are withdrawn tombstones, not optional-tool routes |
| 30.7 | AR-10 | AR-11 |
| 31.1 | AR-1..12 | AR-1..16 |
| 31.4 | AR-6 | AR-7 |
| 31.5 | AR-7 | AR-8 |
| 31.6 | AR-10 | AR-11 |
| 32.1 | RS-1..11 | RS-1..11; RS-12 is a withdrawn tombstone, not an optional-tool route |
| 33.1 | CL-1..11 | CL-1..14 |
| 34.1 | SI-1..10 | SI-1..12 |
| 34.5 | SI-8 rule engine | SI-8 HI rule engine + visual flow editor |
| 36.2 | animation frame accuracy CD-6; GPU filters DS-5 | animation frame accuracy DS-8; GPU filters DS-6 |
| GTR-12 | DS-14 | DS-19 |
| GTR-10 | AR-11 | AR-11 (consistent) |

## Added capabilities and traceability

| ID | Capability | Required by |
| --- | --- | --- |
| DS-19 | Shared design asset library | REQ 15.6, 20.4, 35.7 (GTR-12) |
| AR-14 | BIM coordination (clash detection, model comparison, issue tracking) | REQ 2.7, 16.8 |
| AR-15 | Parametric 3D modelling | REQ 2.7, 16.9 |
| AR-16 | Technical documentation (title blocks, sheets, revisions) | REQ 2.7, 16.10 |
| CL-13 | Medication interaction visibility | REQ 2.9, 18.9 |
| CL-14 | HI DICOM image viewer | REQ 2.9, 18.10 |
| SI-11 | Service lifecycle and logs | REQ 2.10, 19.8 |
| SI-12 | File provider configuration | REQ 2.10, 19.9 |
| IC-5 | Background task manager | REQ 4.8 |

Amended inventory items:

- OF-1 / 13.1: ODT loading required, not write-only; 13.4/OF-23 and RS-5: XFDF export.
- OF-28: query builder; RS-2: library full-text search; CD-8: memory inspection; DS-15: subdivision and lighting; CL-4: interaction visibility; SI-8: HI visual flow editor and optional Node-RED connector; AR-1: editable DXF import.

## Originality replacements traced to requirements

| Requirement | Former prohibited dependency | Replacement |
| --- | --- | --- |
| 14.1, 37.5, CD-1, CD-2, CD-4, RS-6 | Monaco | HI-owned editor component |
| 16.2, AR-5..AR-8 | IfcOpenShell | HI-owned ISO 10303-21 STEP parser/writer |
| 16.3, AR-9 | rhino3dm | HI-owned 3DM codec |
| OF-22, RS-4, 37.6, GTR-01 | PDF.js / pdfjs-dist | HI-owned PDF engine |
| Glossary DiagramAdapter, OF-25/26 | draw.io embedded webapp | HI diagram engine; `.drawio` import only |
| CL-1 | Synthea jar | HI clinical population simulation engine |
| RS-8 | Quarto CLI | HI document renderer |
| DS-15/DS-18 | Sculta CLI output | HI solid modeller (DS-15); DS-18 withdrawn — no external launch, invocation, or bundling |

## Service connector and handoff corrections

- OF-32 (ONLYOFFICE), OF-33 (Grist), and DS-16 (Penpot) are external-only
  service connectors. No embedded ONLYOFFICE, Grist, or Penpot editor or Folio
  WebView surface remains. Third-party service UI opens in the system browser,
  is labelled external, and no service conversion/rendering engine delivers an
  HI capability.
- Optional professional-application handoffs are withdrawn from the product
  interface and roadmap. OF-35 (LibreOffice), CD-15 (IntelliJ IDEA), DS-17
  (GIMP/Krita/Inkscape/Scribus), DS-18 (Sculta CLI), AR-13
  (LibreCAD/FreeCAD/Bonsai), and RS-12 (Zotero/JabRef) are retained only as
  `[WITHDRAWN]` traceability tombstones with no interface.
- Necessary developer toolchains (compilers, `.NET SDK`, Git, language
  servers, debug adapters, test frameworks) remain optional user tools under
  Requirement 3.7.

## Known gaps not closed by this audit

- Implementation tests were not run; this is a documentation baseline.
- The current prototype still contains the prohibited dependencies, embedded
  draw.io webapp, and sidecar/handoff launches, and is not migrated (Sprint
  S0).
- The exact `xlsx` version, DICOM transfer syntax scope, database encryption
  mechanism, key-recovery policy, and Argon2id crate version/parameter set
  remain open decisions in `docs/LIMITATIONS_AND_UNRESOLVED_DECISIONS.md`.
- Requirement 13–19 and 26–35 remain two views (surface requirements versus
  inventory-ID coverage). They are consolidated by the precedence map in
  `docs/DOCUMENT_SCOPE_AND_OWNERSHIP.md`; the IDs now agree.
- Recorded verifier blind spot: the script's existence checks cannot detect a
  requirement citing a wrong-but-existing capability ID (the pre-pass defects
  in 26.1, 27.3, 28.2, 28.3, and 29.1 were exactly this class and were fixed
  by inspection), and it reads only `requirements.md`,
  `FEATURE_INVENTORY.md`, and the limitations register, so contradictions
  among the other governing documents remain a human review responsibility.
  The new bidirectional coverage and withdrawn-tombstone checks narrow, but
  do not eliminate, this blind spot.

## Acceptance

This audit is accepted when the script exits 0, the mapping table matches the
files, and the independent reviewer accepts the result.
