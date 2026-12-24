# Research — Functional Inventory

Applications: Zotero (`zotero/zotero`), JabRef (`JabRef/jabref`), PDF.js
(`mozilla/pdf.js`), Hypothesis (`hypothesis/client`), Quarto
(`quarto-dev/quarto-cli`).

HI's Research workspace is one workflow: reference library → PDF reading
and annotation → data analysis → writing with citations → publication. PDF.js
is embedded; Quarto is a CLI engine; Zotero, JabRef and Hypothesis are
references/sidecars. Citation management, annotations and writing are
rebuilt in HI with original code.

---

## 1. Zotero

**Role**: reference manager and research assistant (collect, organise, cite,
annotate, sync, collaborate).
**Rebuild priority**: P0 references, BibTeX, citations; P1 PDF annotations,
tags/collections, DOI lookup, import formats; P2 sync/groups, word processor
plugins, Zotero 7 features.

### Capabilities

- **Library and organisation**: My Library, group libraries (public/private),
  collections (nested), saved searches, tags (manual and automatic, colour),
  related items, notes (child notes, standalone notes, rich text),
  attachments (stored files, linked files, linked URLs, snapshots), item
  types (book, journal article, conference paper, thesis, preprint,
  webpage, report, patent, dataset, software, artwork, etc.) and fields
  per type, duplicate detection and merge, trash and restore, item counts,
  library statistics, colour tags, favourites.
- **Capture and import**: browser connector (web page, article, DOI, PMID,
  arXiv, ISBN), identifier add (DOI, ISBN, PMID, arXiv ID), import from
  BibTeX, RIS, EndNote XML/ENW, MODS, MEDLINE, MARC, RDF, CSL JSON,
  Zotero RDF, RefWorks, Wikipedia citations; export to all those formats
  plus BibTeX, BibLaTeX, CSL JSON, Zotero JSON, RDF, TEI, Wikipedia,
  COinS, ODT/DOCX bibliography, notes in Markdown/HTML; file import with
  automatic metadata retrieval (retrieve metadata for PDF, CrossRef
  lookup); RTF/ODF Scan; Better BibTeX add-on for citation keys and export.
- **Citations and bibliography**: Word, LibreOffice, Google Docs plugins;
  citation dialog with quick search, page locators, prefix/suffix,
  suppress author, omit year; citation styles (CSL, 10,000+ styles from
  Zotero Style Repository), style preview and language switch, Word
  bibliography field, live vs. static citations, bibliography from
  collection, formatted citations in HTML/RTF; in-text citation insertion.
- **PDF reader and annotations**: built-in PDF reader (pdf.js-based), tabs,
  page thumbnails, outline, search, zoom, rotate, full screen, night mode;
  annotations (highlight, underline, note, text box, area/image, ink drawing,
  tag, colour, comment), annotation sidebar, sort by position/colour/type,
  export annotations, notes with citation links, PDF to note, "add note from
  annotations", page labels, summary of annotations, sync annotations
  across devices, linked annotation export (markdown).
- **Sync and collaboration**: Zotero syncing (data + file storage, WebDAV
  or Zotero Storage), group libraries with member roles (owner, admin,
  member, read-only), group files, conflict handling, encryption (HTTPS),
  file renaming with templates, duplicate detection.
- **Productivity**: quick copy (citation, bibliography, export), word
  processor integration, keyboard shortcuts, "Add Item by Identifier",
  metadata retrieval for PDFs, retraction watch, preprints, note editor,
  item pane sections (info, abstract, attachments, notes, libraries and
  collections, tags, related), Zotero Connector preferences, translators
  (import/export), citation style editor (Visual CSL Editor), JavaScript
  run box / developer tools, Zotero 7 redesign (reader tabs, item pane).
- **Formats**: `zotero.sqlite` (internal, not a user format), CSL JSON,
  Zotero JSON, BibTeX/BibLaTeX, RIS, RDF, MODS, COinS, TEI, `.rdf`,
  `.bib`, `.ris`, `.enw`, `.json`, `.csl` styles, `.pdf`, snapshots HTML,
  `.zotero-connector`, translators (JavaScript).

### Shortcuts (common defaults)

