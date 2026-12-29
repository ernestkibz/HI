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
- Collections, tags, saved searches and full-text attachment search.

## Slice 3 — XFDF annotation exchange

**Status:** S14 in progress; RS-5 and RS-11 remain PARTIAL.

`app/src/lib/xfdf.ts` reads and writes XFDF (ISO 19444-1) annotation sets. Export
writes one `<text>` annotation per page note with the 0-based PDF page, the note
contents, the HI annotation id as `name` and — when the note is quote-anchored —
the anchor quote as `contents-richtext`. Import accepts text, highlight, underline,
strikeout, squiggly, square, circle and ink annotations, converts pages to HI's
1-based numbering, deduplicates annotation names per file and rejects documents
that are not XFDF.

The Research PDF annotation panel has **Import XFDF** and **Export XFDF** buttons.
Imported notes merge into the current `annotations.json` without overwriting an
existing id; conflicting ids get a timestamp suffix.

### Verification

- `app/tests/xfdf.test.ts`: export/import round-trip with escaped text, page
  conversion, name deduplication, malformed XML rejection and empty-note skipping.
- Full suite: 261 tests passed; TypeScript check passed.

## Slice 4 — Collections, tags and saved searches

**Status:** S14 in progress; RS-2 is now PARTIAL.

`app/src/lib/library-meta.ts` is the HI-owned library organisation model stored at
`library-meta.json` in the Research workspace: flat collections (create, rename,
delete, add/remove references), per-reference text tags, and saved searches that
restore a query, tag and collection filter. Untrusted JSON is bounded and
de-duplicated; collections and tags pointing at removed references are reported by
`orphanedMeta`.

The library toolbar gains collection and tag filters, a saved-search name box with
**Save search**, and clickable saved-search chips. The reference detail pane gains
tag editing and collection membership, and list rows show their tags.

### Verification

- `app/tests/library-meta.test.ts`: normalisation bounds, collection membership,
  tag uniqueness, field search, saved search validation and orphan reporting.
- Full suite: 268 tests passed; TypeScript check passed.
- `RS-2` manifest status moved from planned to partial.

## Slice 5 — Duplicate detection and merging

**Status:** RS-1 now records duplicate detection and merging; still PARTIAL.

`app/src/lib/reference-duplicates.ts` normalises DOIs (case, `doi:` and
`doi.org` resolver forms), normalises titles, and computes Levenshtein title
similarity. `findDuplicateGroups` unions references that share a DOI or that have
a ≥ 0.9 title similarity with a compatible author/year; `mergeReference` fills blank
fields without overwriting, and `mergeDuplicateGroup` keeps one primary and drops the
rest.

A **Duplicates (N)** button in the library toolbar lists each group with the reason
(`same DOI` or title percentage) and a **Merge into** action. Merging also moves
tags and collection membership to the primary reference.

### Verification

- `app/tests/reference-duplicates.test.ts`: DOI and title normalisation, DOI
  grouping, author/year-gated title grouping, field fill and whole-group merge.
- Full suite: 275 tests passed; TypeScript check passed.

## Slice 6 — Identifier resolution (DOI, arXiv)

**Status:** RS-1 remains PARTIAL.

`app/src/lib/reference-resolve.ts` classifies a typed identifier as a DOI or arXiv
id, builds the Crossref (`api.crossref.org/works/...`) and arXiv (`export.arxiv.org/api/query`)
URLs, parses the responses with HI-owned parsers (`parseCrossrefWork`,
`parseArxivEntry`), and generates a citation key from surname + year + title word.
arXiv responses are read with the HI XML parser; Crossref JSON is validated before
use.

The library toolbar has an **Add by DOI or arXiv id** field. Lookups go through
`backend.httpRequest`, so the Tauri app uses the shared Rust HTTP connector and the
browser falls back to `fetch`. The resolved reference is merged into the library
with the existing duplicate-key logic. Network lookup is optional; a failed lookup
shows an error and leaves the library unchanged.

### Verification

- `app/tests/reference-resolve.test.ts`: identifier classification, URL building,
  Crossref field/type mapping, arXiv entry parsing, citation key generation and
  resolved/failed lookup paths.
- Full suite: 281 tests passed; TypeScript check passed.
- Live network resolution was not exercised in this session; HTML browser verification
  and native Tauri verification remain.

## Slice 7 — EndNote, MEDLINE/NBIB and MARCXML import

**Status:** RS-1 remains PARTIAL.

`app/src/lib/reference-formats.ts` adds HI-owned parsers for:
- EndNote tagged text (`.enw`): `%0` type, `%A` authors, `%T` title, `%J`/`%B`
  journal, `%D` year, `%V` volume, `%P` pages, `%R` DOI, `%U` URL, `%X` abstract.
- EndNote XML (`<records><record>`): `ref-type`, `titles`, contributors, dates,
  volume/pages, DOI, URL and abstract.
- MEDLINE/NBIB: `PMID-`, `TI  -`, `AU  -`, `DP  -`, `JT  -`, `VI  -`, `PG  -`,
  `LID`/`AID` DOI and `AB  -`, with continuation lines.
