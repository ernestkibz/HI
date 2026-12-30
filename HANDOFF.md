# HI — HANDOFF

Updated: 2026-12-30
Branch: `main` (remote `https://github.com/ernestkibz/HI.git`)
Pushed session commits on `main`: `1a484b1` (Sheets charts), `2045f23` (Slides layouts/backgrounds/shapes), `72041dd` (Writer DOCX comments), `0df718d` (CAD 3D solids slice), `496072a` (Code import, find/replace, highlight view), `e5445d5` (Code docs), `3dd4a71` (Sheets multi-sheet workbooks, cross-sheet formulas, multi-sheet xlsx), `a461847` (Sheets docs), `197939d` (Slides PDF export), `3270ff5` (Slides docs), `7a8a8da` (Sheets cell formatting with xlsx styles export/import), `a6ce808` (Sheets formatting docs), `e75ddb3` (Sheets row/column insert/delete with formula adjustment), `f0f4b65` (Sheets row/column docs), `b7c08bd` (Writer table/image DOCX comments and PDF comments section), followed by this docs commit. Verified at HEAD `b7c08bd`: `bun run verify` 363/363 tests, `bun run validate:office` all checks (including pypdf on the two-page slides PDF and Writer PDF comments, openpyxl style checks on the styled workbook sample, and docx comments on paragraph/table/image anchors), `bun run build` succeeds. Earlier browser preview smoke of Hi Sheets drove the sheet tabs (added Sheet2, entered `=Sheet1!A1*2` and saw 20, renamed the tab to Calc, screenshot checked). Browser preview smoke of Sheets formatting entered 1234.5 in A1, applied Bold and Currency, and saw the bold cell class with $1,234.50. Browser preview smoke of Sheets row insert entered 5 in A1, 7 in A2 and =SUM(A1:A2) in B1, clicked + Row at A1 and saw A1 empty, A2=5, A3=7, B2=12; the Slides Export PDF button was not clicked in a browser.

## What works today (verified)

- **Document core** (`src/core/documentHost.ts`): one serialized command path with
  base-revision checks, proposals, journal, multi-step undo/redo (stack), risk +
  reversibility flags. Unit tested.
- **HWP work modes** (`src/core/hwp.ts`): Human-led default, AI-led, collaborative,
  autopilot-review; mode changes are human-only. Unit tested.
- **Project folder store** (`src/core/projectStore.ts`): `.hi/project.json`,
  `.hi/documents/<id>.json`, `.hi/journal/<id>.jsonl`; atomic document writes,
  torn-journal tolerance, recovery inspection, document listing. Unit tested.
- **Project session** (`src/core/projectSession.ts`): attach a document, execute
  commands, autosave journal + snapshot, reopen at the saved revision, undo/redo.
  Unit tested.
- **Storage boundary** (`src/core/projectStorage.ts`): filesystem (Node), Electron
  IPC (`src/core/ipcProjectStorage.ts`), browser localStorage fallback
  (`src/core/localProjectStorage.ts`).
- **Electron shell** (`electron/main.ts`, `electron/preload.ts`): context isolation,
  sandboxed renderer, no node integration, denied popups, confined navigation,
  project IPC channels with native folder dialogs.
- **Project bar** in the app shell: New project / Open project / Close project,
  root path, recovery warning.
