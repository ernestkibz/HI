# HI — HANDOFF

Updated: 2026-12-30
Branch: `main` (remote `https://github.com/ernestkibz/HI.git`)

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
  editable grid, deterministic formula evaluation, autosave, undo/redo, CSV export,
  .xlsx export (original writer in `src/core/xlsxWriter.ts`, values only) and
  .xlsx import (original ZIP reader + DEFLATE inflater in `src/core/zipReader.ts`
  and `src/core/inflate.ts`, first sheet as one reversible `sheet.replaceGrid`
  command), reopen from the project folder.
- **Hi Writer (real document)** (`src/workspaces/office/HiWriterProjectWorkspace.tsx`):
  block list with styles, edits through the document host, autosave, undo/redo,
  Markdown export and .docx export (original writer in `src/core/docxWriter.ts`,
  text styles only).
- **Hi Slides (real document)** (`src/workspaces/office/HiSlidesProjectWorkspace.tsx`):
  ordered slides with title/body, add/remove/move, autosave, undo/redo, outline
  export and .pptx export (original writer in `src/core/pptxWriter.ts`, text only).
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
- **Autopilot Review core** (`src/core/autopilot.ts`): headless phases, human
  phase approval in order, checkpoint acknowledgement before the next phase,
  AI commits through the same command path, human edits at a pause preserved,
  destructive/external/spend/system commands block the phase. 11 tests.
- **Hi CAD (real document)** (`src/workspaces/arch/HiCadProjectWorkspace.tsx`):
  line/circle/arc/polyline entities on layers, SVG plan preview, ASCII DXF
  export and import through the original HI-authored codec in
  `src/core/dxfCodec.ts`.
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
  autosave, file export.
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

## Known limits / honest state

- All 11 workspaces now use the project document core (Sheets, Writer, Slides,
  Code, Struct, Clinical, Vector, Raster, Arch, Render, CAD). The remaining
  gaps are in foundation features: richer Office export/import, Autopilot and
  HWP handoff, DXF beyond the supported entity subset, and DWG (see
  `docs/registers/capability-register.json`).
- Windows packaging exists as an unpacked distribution folder, not an installer:
  `bun run package:win` builds the renderer and Electron bundles and assembles
  `release/HI-win32-x64/` (Electron runtime renamed to `HI.exe`, app inside
  `resources/app/`). It was launched once here: the window opened with the HI
  title and stayed up. No installer, code signing, auto-update or custom icon yet.
- Undo/redo walks the in-memory stack, but that stack is not persisted: a
  reopened project starts with no undo history.
- Hi Sheets can export .xlsx (one sheet, evaluated values, no formatting or
  formulas) and import the first sheet of an .xlsx (original ZIP reader and
  DEFLATE inflater in `src/core/zipReader.ts` / `inflate.ts`; formulas import as
  their cached values, styles and merged cells are ignored). Hi Writer can export
  .docx and Hi Slides can export .pptx (text-only). No generated Office file has
  been opened in Microsoft Office here; the import has been tested against two
  real third-party-generated workbooks.
- AI gateway streams replies (SSE/NDJSON) into the panel and now sends and reads
  OpenAI-style tool calls (`hi_command`), so a model that supports function
  calling can suggest document commands without a fenced block. No model
  certification or orchestration; Autopilot and HWP UI are not started. A live
  provider stream or tool call has not been exercised in this environment —
  parsing is tested against constructed payloads only.
- Suggest Sketch proposals come from tool calls or a fenced `hi-proposal` block;
  suggestions live only in page state (lost on restart) and target the most
  recently mounted document. Command names are validated; argument shapes are
  only checked when the command runs on Accept.
- Hi CAD has a 2D kernel (lines/circles/arcs/polylines) and an ASCII DXF subset
  codec (AC1009, one ENTITIES section). No DWG, no 3D solids, no dimensions.
- HWP: the work mode is enforced by the document hosts and saved on the project
  manifest (`workMode`, restored on reopen; unknown/missing reads as Human-led).
  New projects start Human-led rather than inheriting a changed global default.
  Mode handoff requests and pause/takeover are not built.
- Autopilot Review has a headless, tested core (`src/core/autopilot.ts`): a plan
  of phases, human approval of the current phase, execution as the AI through the
  same command path, high-risk commands blocking the phase, and a checkpoint the
  human acknowledges before the next phase. It has **no UI and no persistence** —
  a run lives only in memory, its events are in-memory only, and there is no
  budget, scheduler or per-action high-risk approval yet.

## Next action

1. Wire the Autopilot Review core to a UI surface and persist run/checkpoint state.
2. Exercise Suggest Sketch against a live local model and tighten the proposal prompt.
3. Build HWP handoff requests and pause/takeover.
4. Windows installer (NSIS/WiX), custom icon and code signing on top of the
   packaged folder; then richer Office import/export.

## Notes

- Machine quirk: `ELECTRON_RUN_AS_NODE=1` is set globally; launch scripts delete it
  before spawning Electron.
- Pre-commit hook runs `bun run verify`; CI workflow was removed (private repo billing
  gate blocks Actions).
