# Office — Functional Inventory

Applications: LibreOffice (`LibreOffice/core`), ONLYOFFICE DocumentServer
(`ONLYOFFICE/DocumentServer`), Grist (`gristlabs/grist-core`), Nextcloud
(`nextcloud/server`, shared with Shared Infrastructure), draw.io
(`jgraph/drawio`).

HI's Office workspace is the single surface for writing, spreadsheets,
presentations, reading, diagrams, tasks, calendars and forms. Upstream
applications are the reference for behaviour. LibreOffice, ONLYOFFICE and
Grist are services or sidecars; draw.io is embedded; the rest is rebuilt in HI.

---

## 1. LibreOffice

**Role**: full desktop office suite (Writer, Calc, Impress, Draw, Base, Math).
**Rebuild priority**: P0 for Writer/Calc/Impress/PDF; P1 for Draw; P2 for Base
and Math.

### Capabilities

- **Writer (word processor)**: styled paragraphs, headings, lists, tables,
  images, frames, columns, sections, page styles, headers/footers, footnotes
  and endnotes, table of contents and indexes, bookmarks, hyperlinks, fields
  (date, page number, cross-references), comments, tracked changes, mail
  merge, compare and merge documents, master documents, forms, spelling
  dictionaries, thesaurus, hyphenation, word count, template management.
- **Calc (spreadsheet)**: 500+ functions, multiple sheets, 3-D references,
  named ranges, absolute/relative/mixed references, array formulas, data
  tables, goal seek, solver, scenarios, pivot tables, data pilot, autofilter,
  sort, conditional formatting, data validation, cell styles, number formats
  (date, time, currency, percentage, scientific, fraction), merged cells,
  freeze, split, charts (column, bar, line, pie, scatter, bubble, stock,
  surface, radar, net), sparklines, print ranges and page styles, comments,
  change tracking, external links, CSV/Excel import-export options.
- **Impress (presentations)**: slide layouts, masters, themes, slide
  transitions, animations, speaker notes, presenter console, outlines,
  handouts, notes pages, export to PDF/HTML/images/PPTX/ODP, custom slide
  shows, hyperlinks, embedded media.
- **Draw (diagrams and page layout)**: vector shapes, connectors, layers,
  text boxes, 3-D shapes, charts, barcode, export to SVG/PDF/PNG.
- **Base (databases)**: tables, queries, forms, reports, SQL, connections to
  external databases (ODBC/JDBC), embedded HSQLDB/Firebird.
- **Math (formulas)**: MathML editor, formula gallery, StarMath syntax.
- **Common**: PDF export (general, tagged, hybrid), password protection, PDF
  signing, digital signatures, document properties, versioning (ODF), autocorrect,
  autotext, galleries, macros (Basic, Python, JavaScript), extensions,
  command-line headless conversion (`soffice --headless --convert-to`), UNO
  automation API, accessibility and high-contrast themes, multilingual
  language packs, right-to-left text, CJK.

### Editing operations and workflows

- Create from templates or scratch; open any supported file; save and save a
  copy; export PDF; recent files; autosave/autorecovery; undo/redo stack;
  find and replace with regular expressions; navigator; styles and formatting
  sidebar; direct formatting; clone formatting; insert cross-references,
  captions, indexes; accept/reject tracked changes; compare two documents;
  merge mail to email, letters, labels or envelopes; print preview and direct
  printing; digital signature flow; document signing; PDF form filling.

### File formats

- ODF: `.odt`, `.ods`, `.odp`, `.odg`, `.odb`, `.odf`, templates `.ott`,
  `.ots`, `.otp`, `.otg`, flat XML `.fodt`, `.fods`; ODF 1.0–1.4.
- Microsoft formats (import and most export): `.docx`, `.doc`, `.xlsx`,
  `.xls`, `.pptx`, `.ppt`, `.ppsx`, `.dotx`, `.rtf`.
- Other: `.txt`, `.html`/`.htm`, `.xml`, `.csv`, `.tsv`, `.pdf` (import and
  export), `.wps`, `.wpd`, `.pages`/`.key`/`.numbers` (import only), `.svg`,
  `.emf`, `.wmf`, `.bmp`, `.gif`, `.jpg`, `.png`, `.tif`, `.webp`, `.xpm`,
  EPUB (import/export with extension).
- Base: embedded HSQLDB/Firebird; external PostgreSQL, MySQL/MariaDB,
  SQLite via connectors.

### Shortcuts and configuration

- `Ctrl+N` new, `Ctrl+O` open, `Ctrl+S` save, `Ctrl+Shift+S` save as,
  `Ctrl+P` print, `Ctrl+Z`/`Ctrl+Y` undo/redo, `Ctrl+F` find, `Ctrl+H`
  replace, `Ctrl+B`/`I`/`U` formatting, `F2` edit cell (Calc) or formula,
  `Ctrl+F1` help; function keys for Edit (`F5` navigator, `F7` spelling,
  `F9` recalculate, `F11` styles, `F12` numbering).