- **Hi Sheets (real document)** (`src/workspaces/office/HiSheetsProjectWorkspace.tsx`):
  editable grid, deterministic formula evaluation, autosave, undo/redo, CSV export
  of the current sheet, .xlsx export (original writer in `src/core/xlsxWriter.ts`,
  one worksheet per sheet, formulas + evaluated cached values including
  cross-sheet formulas, workbook title, cell formats in `xl/styles.xml`) and
  .xlsx import (original ZIP reader + DEFLATE inflater in `src/core/zipReader.ts`
  and `src/core/inflate.ts`, every worksheet in order with per-sheet supported
  charts and supported cell styles, as one reversible `sheet.replaceContent`
  command), reopen from the project folder. Cell formatting: bold, italic and
  a display number format (general, number, currency, percent) per cell,
  stored per sheet (`formats`, omitted when empty) through reversible
  `sheet.formatCells` / `sheet.clearCellFormat` commands over a cell or range,
  with a formatting toolbar (Bold, Italic, Number format, Clear format) that
  reflects the selected cell; formatted values are shown in the grid and bold/
  italic cells render bold/italic. Row and column operations: insert or delete a
  row/column at the selected cell through reversible
  `sheet.insertRow`/`deleteRow`/`insertColumn`/`deleteColumn` commands; cells,
  formats and chart ranges on that sheet shift (cells pushed past row 60 or
  column L are dropped), formulas in every sheet are rewritten for local refs
  and cross-sheet refs naming the edited sheet, deleted cells become `#REF!`
  and ranges shrink. New:
  multi-sheet workbooks with sheet tabs (add, rename, move, duplicate, remove as
  reversible commands with name validation), per-sheet grids and charts, and
  cross-sheet formulas such as `=Sheet2!A1`, `SUM(Sheet2!A1:B3)` and
  `='Raw Data'!A1` with `#REF!`/`#CYCLE!` errors; renaming a sheet rewrites
  formula references in every sheet. Old single-sheet saved documents migrate to
  one sheet named Sheet1 when opened (`DocumentSpec.migrate`). Native Charts
  (bar/line/pie) are bound to a Shift+click range on their sheet, rendered as
  original SVG with SVG download, stored as reversible chart commands
  (`sheet.addChart`/`updateChart`/`removeChart`, optional `sheet` target),
  exported as native DrawingML chart parts (global chart numbering, per-sheet
  drawings) and read back from every sheet by the original chart reader, which
  now also accepts prefix-less ChartML (openpyxl). Tested with a real
  two-sheet openpyxl fixture (`test-fixtures/openpyxl-multisheet.xlsx`) and a
  styled openpyxl fixture (`test-fixtures/openpyxl-styled.xlsx`);
  openpyxl reads both sheets, the workbook title, cross-sheet formulas and their
  cached values, and the BarChart/LineChart on each sheet.
- **Hi Writer (real document)** (`src/workspaces/office/HiWriterProjectWorkspace.tsx`):
  block list with styles, edits through the document host, autosave, undo/redo,
  Markdown export and .docx export (original writer in `src/core/docxWriter.ts`,
  text styles plus plain bordered Word tables). Tables in Hi Writer: insert a
  2×2 table at the end, edit cells inline, add/remove rows and columns as
  reversible commands, Markdown table export. .docx import (original reader in
  `src/core/docxReader.ts`) maps body paragraphs to blocks and body tables to
  editable table blocks in one reversible `writer.replaceDocument` command;
  images/headers are skipped and reported. Tested against HI's own output and a
  real python-docx fixture. Find/replace bar (Ctrl+F) searches paragraphs and
  table cells, replaces one match or all matches in a single reversible command.
  Images: Insert image (PNG/JPEG/GIF, up to 4 MB) stores base64 in the
  document, renders inline, exports as DOCX inline pictures (media parts +
  relationships) and imports DOCX inline images. Known limits: no merged cells,
  borders/styling, column widths or captions; nested tables flatten; images
  cannot be resized and alt text is not read back. PDF export uses an original
  dependency-free PDF 1.4 writer (`src/core/pdfWriter.ts`): Helvetica text,
  wrapped paragraphs, bordered tables, page numbers and multiple pages, with
  skipped images reported (no embedded images/fonts yet). Page setup and
  running header/footer: A4/Letter, orientation, margin in mm, one default
  header and one footer (reversible commands, DOCX round-trip, Page setup
  panel; PDF export applies the page setup and header/footer). Spellcheck uses
  an original tokenizer with a small built-in word list, a user-loaded
  dictionary file and edit-distance suggestions; issues in paragraphs and table
  cells are listed in the Spellcheck panel. Review comments can be added to a
  block (paragraph, table or image), resolved/reopened and deleted as
  reversible commands (Comments panel; exported to DOCX as comments.xml with
  range anchors on paragraph, table and image blocks and the w15:done resolved
  flag, imported back from DOCX onto the anchored block, reported in the import
  note; listed in a Comments section at the end of PDF exports with number,
  author, resolved state, target label and text, and counted in the PDF
  report). Bulleted and numbered list blocks export to
  Markdown, PDF and DOCX (ListBullet/ListNumber with numbering.xml) and import
  back from DOCX; one list level, numbering restarts per block in Markdown/PDF
  but shares one DOCX numbering id. 330 tests passing;
  external python-docx validation reads HI's paragraphs, table, inline PNG,
  section geometry and header/footer text, and pypdf reads HI's PDF text.