- `Ctrl+N` new item, `Ctrl+Shift+N` new note, `Ctrl+Shift+O` add by
  identifier? (Zotero 7 changed some), `Ctrl+F` quick search, `Ctrl+Shift+F`
  advanced search, `Delete` move to trash, `Ctrl+Z` undo, `Ctrl+A` select
  all, `Ctrl+Shift+A` add attachment, `Ctrl+D` add item by identifier (older
  version), arrow keys move selection, `Space` quick look, `Ctrl+Shift+W`
  close tab, `Ctrl+W` close, `Ctrl+Tab` switch tabs, `Enter` open item,
  `-`/`+` collapse/expand collections.

### Edge cases and limits

- Zotero sync requires a Zotero account or WebDAV setup and network; group
  libraries need the server. Word processor plugin integration depends on
  the desktop application.
- In HI, Zotero is a sidecar reference; HI's rebuilt library reads/writes
  BibTeX and its own `references.json`, with CSL-like formatting for a
  popular style subset.

### HI rebuild target

P0 (built): reference library, BibTeX import/export, manual add/edit/delete,
APA/Vancouver citation formatting, in-text citations, PDF library with
page-pinned notes. P1: collections (nested), tags and saved searches,
DOI/Crossref lookup, duplicate detection and merge, annotation highlights
text and PDF flatten export, more styles (MLA, Harvard, Chicago, Vancouver),
RIS import/export, CSL JSON import/export, notes child items, attachment
links. P2: Zotero sync/groups connector, Word/LibreOffice citation plugins,
Zotero 7 reader parity.

---

## 2. JabRef

**Role**: BibTeX/BibLaTeX bibliography manager for LaTeX workflows.
**Rebuild priority**: P0 BibTeX parsing/writing and formatting; P1 BibLaTeX,
duplicates, groups, citation keys; P2 fetchers, full-text search, JPMS,
custom styles, JabRef 6 UI features.

### Capabilities

- **BibTeX editing**: BibTeX and BibLaTeX entry types and fields, field
  validation and integrity checks (`BibTeX` modes, `Referee`), crossref
  resolution and `@XData`, `@String` abbreviations, journal abbreviations
  (ISO, IEEE, MEDLINE), title case protection with braces, LaTeX encoding
  of special characters (umlauts, math), field completion (journals,
  publishers, authors, keywords, entry types), entry preview (HTML, table,
  plain, custom), preview/PDF/image tabs, linked identifiers (DOI, arXiv,
  ISBN), file links (BibTeX `file` field, linked files), annotations,
  groups (explicit, keyword, search-based, auto), group trees, marking
  entries with colours, priorities and quality ranks, drag and drop entries,
  sort, filter, search (simple, advanced, global), auto-completion,
  find and replace, clean up (rename fields, merge fields, set/remove
  fields, trim, convert to BibLaTeX), BIB/DATABASE import from external
  databases (`bibtex` on custom fields), database export (SQL, CSV, ODS).
- **Fetching and discovery**: online search (CrossRef, arXiv, INSPIRE-HEP,
  MathSciNet, SAO/NASA ADS, Springer, JSTOR, IEEE, ACM, Google Scholar via
  browser tabs, Medline, GVK, DOAJ, dblp, ResearchGate, Semantic Scholar,
  OpenAlex etc. via fetchers), DOI/ISBN/arXiv/identifier-based fetch, PDF
  metadata import (rename and attach to entry), unpaywall, journal
  abbreviation lookup, web search, JabRef Browser Extension (browser to
  library), git sync and shared databases, SQL/MySQL/PostgreSQL/ODBC
  connections, MS Office 365/SharePoint/OneDrive sync.
- **Writing support**: BibTeX key generation patterns, key uniqueness,
  citation key generator (authors, title, year, journal, custom patterns),
  cite pane (copy citation, copy `\cite{...}`, copy key, push to external
  applications, LaTeX citation commands), Writing Assistant, push to
  Emacs/Vim/TeXstudio, XMP metadata export, PDF/A export, Word/LibreOffice
  citation style support (CSL styles via citeproc), custom export layouts
  (`.layout` files) and nested fields, entry preview styles.