- Configuration: user profile folder, language settings, autocorrect
  options, Load/Save format defaults, paths, fonts, bundle extensions,
  LibreOffice options via command line and configuration files.
- Command line: `--headless`, `--convert-to`, `--outdir`, `--print`,
  `--view`, `--writer`, `--calc`, `--impress`, `--invisible`, macro URL
  `vnd.sun.star.script:`.

### Edge cases and limits

- Complex `.docx`/`.pptx` round trips can change layout fonts, floating
  objects, fields and macros; macros are blocked by default when opened.
- Password-encrypted files need the password; encrypted PDFs behave per
  permission flags.
- Large spreadsheets and embedded media slow the desktop app.
- LibreOffice is a large native sidecar in HI; it is detected and can receive
  files, never embedded or bundled into the HI frontend.

### HI rebuild target

HI rebuilds the common document path: rich HTML documents, templates,
DOCX/ODT read and write, PDF export and viewing, sheets (multi-sheet
workbooks, XLSX/ODS/CSV, formulas, charts, sort and filter), slides with
presenter view and PPTX exchange, diagrams via draw.io, calendar and tasks.
Advanced Writer features (tracked changes, comments, mail merge, master
documents), Impress animation authoring, Base and Math stay sidecar items
with an explicit parity note.

---

## 2. ONLYOFFICE DocumentServer

**Role**: web document server for collaborative editing of documents,
spreadsheets, presentations, forms and PDF.
**Rebuild priority**: P1 for offline office parity; P2 for real-time
collaboration service.

### Capabilities

- **Docs**: rich text, styles, tables, headers/footers, footnotes, review
  (comments, tracked changes), review by multiple users, comparison, PDF
  export, document editing (form fields, content controls), digital
  signatures, mail merge, plugins, equation editor.
- **Sheets**: formulas and named ranges, conditional formatting, data
  validation, pivot tables, external data links, sparklines, charts, freeze
  panes, grouping/outline, filter/sort, custom number formats, sheet
  protection, macros (scripts), collaborative co-editing.
- **Slides**: layouts, masters, themes, transitions, speaker notes,
  animation, presentations, PDF export.
- **Forms**: form builder (since 8.0+), field types, fill and submit.
- **PDF**: viewer with text edit, redaction, comment, fill forms, digital
  signature.
- **Collaboration service**: real-time co-editing, chat, comments in
  documents, revision history, user mentions, review changes, JWT
  authentication, permission modes, WOPI-compatible API, conversion API
  (`/converter`), plugin SDK, embedded editor via JS API, mobile web editors.

### Workflows and formats

- Open from storage, edit, save back through callback; download as other
  formats through the converter; protect with passwords; share links;
  version history (in the server storage).
- Formats: OOXML (`.docx`, `.xlsx`, `.pptx`, `.docm`, `.xlsm`, `.pptm`),
  ODF import/export, `.pdf`, `.djvu` (view), `.txt`, `.csv`, `.rtf`,
  `.html`, `.epub`, `.xps`, `.vsdx`/`.vssx`/`.vsdx` (view), images, forms.
- Configuration: `local.json` settings, JWT secret, limits, storage URLs,
  plugins, fonts.

### Edge cases and limits

- Co-editing needs the DocumentServer processes running (Docker or native
  install); HI keeps it as a service entry with an HTTP check and setup
  guidance. HI's own collaboration is file-based until a connector exists.
- High memory use per editor process; callback URLs must be reachable from
  the server.
- AGPL-3.0: hosting and distribution obligations apply.

### HI rebuild target

HI matches standalone editing and conversion with its own original
components; real-time co-editing, review workflow, JWT request signing and a
WOPI connector are P2. The service address and health check stay in the HI
service registry.

---

## 3. Grist

**Role**: relational spreadsheet-database hybrid with formulas and access
rules.
**Rebuild priority**: P1 for tables/forms/reporting basics; P2 for full
formula list, access rules and Python sandbox.

### Capabilities

- **Data model**: workspaces → documents → tables → columns (text, numeric,
  integer, date, datetime, bool, choice, choice list, reference, reference
  list, attachment, any), cell types, column defaults and formula columns,
  triggers, hidden columns, lookup and summary tables.
- **Spreadsheet UI**: grid with add rows, drag fill, edit rows in a
  side-panel card view, sort, filter, field groups, frozen columns, row
  selection, bulk actions, undo/redo, copy/paste ranges as TSV/CSV, import
  CSV/XLSX, paste from a spreadsheet, column type conversion.