- **Hi Slides (real document)** (`src/workspaces/office/HiSlidesProjectWorkspace.tsx`):
  ordered slides with title/body, add/remove/move, autosave, undo/redo, outline
  export and .pptx export (original writer in `src/core/pptxWriter.ts`). New:
  layouts (title-body, title-only, section, blank), per-slide background color,
  and positioned rect/ellipse/text shapes (percent coordinates, fill, text) as
  reversible commands with undo/redo. Original SVG slide preview
  (`src/core/slidesRender.ts`) with Export slide SVG. Shapes, background and
  layout frames export as native PowerPoint XML. .pptx import (original reader
  in `src/core/pptxReader.ts`) follows the presentation slide order, reads title
  and body shape text, background color, supported rect/ellipse/text shapes and
  infers layout, in one reversible `slides.replaceDeck` command; skipped shapes,
  tables and pictures are reported. 8 new tests; python-pptx validates the
  exported background and rectangle shape. PDF export uses the original HI
  PDF 1.4 assembler (`src/core/slidesPdf.ts`): one 720x405 pt 16:9 landscape
  page per slide with the background color, layout title/body text, and
  rect/ellipse/text shapes with fills and text; ellipse Bezier paths; WinAnsi
  replacement count reported. pypdf reads the two-page sample (page size and
  slide text) in `bun run validate:office`.
- **AI gateway** (`src/core/aiGateway.ts`, `hi:ai:chat` / `hi:ai:chat-stream` in main):
  OpenAI-compatible chat against a user-configured endpoint, key decrypted in main only,
  streamed deltas rendered in the panel. Settings has a Test button; the floating AI
  panel uses the first configured provider on desktop (offline preview replies
  otherwise). Tool calls (OpenAI function-calling) are sent when the open document
  exposes commands and are parsed from both one-shot and streamed replies.