- **Automation**: actions (entry actions, field actions, save actions),
  cleanup presets, integrity checks, preferences (BibTeX key format, field
  preferences, file directory, cleanup, search, proxies, cite commands,
  export, appearance, language, network, SSL, backup, Table column
  preferences), command line (`jabref --help`, import/export options?),
  remote control via live updates, plugins (JabRef 5+ API), custom themes,
  dark mode.
- **Formats**: `.bib`, `.bibtex`, `.biblatex`, `.nbib`, ISE, RIS, EndNote,
  Refer, BibTeXML, ODS, CSV, SQL, JSON via exporters, `.layout`, `.csl`,
  `.jstyle`, `.jabref` preferences, SQL databases, XMP `.pdf`.

### Shortcuts (common defaults)

- `Ctrl+N` new entry, `Ctrl+O` open library, `Ctrl+S` save, `Ctrl+Shift+S`
  save as, `Ctrl+F` search, `Ctrl+Shift+F` global search, `Ctrl+C`/`V`/`X`
  clipboard, `Ctrl+Z`/`Y` undo/redo, `Delete` delete, `Ctrl+D`? duplicate?
  (varies by keymap), `F2` edit field? (in entry table), `Ctrl+P` generate
  citation key? (default: `Ctrl+Shift+K`? actually key generation has configurable
  binding), `F1` help, arrow navigation. Bindings are configurable in
  keymap preferences.

### Edge cases and limits

- JabRef's BibTeX parser is fault-tolerant; malformed braces and invalid
  encodings produce warnings and possible dropped fields. Field names
  are case-sensitive in BibTeX but handled case-insensitively by JabRef.
- In HI, JabRef is a sidecar for LaTeX-heavy work; HI's library covers
  BibTeX import/export and formatting.

### HI rebuild target

P0 (built): BibTeX import/export, entry add/edit/delete, citation styles,
citation-key generation. P1: BibLaTeX fields/types, `@string`/`@xdata`?
basic, duplicate detection/merge, groups by keyword, integrity checks
(required fields per type), LaTeX character escaping and decoding, journal
abbreviation lookup (offline table), entry preview templates, linked
files in the workspace, RIS import/export, DOI lookup, citation command
copy (`\cite{key}`), key pattern configuration. P2: online fetchers and
SQL/shared library connections, custom layouts.

---

## 3. PDF.js

**Role**: JavaScript PDF viewer and rendering library (used by Firefox,
many viewers, and embedded in HI).
**Rebuild priority**: P0 viewer (built); P1 text layer, search, selection,
annotations and outline; P2 forms and signatures.

### Capabilities

- **Rendering**: page canvas rendering at device pixel ratio, DPI/zoom,
  rotation, page fit (page width, page height, automatic), text layer
  overlay for selection/copy/search, annotation layer (links, highlights,
  form widgets, popups), optional WebGL rendering, image smoothing,
  font loading (standard 14 fonts, embedded fonts, CMap for CJK), optional
  `pdfjs-dist` worker.
- **Navigation and views**: page number input, previous/next, first/last,
  continuous scroll vs. page-by-page (viewer components), presentation
  mode, spread modes (odd/even), scroll modes (vertical, horizontal,
  wrapped), zoom presets (auto, page-actual, page-fit, page-width, 50%–500%),
  find bar (case-sensitive, whole words, highlight all, wrap around,
  match counter, next/previous), outline/bookmarks, thumbnails, attachments,
  layers view (optional content groups), document properties (title,
  author, subject, keywords, creator, producer, version, page count, file
  size, linearized), download/print, rotate, secondary toolbar, password
  prompt, error messages, loading progress.
- **Annotations and forms**: free text, highlight, underline, strikeout,
  squiggly, ink, ink highlight, stamp, popup comments, annotation editor
  toolbar, save/print annotated PDF (with editor mode), annotation storage
  serialization; AcroForm fields (text, checkbox, radio, combo, list,
  signature), form filling, export data, form reset, JavaScript actions
  (limited).