- **Formulas**: Python-based formulas per column with table lookup
  (`Table.lookupRecords`), aggregate `Table.lookupOne`, dates, math, text
  functions, `RECORD`, `$col` references, Python standard library, user
  functions, formula errors shown in-cell, recalculated incrementally.
- **Views**: table, card list, card gallery, report pages (charts, summary
  tables, text widgets, layout grid), custom widgets, "view as" role
  preview, filter/sort per view.
- **Access rules**: per-table rules with user attributes, read/create/update/
  delete conditions, admin panel, anonymous access, per-view link sharing,
  per-column ACL.
- **Forms**: form builder over a table with required fields, help text,
  conditional fields, public form submissions, attachments, form protection,
  form responses view.
- **Collaboration and history**: real-time multi-user editing, cell
  presence, comments, document history with snapshots and restore, undo
  history, change alerts (webhooks, email digests), mentions.
- **Data exchange**: import CSV/XLSX/JSON, export CSV/XLSX/Grist `.grist`
  file, API (REST + websocket), attachment upload, external database
  connections, webhooks, integrations (Slack, Google Drive, webhook).

### Shortcuts and configuration

- Grid: arrow keys, Enter to edit/commit and move, Tab/Shift+Tab horizontal
  move, `Ctrl+Enter` commit, `Esc` cancel, `Ctrl+Z`/`Ctrl+Y`, `Alt+Enter`
  (or Shift+Enter) newline in a cell, `Ctrl+C`/`Ctrl+V` range copy/paste.
- Configuration: documents have `pinned` and access settings; `GRIST_*`
  environment variables; sandbox flavours; self-host via Docker or Node;
  on-prem auth modes (single-user, standalone, OIDC/SAML, forwarded headers).

### Edge cases and limits

- Python formulas are a sandboxed engine; heavy formulas on large tables are
  slow; formulas referencing missing columns show errors.
- Data is stored in SQLite with an action log; concurrent edits converge via
  the action log.
- In HI, Grist remains a service entry; the rebuilt relational tool uses the
  HI workbook model and does not execute Python.

### HI rebuild target

Rebuild table/form/report basics in an original HI component: typed columns,
formula columns with HI's expression engine, reference columns, forms,
report/dashboard pages, CSV/XLSX import-export. Python formula execution and
per-table ACLs are P2 (either a local Python bridge or Grist service
connector).

---

## 4. Nextcloud

**Role**: self-hosted file sync and collaboration (files, sharing, calendar,
contacts, mail, talk, office via ONLYOFFICE, photos).
**Rebuild priority**: P0 for file operations; P1 for calendar/contacts/mail;
P2 for sync/deck/groupware services.
See also `shared-infrastructure.md`.

### Capabilities

- **Files**: upload/download, folders, rename, move, copy, delete, trash and
  restore, versions, favourites, tags, comments, sharing (user, group, link,
  mail, federated), public upload folders, permissions, activity log,
  search, filters, file locking, external storage (FTP, S3, WebDAV,
  Dropbox, Google Drive), quota, chunked upload, drag and drop, gallery,
  preview of images/PDF/video/audio/office with viewers and editors.
- **Groupware**: Calendar (CalDAV, multiple calendars, recurrence, sharing,
  reminders, availability), Contacts (CardDAV, address books, groups,
  import/export vCard), Mail (IMAP accounts, folders, compose, filters,
  signatures, encryption, Sieve), Talk (text chat, voice/video calls,
  screenshare, rooms), Tasks (CalDAV VTODO), Notes, Deck (kanban boards),
  Forms, Announcements.
- **Administration**: users, groups, quotas, SSO (LDAP, SAML, OIDC),
  2-factor, apps marketplace, theming, logging, audit, workflows, workflow
  scripts (file access control via flow), external sites, encryption at
  rest, retention.
- **Client sync**: desktop and mobile clients using WebDAV sync with
  conflict handling (conflict copies), selective sync, virtual files.

### Formats and configuration

- Files as stored; previews for many formats; `.ics`/`.vcf`; WebDAV/CalDAV/
  CardDAV endpoints; OCS API for sharing; OCM for federation.
- Config: `config/config.php`, `occ` command line, trusted domains, app
  enablement, default quota, maintenance mode, occ files:scan, preview
  generators.

### Edge cases and limits

- Sync conflicts create duplicate "conflicted copy" files; locked files
  block writes; large files chunk; encryption at rest complicates external
  tools.
- In HI, Nextcloud is a service and WebDAV/CalDAV connector target; HI's
  own workspace storage is local-first.

### HI rebuild target

HI file manager covers upload, download, rename, move, copy, delete, search,
versions (`.history`), tags via metadata, and sharing locally. Calendar and
contacts tools use iCalendar/vCard files; WebDAV/CalDAV sync is a service
connector (P1). Mail client is P2 (requires a configured mail server).

