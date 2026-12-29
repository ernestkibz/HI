# S14 — Research Library, PDF Annotations, Anchoring

## Slice 1 — RIS and CSL JSON exchange

**Status:** S14 in progress; RS-1 and RS-3 remain PARTIAL.

The Research reference library now imports BibTeX, RIS and CSL JSON. The import
picker chooses the parser by file extension. Workspace `.bib` and `.ris` files
are still collected when no saved library exists.

Exports are available from the library toolbar as `references.bib`,
`references.ris` and `references.csl.json`. In the Tauri app the selected file
is copied to `exports/` and saved through the system save dialog; in the browser
it is downloaded directly. The reference JSON remains the HI library store.

`app/src/lib/references.ts` contains the HI-owned RIS and CSL JSON readers and
writers. It maps journal articles, books, book chapters, conference papers,
theses and reports across the formats, including authors, year, journal/container,
volume, pages, DOI, URL and abstract. CSL JSON entries without a title are
skipped, and malformed JSON is rejected.

### Verification

- `app/tests/references.test.ts` covers RIS field mapping, RIS export round-trip,
  CSL author/date mapping, malformed CSL and entries without titles.
- Full suite: 253 tests passed.
- TypeScript check and production build passed.

### Remaining S14 work

- BibLaTeX extended fields, EndNote, MEDLINE/NBIB, MARC and MARCXML imports.
- Identifier lookup and duplicate merge UX; manual duplicate resolution.
- Collections, tags, saved searches, full-text attachment search and PDF
  annotation re-anchoring/XFDF exchange.