- **Suggest Sketch proposals** (`src/core/suggestSketch.ts`, `src/context/activeDocument.ts`):
  a reply may end with a ```hi-proposal block of document commands (or the model may
  call the `hi_command` tool); the panel lists
  them in the Ghost tab as pending suggestions, names are checked against the open
  document's registered commands, and Accept runs the command through the session
  (journaled, persisted) as the human, labelled `You (accepted AI suggestion)`. Reject
  discards. Nothing applies without a human click.
- **HWP mode enforcement** (`src/core/workModePolicy.ts`): the project session's work
  mode is read by every document host on each command. In Human-led, an AI/automation
  actor cannot execute, undo or redo (it can still propose and a human can accept);
  in the other three modes it may execute through the same command path. Only a
  human can accept a proposal in any mode. A mode change appends an `hwp.mode.change`
  audit entry to `.hi/journal/hwp.jsonl`.
- **HWP pause** (`ProjectBar` Pause AI / Resume AI): while paused the hosts
  refuse machine writes and the human keeps editing; audit entries go to the
  hwp journal. Session only.
- **Audit trail viewer** (`src/core/audit.ts`, `src/components/AuditPanel.tsx`,
  project bar Audit button, AI panel Audit tab): the persisted HWP journal and
  every document journal are read into one newest-first list with actor, kind,
  command, detail, risk, reversibility, revision and document, plus a source
  filter, text search and refresh. Read-only; survives reopen. 6 core tests.
- **HWP handoffs** (`src/core/hwpHandoff.ts`, `ProjectSession` handoff methods,
  `hi_handoff` tool, Handoffs card in `FloatingAiPanel.tsx`): the assistant can
  ask the human to take over; the human can also **Delegate** the active
  document to the AI from the Handoffs card, and the panel offers **Accept as
  AI** / **Withdraw** on an offer addressed to the AI (acceptance does not
  change the work mode). Handoffs from the AI appear at the current revision
  with Accept / Decline; stale acceptance is refused; every offer / accept /
  decline / stale / takeover is written to the hwp journal and replayed on
  reopen; **Take over** is immediate and returns the session to Human-led.
- **Autopilot Review** (`src/core/autopilot.ts` + Proposals tab card in
  `FloatingAiPanel.tsx`): pending suggestions are split into a multi-phase plan
  (batches of 4); a human approves the current phase, runs it (AI commits
  through the project session, journaled and persisted), and acknowledges the
  checkpoint before the next phase. Low-risk actions run inside the approved
  phase; a high-risk action pauses the phase and needs its own explicit human
  approval (consumed by that action only). An optional verify hook blocks a
  phase whose verification fails. Human-led work mode blocks execution. The
  run snapshot is saved to `.hi/autopilot.json` after every step and restored
  when its document becomes active again (workspace switch or project reopen).
  One run per project; closing a run clears it. 20 core tests.
- **Hi CAD (real document)** (`src/workspaces/arch/HiCadProjectWorkspace.tsx`):
  line/circle/arc/polyline entities on layers, SVG plan preview, ASCII DXF
  export and import through the original HI-authored codec in
  `src/core/dxfCodec.ts`. New 3D Solids view: parametric box, cylinder and
  polygon-extrusion solids as reversible commands (`cad.addSolid`/
  `updateSolid`/`removeSolid`) with persistence, original tessellation and
  ear-clipping kernel (`src/core/cadSolid.ts`), mesh volume/surface area/
  centroid/size/triangles, editable solid panel, original isometric SVG
  viewport (back-face culling, painter sort, flat shading), Export 3D SVG and
  Export OBJ. 6 kernel tests + solid command/undo tests.
- **Hi Render (real document)** (`src/workspaces/arch/HiRenderProjectWorkspace.tsx`):
  sphere scene with one point light, original CPU ray tracer preview and
  960×720 PNG export.
- **Hi Arch (real document)** (`src/workspaces/arch/HiArchProjectWorkspace.tsx`):
  room schedule with areas and perimeters, SVG plan preview and export, CSV
  schedule export.
- **Hi Raster (real document)** (`src/workspaces/design/HiRasterProjectWorkspace.tsx`):
  background plus rect/ellipse paint operations on a canvas, PNG export.
- **Hi Vector (real document)** (`src/workspaces/design/HiVectorProjectWorkspace.tsx`):
  rect/ellipse/line/text shapes, editable fields, SVG preview and export.
- **Hi Clinical (real document)** (`src/workspaces/medical/HiClinicalProjectWorkspace.tsx`):
  S/O/A/P note with non-identifying case label, evidence sources, Markdown
  export, autosave and undo/redo. Documentation only — no EHR, no ordering.
- **Hi Struct (real document)** (`src/workspaces/struct/HiStructProjectWorkspace.tsx`):
  simply supported beam under UDL — moment, stress, utilisation, deflection, L/x
  and pass/fail, inputs saved in the project, report export. No safety factors.
- **Hi Code (real document)** (`src/workspaces/code/HiCodeProjectWorkspace.tsx`):
  one source file with name, language and content; tab indent, undo/redo,
  autosave, file export. New: Import file (text, one reversible
  `code.replaceFile` command with extension-based language detection), literal
  Find/Replace bar (Ctrl+F, match case, replace next/all as reversible
  `code.replaceText`), read-only Highlight view using HI's tokenizer with
  escaped tokens (TS/JS/TSX/JSX, JSON, CSS, Markdown, SQL; plain text otherwise),
  and line/column status.
- **Work mode** (project bar, `src/context/useWorkMode.ts`): resolved as session
  override over the saved global default (HWP resolution order).
- **Jobs center** (`src/core/jobs.ts`, `src/components/JobsPanel.tsx`): tracked jobs
  with progress, cancel (abort signal) and status; provider tests run as jobs.
- **Settings** (`src/core/settings.ts`, `src/components/SettingsPanel.tsx`): default
  work mode, model providers (local or cloud), API keys stored through Electron
  safeStorage (write-only from the renderer). Telemetry is hard-off in the model and
  forced off on every load.

Run: `bun run dev` (browser preview), `bun run electron:dev` (desktop, dev server),
`bun run electron:build && bun run electron:start` (desktop, built assets).
Verify: `bun run verify` (tsc + node tests, also the pre-commit hook).
Desktop smoke (2026-12-30): renderer build, Electron bundle and
`node scripts/package-windows.mjs` completed, and `release/HI-win32-x64/HI.exe`
was launched, stayed alive for 8 seconds and closed cleanly on CloseMainWindow.
That is a launch smoke test only; no workspace interaction was driven in that run.

## Known limits / honest state

- All 11 workspaces now use the project document core (Sheets, Writer, Slides,
  Code, Struct, Clinical, Vector, Raster, Arch, Render, CAD). Autopilot Review
  and HWP handoffs are implemented and tested at the core/UI level. Remaining
  gaps: richer Office export/import, HWP concurrency and recovery breadth, DXF
  beyond the supported entity subset, and DWG (see
  `docs/registers/capability-register.json`).
- Hi Slides has no images, speaker notes, tables, charts, animations/transitions,
  lines/connectors or drag-to-resize on the canvas; PPTX import reads only
  rect/ellipse/text shapes and infers layout from title/body presence. The PDF
  export uses vector shapes and standard Helvetica text with no embedded fonts
  (characters outside WinAnsi become '?') and does not include notes pages or
  handouts; it was validated with pypdf and unit tests, not opened in Acrobat.
- Windows packaging exists as an unpacked distribution folder plus a per-user
  PowerShell installer: `bun run package:win` builds the renderer and Electron
  bundles and assembles `release/HI-win32-x64/` (Electron runtime renamed to
  `HI.exe`, app inside `resources/app/`, window icon from `build/icon.ico`).
  `installer/install.cmd` / `install.ps1` copies it to `%LOCALAPPDATA%\Programs\HI`,
  makes Start Menu and Desktop shortcuts and registers an HKCU uninstall entry;
  `installer/uninstall.ps1` reverses it. No NSIS/WiX `.exe` installer, code
  signing, auto-update or exe file icon yet.
- Undo/redo walks the in-memory stack, but that stack is not persisted: a
  reopened project starts with no undo history.
- Hi Sheets exports all workbook sheets to .xlsx (formulas + evaluated cached
  values, workbook title, per-sheet charts, and cell formats in `xl/styles.xml`:
  bold, italic and number formats currency/percent/number) and imports every
  worksheet (original ZIP reader and DEFLATE inflater in `src/core/zipReader.ts` /
  `inflate.ts`; formulas are kept as `=formula` text; bold, italic and number
  formats are read from `xl/styles.xml` when present; fills, borders, alignment,
  fonts beyond bold/italic, merged cells, column widths and dates are ignored).
  Cell formatting covers bold, italic and four display number formats only (no
  colors, font size/family, borders, alignment, wrapped text or per-part rich
  text). Multi-sheet limits: the
  active tab is UI state only (not saved; reopen shows the first sheet), no
  defined names, no cross-sheet chart ranges, and removing a sheet leaves
  formulas that referenced it as `#REF!`. Row/column operations apply only to
  the 60-row x 12-column editable sheet: cells pushed past the last row/column
  are dropped and references shifted out of bounds become `#REF!`; a chart whose
  whole range is deleted keeps its old range; formulas are rewritten by scanning
  A1-style references outside quoted strings. Hi Writer can
  import/export .docx and Hi Slides can import/export .pptx (text-only). No generated Office file has
  been opened in Microsoft Office here; the import has been tested against two
  real third-party-generated workbooks. Files produced by HI's own writers are
  validated with independent libraries by `npm run validate:office`
  (python-docx, openpyxl, python-pptx): all three parsers read the generated
  .docx/.xlsx/.pptx, including paragraph styles, formula text and cached values.
  These library validations and the desktop launch smoke test are manual; they
  are not part of `npm run verify`. Writer review comments on table and image
  blocks export to .docx (table range start before the table and a closing
  reference paragraph after it; image range inside its paragraph) and are
  validated with python-docx and zipfile, not opened in Microsoft Word. Writer
  PDF comments are a text appendix at the end of the PDF, not interactive PDF
  annotations; comments are not included in Markdown export.