- **API**: `getDocument` (URL, data, range, HTTP headers, password,
  cMapUrl, standardFontDataUrl, worker), `PDFPageProxy` (render, getViewport,
  getTextContent, getAnnotations, getOperatorList), `PDFDocumentProxy`
  (getPage, getPages, getOutline, getMetadata, getDestination, getPageLabels,
  getAttachments, getData, saveDocument), viewer components (PDFViewer,
  EventBus, PDFLinkService, PDFFindController, PDFHistory, AnnotationEditor
  UIs, `PDFViewerApplication`), viewer events API, `pdfjs-dist` legacy
  build, Node and browser support, worker src, Luna/Chromium sandboxing
  considerations.
- **Configuration**: `PDFViewer` options, viewer preferences, `viewer.html`
  URL hash parameters (`#page=`, `#zoom=`, `#nameddest=`, `#search=`),
  `defaultUrl`, `locale` (l10n files), `disableAutoFetch`, `disableStream`,
  `rangeChunkSize`, `isEvalSupported`, `useWorkerFetch`, `cMapPacked`.
- **Formats**: PDF (versions 1.0–2.0, PDF/A viewing), `.pdf`; attachments,
  XFA forms are not supported (rendered as static), encrypted PDFs with
  password; JavaScript in PDFs is not executed by default.

### Shortcuts (viewer)

- `↓`/`↑`/`PageDown`/`PageUp` scroll, `Home`/`End` first/last page,
  `Ctrl+F` find, `Ctrl+G` next match, `Ctrl+Shift+G` previous match,
  `+`/`-` zoom in/out, `Ctrl+0` automatic zoom, `Ctrl+9` page width? (varies),
  `R` rotate clockwise, `Shift+R` rotate counterclockwise, `P`/`Ctrl+P`
  print, `S`/`Ctrl+S` download? (browser), `F` presentation mode (older),
  `Esc` exit presentation/find, `Ctrl+A` select all text, `O` toggle
  outline, `H` hand tool in some builds.

### Edge cases and limits

- Password-protected PDFs require user input; malformed PDFs can fail to
  render; XFA and some JavaScript features are unsupported; large PDFs
  need range requests or full download; CJK needs CMaps and font data.
- HI bundles `pdfjs-dist` 6.5.438 and uses it in Office and Research.

### HI rebuild target

P0 (built): render pages, page navigation/jump, zoom, rotation, open from
workspace, password prompt. P1: text layer selection and copy, search with
highlight, outline and thumbnails, annotation overlay with highlight/
underline/note (already partly in Research), flatten annotations to PDF
(helper exists), page numbers and metadata export, print, presentation
mode, fit modes. P2: AcroForm filling and save, annotation editor parity.

---

## 4. Hypothesis

**Role**: open web annotation client and service (highlights, notes,
annotations on web pages and PDFs, groups, reply threads, moderation).
**Rebuild priority**: P0 local page-pinned annotations (built); P1 text
anchoring, colours, tags, reply threads; P2 Hypothesis service/sync and
group collaboration.

### Capabilities

- **Anchoring**: robust anchoring with TextQuoteSelector, TextPositionSelector,
  RangeSelector and PageSelector (PDF), fuzzy matching and re-anchoring
  when the document changes, "orphan" detection, sidebar/notebook
  presentation, bucket bar, highlights (annotations), page notes (page-level
  notes on PDFs), free-text notes (on web pages), replies and threads,
  annotation tags, groups (private, restricted, public, open), direct links
  to annotations, sharing, moderation (flag/hide), user profiles.
- **UI**: client sidebar, notebook, annotator controls (create, edit,
  delete, reply, share, copy link), filters (user, group, tags), sorting,
  focus mode, themes, PDF anchoring sidebar, guest annotations, login via
  third-party accounts (via service), browser extension and bookmarklet,
  embed script, LMS (Canvas) integration.
- **API and data**: Hypothesis REST API (annotations, groups, search,
  profile, flags), JSON annotation format (id, created, updated, user,
  group, permissions, target selectors, document, tags, text, references),
  OAuth/JWT for client auth, webhooks (experimental), export annotations
  (NDJSON/JSON).
- **Formats**: PDF, HTML; annotation JSON, `.json` exports, `.rdf`?
  (older), NDJSON.

### Configuration