---

## 5. draw.io (diagrams.net)

**Role**: diagram, flowchart, UML, network, BPMN and org-chart editor.
**Rebuild priority**: P0 diagrams (embedded now); P1 HI-native diagram
component for quick editing outside the embed.

### Capabilities

- **Canvas**: grid, rulers, guides, snap, page view, infinite canvas,
  layers, tags, outline, scratchpad, shape libraries, custom shapes and
  templates.
- **Shapes**: basic geometric, flowchart, UML 2.5, ER, BPMN 2.0, Cisco/
  network, AWS/Azure/GCP, Kubernetes, electrical, arrows and connectors
  (orthogonal, curved, entity relation), containers, swimlanes, groups.
- **Text and style**: rich labels (HTML), links on shapes, tooltips, image
  fills, gradients, shadows, opacity, glass, themes, colour palettes,
  animation effects, custom fonts.
- **Editing operations**: add/remove/move/resize/rotate, clone, align,
  distribute, group/ungroup, order (front/back), connect, waypoint drag,
  label position, format painter, styles via Edit Style, copy/paste format,
  find, replace, undo/redo, autosave, full-screen, present mode.
- **Data and code**: CSV import, SQL/PlantUML/Mermaid import (text diagrams),
  text reflection, embed mode, custom links, custom libraries (`.xml`),
  tags/filter, `#` actions/placeholders, data sets, templates.
- **Collaboration and delivery**: multi-page files, layers per page,
  revision history (with cloud), comments, export PNG/JPEG/SVG/PDF/HTML/
  XML, embed in pages (viewer or editor), publish, plugins, desktop app
  (Electron) offline, VS Code extension.
- **Protocols**: embed postMessage protocol (`load`, `save`, `exit`,
  `configure`, `autosave`, `export`); `--embed` URL parameters.

### Formats and configuration

- `.drawio` / `.dio` (XML mxGraphModel, compressed with deflate or plain),
  `.drawio.svg` and `.drawio.png` with embedded XML, `.xml` (uncompressed).
- Config: options in JSON injected through `EditorUi` / `--configure` URL
  parameter, plugin registry, language and theme selection.

### Shortcuts

- `Ctrl+Z` undo, `Ctrl+Y`/`Ctrl+Shift+Z` redo, `Ctrl+C`/`V`/`X` copy/paste/
  cut, `Ctrl+D` duplicate, `Ctrl+G`/`Ctrl+Shift+G` group/ungroup, `Ctrl+S`
  save, `Ctrl+A` select all, `Ctrl+F` find, arrow keys nudge, `Shift+arrow`
  resize, `Alt+Shift+arrow` clone, `Ctrl+E` edit style, `Ctrl+Shift+H` edit
  data, `Ctrl+Shift+V` paste style, `F2` edit label, `Esc` cancel selection.

### Edge cases and limits

- Very large diagrams slow the browser; compressed XML must be decoded
  before editing; SVG/PNG exports with embedded XML remain editable.
- HI serves the pinned submodule webapp and embeds it with autosave to
  `.drawio`. HI's own rebuilt diagram component is a follow-up (P1) for
  quick edits; the upstream embed stays for full shape libraries.

### HI rebuild target

Office → Diagrams covers full draw.io editing, autosave, open by extension,
import/export and version history. Add native diagram creation (basic shapes
and connectors) in HI's own canvas for quick edits; keep the embed for
advanced libraries. Whiteboards (freehand) and presentation of diagrams are
P2.

---

## Office parity checklist for HI

| Area | Required for parity | Current state reference |
| --- | --- | --- |
| Documents: rich editing, templates, DOCX/ODT, PDF export | P0 | see COMPLETION_MATRIX |
| Documents: comments, tracked changes, mail merge, compare | P1 | P2/P1 sidecar until built |
| Sheets: multi-sheet, XLSX/ODS/CSV, formulas, charts, sort/filter, formatting | P0/P1 | see COMPLETION_MATRIX |
| Slides: decks, layouts, notes, presenter, PPTX | P0/P1 | see COMPLETION_MATRIX |
| PDF: view, annotate, flatten, forms, page numbers | P0/P1 | see COMPLETION_MATRIX |
| Diagrams: draw.io embed + native quick diagram | P0/P1 | embedded draw.io verified |
| Calendar, tasks, contacts, mail | P1/P2 | see COMPLETION_MATRIX |
| Forms, relational tables, dashboards | P1 | design started with Grist inventory |
| Real-time co-editing | P2 | service only (ONLYOFFICE) |
| Macros and scripting | P2 | sidecar only |
| Databases (Base) | P2 | sidecar only |
| Math | P3 | sidecar only |