- MARCXML: `245$a` title, `100`/`700$a` authors, `264`/`260$c` year, `773$t`
  journal and `856$u` URL.

`detectReferenceFormat` chooses the parser by extension and falls back to content
sniffing, and the Research import picker now accepts `.enw`, `.nbib`, `.xml` and
`.medline` files in addition to BibTeX, RIS and CSL JSON. Workspace `.enw`/`.nbib`
files are collected when no saved library exists.

### Verification

- `app/tests/reference-formats.test.ts`: each parser's field mapping, untitled-record
  skipping, format detection and dispatch.
- Full suite: 287 tests passed; TypeScript check passed.

## Slice 8 — Literature review: evidence table and reading queue

**Status:** RS-9 is now PARTIAL.

`app/src/lib/research-review.ts` is the HI-owned literature-review model stored at
`review.json`: an evidence table with typed columns (text, yes/no, rating, notes,
reference-link), rows with per-column cells and CSV export (RFC 4180 quoting), and
a reading queue with priority, status, notes, status filter, priority/date sorting
and bulk mark-read.

The Research → Literature review module now has a working surface with two tabs:
**Reading queue** (add from the library, change priority/status, notes, filters,
sort, bulk mark read) and **Evidence table** (add columns/rows, edit cells, delete
columns/rows, export CSV via the Tauri save dialog or a browser download). The
module registry marks the review surface as partial.

### Verification

- `app/tests/research-review.test.ts`: normalisation bounds, table editing, CSV
  escaping, queue operations, bulk read and filter/sort ordering.
- Full suite: 292 tests passed; TypeScript check passed.
- Remaining: evidence search/sort, annotation links and the citation graph.

## Slice 9 — Citation graph

**Status:** RS-9 remains PARTIAL.

`app/src/lib/citation-graph.ts` builds a graph over the library: nodes are references
with their collection membership, direct `cites` edges come from BibTeX `crossref`
fields (the parser now keeps `crossref`), and `co-citation` edges join references
that share a collection (capped at 40 members per collection). The layout is a
deterministic Fruchterman-Reingold pass bounded to the canvas.

The Literature review gets a **Citation graph** tab: SVG rendering, drag to pan,
scroll/buttons to zoom, a reset view, node counts and link kinds, and clicking a node
shows its title/collections with **Add to reading queue**.

### Verification

- `app/tests/citation-graph.test.ts`: edge construction, collection membership,
  BibTeX crossref parsing, bounded deterministic layout.
- Full suite: 295 tests passed; TypeScript check passed.
- Remaining: evidence row search/sort, evidence-to-annotation links, collection
  clustering in the graph, and live Crossref citation data (network).

## Slice 10 — CSL citation processor (RS-7)

**Status:** RS-7 remains PARTIAL.

`app/src/lib/csl.ts` implements a CSL 1.0.2 subset: CSL XML parsing (layouts,
macros, names, dates, groups, choose/if, labels, citation-number), reference →
CSL item mapping, in-text citation rendering (suppress-author, locators),
bibliography sorting/rendering and `[@key]` document markers that render to
citations plus a bibliography. Ten built-in styles ship with HI: APA 7th,
Vancouver/ICMJE, IEEE, Chicago author-date, MLA 9th, Harvard, AMA, ACS, Nature
and Lancet. Research → Writing has a style picker, an **Import CSL** control for
custom `.csl` files, and **Insert bibliography**; the live preview resolves
citations with the selected style and appends the References list.

### Verification

- `app/tests/csl.test.ts`: built-in style set, APA vs Vancouver five-item
  bibliography, in-text/suppress-author/locator rendering, numeric numbering and
  marker replacement, custom style import and error cases.
- Full suite: 300 tests passed; TypeScript check passed.
- Remaining: full disambiguation, locale terms, exotic macros, institutional
  authors, embedded style repository, note styles, and locator/suppress-author
  controls in the writing toolbar.

## Slice 2 — Quote anchoring and orphan detection

**Status:** S14 in progress; RS-5 and RS-11 are PARTIAL.

`app/src/lib/annotation-anchor.ts` is an independent HI anchoring engine. It
captures the selected quote, 40 characters of prefix/suffix context, the page
and UTF-16 character offsets. On reopen it searches the original page and three
pages either side. Case and whitespace differences fall back to a normalised
match; a quote that cannot be found is marked as an orphan.

The Research PDF reader now accepts text selections in Text view. Selecting a
passage and adding a note stores the anchor in `annotations.json`. Notes show
their quote, report a moved page after insertion, flag quotes that no longer
match, and jump to the resolved page. Existing page-only notes continue to load
unchanged. This is not edit-distance fuzzy matching, and XFDF is not yet
implemented.

### Verification

- `app/tests/annotation-anchor.test.ts` covers context capture, exact match,
  page insertion, normalised match, orphans and clamped/empty selections.
- TypeScript check passed; the focused tests passed.