- Client config (`HypothesisConfig`): `services` (API, auth, stream URLs),
  `oauthClientId`, `openSidebar`, `showHighlights`, `theme`,
  `sidebarAppUrl`, `branding`, `externalContainerSelector`, `assetRoot`,
  `onLayoutChange`; account and group management are service-side.

### Edge cases and limits

- Hypothesis is primarily a service client: sync and group collaboration
  need the Hypothesis service (or a self-hosted h service). PDF anchoring
  can fail on scanned/image-only PDFs and unusual page geometry.
- HI does not call the Hypothesis service; the rebuilt Research annotations
  are local (`annotations.json`).

### HI rebuild target

P0 (built): page-pinned notes on PDF pages stored locally; click a note to
jump to its page. P1: select text in the PDF text layer to quote it in the
annotation; region highlights with colour; tags; reply threads on
annotations; edit/delete; filter by colour/tag; export annotations as
Markdown/JSON and flatten PDF (for page notes; highlight flatten helper
exists); PDF page notes (no text selection). P2: import/export Hypothesis
JSON, optional service connection when configured, group sharing.

---

## 5. Quarto

**Role**: open-source scientific and technical publishing system built on
Pandoc, supporting Markdown + code (Python, R, Julia, JS, Observable,
Bash, SQL, etc.) → HTML, PDF, Word, slides, books, websites, dashboards.
**Rebuild priority**: P0 Markdown writing with citations and HTML export
(built); P1 `.qmd` front matter and render via CLI when installed; P2 full
project/book/website/dashboard features and executable cells in HI.

### Capabilities

- **Documents and formats**: Markdown with Pandoc extensions, YAML front
  matter, code chunks (knitr/jupyter, engine selection, options: `echo`,
  `eval`, `output`, `warning`, `message`, `fig-cap`, `fig-width`,
  `fig-height`, `tbl-cap`, `label`, `cache`, `freeze`, `include`, `error`),
  inline code, cross-references (`@fig-`, `@tbl-`, `@eq-`, `@sec-`),
  citations and bibliographies (CSL, `references.bib`, `csl:`, citation
  styles, `nocite`), footnotes, equations (LaTeX math, MathJax/KaTeX,
  native PDF), diagrams (Mermaid, Graphviz, TikZ via extensions,
  PlantUML/WebSequenceDiagrams? extensions), callouts, tabsets, code
  annotation, line highlighting, code tools, `lipsum`, shortcodes, divs
  and spans, custom themes (Bootswatch, SCSS variables), includes
  (`include-in-header`, `include-before-body`, `include-after-body`),
  template customization (Pandoc templates), filters (Lua), extensions.
- **Output formats**: HTML (standalone, reveal.js slides, Bootstrap,
  tabsets, websites), PDF (LaTeX engine via TinyTeX, or HTML/Chromium via
  `quarto render --to pdf` engine `weasyprint`/`pagedjs`/`wkhtmltopdf`/
  `context`), MS Word (`.docx` from a reference docx), OpenDocument, EPUB,
  Markdown (`.md`, `.qmd`), JATS/TeXinfo/MediaWiki/AsciiDoc, PowerPoint
  (`pptx`), Beamer, `revealjs`, `html` slides, typst (newer versions),
  dashboards (`dashboard` format: layouts, cards, value boxes, charts via
  OJS), books (`book:` project: chapters, parts, appendices, crossrefs,
  index, bibliography, citations, downloads, output formats multiple),
  websites (`website:` project: navbar, sidebar, search, listings, blogs,
  RSS, sitemap, dark mode, freeze), manuscript formats (MDPI, Elsevier,
  ACS, AMS, IEEE, APA, etc. via extensions/templates), CV/resume formats
  via extensions.
- **Execution and reproducibility**: Jupyter kernels (Python via ipykernel,
  R via IRkernel, Julia via IJulia, Observable JS in browser, Bash, SQL),
  knitr for R, engine binding, `jupyter: python3` in front matter, caching
  (`cache: true`), freeze, `--execute`, `--no-execute`, `quarto preview`
  live reload, `quarto render`, `quarto check`, `quarto install`,
  `quarto publish` (Quarto Pub, GitHub Pages, Netlify, Posit Connect,
  etc.), project profiles (`_quarto.yml` profiles), environment management
  (`renv`, virtualenvs), VS Code extension, RStudio integration, `quarto
  create project`/`document`/`website`/`book`/`dashboard`/`revealjs`/
  `manuscript`/`extension`, JupyterLab extension.