- AI gateway streams replies (SSE/NDJSON) into the panel and now sends and reads
  OpenAI-style tool calls (`hi_command`), so a model that supports function
  calling can suggest document commands without a fenced block. No model
  certification or orchestration. A live provider stream or tool call has not
  been exercised in this environment — parsing is tested against constructed
  payloads only. Autopilot runs are persisted per project to `.hi/autopilot.json`
  and are driven from the AI panel's Autopilot card; HWP mode changes are done
  from the project bar.
- Suggest Sketch proposals come from tool calls or a fenced `hi-proposal` block;
  suggestions live only in page state (lost on restart) and target the most
  recently mounted document. Command names are validated; argument shapes are
  only checked when the command runs on Accept.
- Hi CAD has a 2D kernel (lines/circles/arcs/polylines) with an ASCII DXF subset
  codec (AC1009, one ENTITIES section), and a first 3D slice (box, cylinder,
  extrusion; mass properties; isometric SVG viewport; OBJ export). No DWG, no
  booleans/fillets/feature history, no dimensions, no 3D-to-2D drawings.
- HWP: the work mode is enforced by the document hosts and saved on the project
  manifest (`workMode`, restored on reopen; unknown/missing reads as Human-led).
  New projects start Human-led rather than inheriting a changed global default.
  A human can **pause/resume AI writes** for the session from the project bar
  (`Pause AI` → hosts treat the session as Human-led for machine actors; human
  editing continues; `hwp.pause`/`hwp.resume` journal entries). The pause is
  session-only. **Handoffs** are offered, accepted, declined and taken over in
  the Proposals tab Handoffs card (the AI asks through the `hi_handoff` tool),
  are journaled in `.hi/journal/hwp.jsonl` and replayed on reopen, and are now
  visible in the audit trail. A human→AI offer is created from the Handoffs card
  Delegate input and the AI side accepts it at the same revision; acceptance
  does not change the work mode.
- Autopilot Review (core + Proposals tab): a plan of phases, human approval of
  the current phase, AI execution through the session, high-risk commands
  blocking the phase, a checkpoint the human acknowledges. The panel card can
  start a multi-phase run from the pending suggestions and step it through
  approve → run → acknowledge, with per-action high-risk approval. The run
  snapshot is saved to the project (`.hi/autopilot.json`) and restored when its
  document becomes active again. A verify hook exists in the core but no UI
  verification check is wired; there is no scheduler or budget yet. The UI flow
  has not been exercised against a live model.

## Next action

1. Exercise Suggest Sketch against a live local model and tighten the proposal prompt
   (the Settings "List models" picker can fill the model id once a local
   OpenAI-compatible endpoint is running; it has not been tried against one here).
2. Continue the next PCG gaps: Code/Design workspaces, CAD booleans/fillets and
   more 3D modelling tools.
3. Windows installer (NSIS/WiX), custom icon and code signing on top of the
   packaged folder.

## Notes

- Machine quirk: `ELECTRON_RUN_AS_NODE=1` is set globally; launch scripts delete it
  before spawning Electron.
- Pre-commit hook runs `bun run verify`; CI workflow was removed (private repo billing
  gate blocks Actions).