- **Projects**: `_quarto.yml` (project type, output-dir, formats,
  execute-dir, freeze, bibliography, csl, metadata, website/book
  configuration), `_metadata.yml` per directory, `_variables.yml` and
  `_environment` for variables, profiles `_quarto-<profile>.yml`, includes,
  extensions (`_extensions/`), templates, filters, project resources,
  `index.qmd`, clean/preview/render commands.
- **Formats**: `.qmd`, `.md`, `.Rmd`, `.ipynb`, `.qmd` in projects;
  output `.html`, `.pdf`, `.docx`, `.pptx`, `.odt`, `.epub`, `.md`, `.tex`,
  `.typ`, `.rtf`, `.xml` (JATS), `.revealjs` HTML/PDF/PPTX; `_quarto.yml`,
  `references.bib`, `.csl`, `.tex` templates, `.lua` filters, `.scss`
  themes, YAML metadata, `.json` in dashboards.

### Shortcuts and configuration

- CLI: `quarto render [file] [--to format] [--execute] [--no-execute]
  [--output-dir]`, `quarto preview`, `quarto create`, `quarto check`,
  `quarto inspect`, `quarto publish`, `quarto install tinytex`/`chromium`/
  `jupyter`/`tools`, `quarto update`, `quarto list tools`, `quarto --version`,
  `quarto render --profile`. The VS Code extension adds preview and render
  buttons; no standalone app shortcuts.
- Environment variables: `QUARTO_LOG`, `QUARTO_PYTHON`, `QUARTO_R`,
  `QUARTO_JUPYTER`, `QUARTO_CHROMIUM`, `QUARTO_TINYTEX`, proxy variables.

### Edge cases and limits

- PDF rendering needs a LaTeX distribution (TinyTeX) or Chromium and
  Python packages; executable chunks need Jupyter kernels installed; large
  books and sites with many executions take minutes.
- YAML front matter errors block rendering with a clear parse error; missing
  citations show as `(?)`; unsupported shortcodes fall back to raw text.
- In HI, Quarto is a CLI engine: Writing inserts citations and exports HTML
  directly; when `quarto` is installed, `.qmd` rendering is offered. HI does
  not bundle a Quarto runtime or execute notebooks yet.

### HI rebuild target

P0 (built): Markdown writing with citation insertion (`[@key]`), reference
list generation, HTML export, bibliography-aware preview. P1: `.qmd` front
matter fields (title, author, date, bibliography, csl, format), citation
style selection; `quarto render` to HTML/PDF/DOCX when the CLI is present
with log output and output files in the workspace; project tree detection
(`_quarto.yml`); list of available formats from `quarto inspect`. P2:
embedded notebook cells with a Jupyter bridge; book/website/dashboard
project builders; publish flows.

---

## Research parity checklist for HI

| Area | Required for parity | Current state reference |
| --- | --- | --- |
| Reference library: add/edit/delete, BibTeX import/export, formatting | P0 | see COMPLETION_MATRIX |
| Citation insertion in writing, HTML export, Quarto CLI | P0/P1 | see COMPLETION_MATRIX |
| PDF viewer with page notes and jump-to-page | P0 | see COMPLETION_MATRIX |
| Text selection quotes, highlights, colour, tags, replies | P1 | region highlight helper exists; UI tracked in COMPLETION_MATRIX |
| DOI lookup, duplicates/merge, collections, RIS/CSL JSON | P1 | helpers/planned; tracked in COMPLETION_MATRIX |
| Data analysis tool (CSV stats, frequencies, correlations, charts) | P1 | helper exists; UI tracked in COMPLETION_MATRIX |
| Markdown/PDF/DOCX thesis and manuscript export | P1 | planned |
| Executable notebooks and Jupyter kernels | P2 | not yet |
| Hypothesis service sync and groups | P2 | local annotations only |
| Zotero/JabRef sync, WebDAV, group libraries | P2 | sidecar/service |
