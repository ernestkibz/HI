# Human Intelligence (`Hi`) — UI Architecture, Dynamic Sketch Engine & 159-System Coverage Spec

Version: 3.2 (Production UI Freeze — Clean Product Chrome, Zero Dev Downloads, Backend Integration Guide)

---

## 1. Overview & Design System

**Human Intelligence (`Hi`)** is a multi-discipline desktop-grade web workspace suite unifying **11 specialized professional applications** plus a central **Command Overview Hub** under one cohesive React + TypeScript + Tailwind CSS v4 shell.

### Original Color System
| Token | Dark Mode (Default `.dark`) | Light Mode (`:root`) | Purpose |
| :--- | :--- | :--- | :--- |
| `--hi-bg` | `#05080f` | `#f3f6fb` | Primary canvas & drafting mat background |
| `--hi-surface` | `#0a1222` | `#ffffff` | Panels, ribbons, inspector cards |
| `--hi-surface-elev` | `#0e1930` | `#eef3fa` | Hover surfaces, nested controls |
| `--hi-border` | `#1e3256` | `#cfd9ea` | Hairline 1px grid rules |
| `--hi-navy` | `#0f2c59` | `#0f2c59` | Brand anchor navy across headers/CTAs |
| `--hi-accent` | `#38bdf8` | `#1d4ed8` | Active reticles, HUD vectors, selected tabs |
| `--hi-ink` | `#e6edf8` | `#0a1426` | Primary readable typography |
| `--hi-muted` | `#8ea4c6` | `#475569` | Secondary labels, dimensions, metadata |

---

## 2. Honest 159-Reference Coverage Matrix (`src/utils/coverageMatrix.ts`)

Derived programmatically from `src/data/softwareDirectory.ts` (**159 total indexed reference systems** across 4 directories). Developer audit data remains available programmatically via `src/utils/coverageMatrix.ts` (the internal `Audit Matrix` modal trigger and in-app ZIP/spec download links have been removed from the finished product UI).

**Totals:** **103 Implemented UI** · **45 Mode Shell** · **11 Backend Planned** (total = **159**)

| Workbench | Total Refs | Implemented UI | Mode Shell | Backend Planned | Client Export Formats |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **Hi Code** | 54 | 44 | 5 | 5 | `.ts/.tsx`, `.json`, `.patch` (Diff), ZIP Archive |
| **Hi Vector** | 5 | 4 | 1 | 0 | `.svg`, `.pdf` (CMYK Preflight Spec), `.png`, JSON Nodes |
| **Hi Raster** | 1 | 1 | 0 | 0 | `.png`, `.jpg`, `.psd-manifest.json` |
| **Hi Arch** | 11 | 8 | 3 | 0 | `.ifc`, `.csv` (Takeoff), `.svg` (Sheet), `.pdf` (Print) |
| **Hi CAD** | 12 | 3 | 9 | 0 | `.dxf`, `.svg`, `.pdf` (Plot), `.csv` (BOM) |
| **Hi Struct** | 13 | 7 | 6 | 0 | `.html/.pdf` (Calc Sheet), `.csv` (Results), `.json` (Model) |
| **Hi Render** | 16 | 10 | 6 | 0 | `.jpg` (Render), `.obj` (Mesh Export), `.json` (Scene) |
| **Hi Writer** | 15 | 12 | 3 | 0 | `.docx-spec.xml`, `.html`, `.md`, `.txt` (PDF/A Preflight) |
| **Hi Sheets** | 22 | 9 | 7 | 6 | `.csv`, `.tsv`, `.json` (Workbook), `.html` (Report) |
| **Hi Slides** | 4 | 2 | 2 | 0 | `.pptx-spec.json`, `.html` (Deck), `.pdf` (Print) |
| **Hi Clinical** | 6 | 3 | 3 | 0 | `.json` (FHIR R4 Bundle), `.txt` (SOAP Note), `.csv` (Evidence) |

> **Transparency & Safety Note:** All client-side workbenches run on illustrative frontend state and simulated workflows with no backend persistence or live external integrations. Structural calculations in `Hi Struct` are **simulated UI previews** (not validated engineering sign-offs), and patient records/labs/imaging in `Hi Clinical` are **illustrative mock data** (not real clinical records or validated medical decisions). Items marked **Mode Shell** expose discipline views ready to bind to backend solvers, while **Backend Planned** items (`Packages & Registries`, `CRM & ERP`, `Scheduling & Desk`) require server-side implementation.

---

## 3. Dynamic Sketch & Inline Ghost Text Engine (`src/utils/dynamicSketchEngine.ts`)

Every major workspace computes **live, adaptive suggestions** that continuously respond as you drag geometry, edit documents, adjust structural loads, or draw CAD entities:

### Interactive Dynamic Sketches (Geometry & Diagrams)
- **Hi Vector (`HiVectorWorkspace.tsx`)**: Draggable cubic Bézier anchor squares and diamond tangent handles with live dashed golden-ratio `φ` ring, symmetry axis, snap guides, multi-artboard switcher (`Mark` / `Icon` / `Print`), boolean ops, **Layer hierarchy** (visibility & lock toggles, opacity slider), **Align & Typography** controls, **Proto** artboard link overlay, and CMYK bleed/preflight toggle.
- **Hi Raster (`HiRasterWorkspace.tsx`)**: Canvas pixel studio with **Hue Shift**, **Gaussian Blur**, and **Straighten** sliders, quick **Swatches** palette, and interactive **Layers Stack** (add/delete adjustment layers, visibility, blend mode `normal | multiply | screen | overlay`, and opacity slider).
- **Hi Arch (`HiArchWorkspace.tsx`)**: Parametric BIM authoring across Plan/Elevation/3D/Schedule/Keynotes plus interactive **Coordination** (new RFI/BCF issue form, severity/status filters), **Quantity Takeoff** (unit-rate cost table derived live from BIM elements), and **IFC & Phasing** (Design Option selector, project metadata inputs, phase status cycler, openBIM validation checklist, `.IFC` export).
- **Hi CAD (`HiCadWorkspace.tsx` + `src/utils/cadParser.ts`)**: Expanded drafting parser (`LINE`, `PLINE`, `ARC`, `CIRCLE`, `RECT`, `HATCH`, `DIM`, `OFFSET`, `TRIM`, `FILLET`, `BLOCK`, `GRID`, `SNAP`, `ORTHO`, `POLAR`, `OSNAP`, `LIST`, `CLEAR`, `HELP`), **Block Library** inserts (`North Arrow`, `Door D1`, `Grid Bubble`, `Title Tag`), **Civil & GIS** coordinate datum/projection selector, **Electrical / PCB** DRC check toggle & circuit schedule, interactive **Takeoff & Markup** callout list, and `.DXF` export.
- **Hi Struct (`HiStructWorkspace.tsx`)**: Mode tabs for `Steel EC3`, `3D Frame / Modal` (with **EC8 Soil Class A–D** response spectrum selector), `Concrete / Geo`, and `MEP / ETAP · HAP`, simulated calculation disclaimer banner, `.CSV` report export, live dashed cyan `computeStructDynamicGhost` curves, and paired dark/light contrast styles.
- **Hi Render (`HiRenderWorkspace.tsx`)**: Software-projected interactive 3D `<canvas>` orbit viewport with **PBR Material & Shader** controls (mesh color swatches, Roughness & Metallic sliders), camera **focal length (`lensMm` 16–50mm)**, **Render Queue** (`1080p` / `4K`, simulated progress bar & render history), lighting rig, dynamic ghost extension mesh, and `.OBJ` export.

### Inline Ghost Text & Interactive Document Workflows
- **Hi Writer (`HiWriterWorkspace.tsx`)**: Inline ghost continuation plus interactive **PDF & OCR** (redaction region toggles, page rotate organizer, simulated OCR re-scan, PDF/A export), **E-Sign & Forms** (send reminder, sign as reviewer, add recipient), and **Mail & Records** (Inbox/Archive/Retention tabs, quick memo compose, check-in/out toggles).
- **Hi Clinical (`HiClinicalWorkspace.tsx`)**: Simulated clinical preview disclaimer banner, live inline SOAP continuation, **Calculators & Evidence** tab (HEART Score, CKD-EPI 2021 eGFR, MeSH Query Builder, Cochrane RoB 2), and **DICOM PACS** viewer with Window/Level, Contrast, Invert, Calipers, **Zoom (100–200%)**, and **Series selector** (`PA Erect` / `Lateral`).
- **Hi Code (`HiCodeWorkspace.tsx`)**: Full-width inline ghost code line strip plus interactive Activity Bar modules for **Test Explorer** (run config, pass/fail filter, per-suite run & coverage bars), **API Client** (method selector, collections presets, Headers/Body/Auth tabs, response viewer & history), **SQL Explorer** (clickable schema tree, dynamic result grid), and **Containers & CI/CD** (Start/Stop/Restart containers, pipeline stages & simulated re-run).
- **Hi Slides (`HiSlidesWorkspace.tsx`)**: Inline ghost bullet on content slides, **Animation** pane (entrance preset + duration slider), **Review Comments** drawer (add/resolve per slide), Presenter Mode live timer + Next-Slide preview, and `.PPTX-Spec` JSON export.
- **Hi Sheets (`HiSheetsWorkspace.tsx`)**: Formula grid with live `Ghost Q1 Forecast` row injector plus interactive **Pivot & BI** (cost-center slicer & `Actual | Budget | Variance` toggle), **Schedule & Critical Path** (add task, completion sliders, dependency badges, critical-path filter), and **Finance Ledger & BOQ** (PO/Invoice stage dropdowns, add entry, live totals, Bill of Quantities sub-tab).

---

## 4. Hovering Contextual AI Assistant & Privacy Boundary Controls

- **`FloatingAiPanel.tsx` & `WorkspaceGhostBanner.tsx`**: Integrated directly inside every workbench (not a separate workspace). Every proposed change supports **Review → Edit (inline textarea) → Accept/Apply Edit → Reject** before altering original workspace content.
- **Explicit Context & Privacy Boundary (`AiPrivacyControls`)**: Controls inside Assistant **Settings** toggle what workspace context is **Shared** vs **Private (Local Only)** (`shareSelection`, `shareActiveLayer`, `shareFileMetadata`, and `shareSensitiveRecords` defaulting to `false`), surfaced as a live `Context: X shared · Y local-only` indicator inside the panel and ghost banner. All AI interactions run as clearly labeled **simulated UI previews** until connected to a backend proxy.
- **`JarvisHudFrame.tsx`**: Rendered **only inside the 11 active workbenches** (hidden on the Home Overview showcase), docked bottom-right beside the Assistant trigger with a minimize toggle (`−`). Transforms deterministically across `Concept → Drafting → Refining → Review → Final` via `computeHudTelemetry`.

---

## 5. Backend Integration Contracts

### Request (`POST /api/assistant/chat`)
```json
{
  "provider": "backend-proxy",
  "envSlot": "GEMINI_API_KEY",
  "model": "Qwen/Qwen2.5-Coder-7B-Instruct",
  "workspaceId": "cad",
  "temperature": 0.25,
  "contextScope": "active-layer",
  "messages": [
    { "role": "user", "content": "Check fire egress widths on stair core B." }
  ],
  "ghostProposals": [
    { "id": "cad-core", "title": "Fire-rated stair core enclosure", "status": "pending" }
  ]
}
```

### Expected Response (`200 OK`)
```json
{
  "reply": "Stair core B meets 1200mm clear egress width; add 1-hour fire-rated door hardware on grid C-2.",
  "suggestedProposals": []
}
```

### Critical Backend Integration Checklist & Gotchas
1. **Enable `/api/assistant/chat` calls (`src/context/AiWorkspaceContext.tsx` line 215):**
   - Currently guarded by `if (isLiveCustomEndpoint && settings.provider !== 'backend-proxy')` so the frontend-only build never triggers failing 404 requests.
   - Once your server exposes `POST /api/assistant/chat`, change that condition to call `fetch(settings.endpointUrl, ...)` for relative `/api/*` paths when `provider === 'backend-proxy'`, and include `privacy` flags (`settings.privacy`) in the request body so your backend enforces what context is shared vs local-only.
2. **Keep secrets server-side:**
   - Never place API keys in `VITE_*` client env vars. Pass only `envSlot` (default `GEMINI_API_KEY`) to your backend proxy and resolve `process.env[envSlot]` on the server.
   - For CORS during local dev with Ollama/vLLM/Hugging Face (`localhost:11434`, `:8000`, `:8080`), either configure CORS on the local model server or proxy those routes through `server.ts`.
3. **Express + Vite server mounting:**
   - Keep `vite.config.ts` build-only (do not mount Express inside it). Create a `server.ts` entry point running Express with `vite.middlewares` in dev (`"dev": "tsx server.ts"`) and static serving from `dist/` in production (`"start": "node server.ts"`).
   - `express`, `dotenv`, and `@google/genai` are already listed in `package.json`.
4. **Existing `localStorage` keys to replace with backend persistence:**
   - `hi_overview_pinned_apps` (pinned overview modules)
   - `hi_ai_assistant_settings_v1` (assistant routing, ghost opacity, privacy toggles)
   - `hi_ai_ghost_statuses_v1` (accepted/rejected proposal states)
   - `hi_ai_ghost_edits_v1` (user-edited ghost proposal text)
5. **Theme isolation inside `Hi Arch`:**
   - `HiArchWorkspace.tsx` manages its own `darkUi` toggle (defaults to `false`, light chrome) independently of the global `html.dark` shell class. Keep using `darkUi` ternaries inside `HiArchWorkspace.tsx` rather than bare Tailwind `dark:` variants to prevent mismatched dark panels inside light mode.
6. **Build & TypeScript notes:**
   - `tsconfig.json` uses `"noEmit": true`, `"allowImportingTsExtensions": true`, React 19, Vite 8, Tailwind v4 (`@tailwindcss/vite`), and TypeScript 7.
   - `npm run lint` runs `tsc --noEmit` (not ESLint). Unit tests run via `npx --yes tsx --test src/utils/*.test.ts`.
7. **Safety disclaimers & remaining backend scope:**
   - `Hi Struct` calculations are simulated UI previews (not validated structural engineering outputs).
   - `Hi Clinical` patient records, labs, imaging, and calculators use illustrative mock data (not real clinical records or validated medical decisions).
   - `45` references remain `Mode Shell` views and `11` remain `Backend Planned` (`Packages & Registries`, `CRM & ERP`, `Scheduling & Desk`).
8. **Repository & packaging note:**
   - Public dev downloads (`public/human-intelligence-ui.zip` and `public/HUMAN_INTELLIGENCE_UI_SPEC.md`) have been removed from `public/` so production builds (`dist/`) do not expose source archives or internal specs.

---

## 6. Key File Map

```text
src/
├── index.css                       # Obsidian/Navy dark + Studio-White/Navy light design tokens
├── App.tsx                         # Global shell, theme toggle, left rail, FloatingAiPanel, JarvisHudOverlay
├── context/AiWorkspaceContext.tsx  # Persistent AI settings, ghost statuses, chat history, endpoint fetch
├── data/softwareDirectory.ts       # All 159 reference software entries across 4 discipline directories
├── utils/
│   ├── aiAssistEngine.ts           # Proposals, HUD telemetry phase engine, presets, helpers
│   ├── dynamicSketchEngine.ts      # Live dynamic sketches & inline ghost text prediction engine
│   ├── coverageMatrix.ts           # Programmatic 159-reference Coverage Audit Matrix calculator
│   ├── cadParser.ts                # Expanded CAD CLI parser (19 commands/toggles)
│   ├── spreadsheetEngine.ts        # Formula parser/evaluator for Hi Sheets
│   ├── structuralMath.ts           # Eurocode 3 steel & masonry math engine for Hi Struct
│   ├── syntaxHighlight.ts          # Tokenizer for Hi Code
│   └── *.test.ts                   # 32 unit tests (all passing via node:test)
├── components/
│   ├── FloatingAiPanel.tsx         # Hovering right-side AI chat, ghost queue & proxy settings drawer
│   ├── JarvisHudFrame.tsx          # Bottom-right docked morphing SVG phase ring + minimize toggle
│   ├── OverviewHub.tsx             # Command overview hub (showcase hero, workbenches, directory, files)
│   └── QuickOpenModal.tsx          # Cmd/Ctrl+K workspace switcher
└── workspaces/
    ├── developers/HiCodeWorkspace.tsx
    ├── design/{HiVectorWorkspace,HiRasterWorkspace}.tsx
    ├── arch/{HiArchWorkspace,HiCadWorkspace,HiStructWorkspace,HiRenderWorkspace}.tsx
    ├── office/{HiWriterWorkspace,HiSheetsWorkspace,HiSlidesWorkspace}.tsx
    └── medical/{HiClinicalWorkspace,MedicalArchivesPanel}.tsx
```

---

## 7. Running Locally & Verification

```bash
npm install
npm run dev                               # Dev server on http://localhost:3000
npx --yes tsx --test src/utils/*.test.ts  # 32/32 unit tests
npm run lint                              # tsc --noEmit (0 errors)
npm run build                             # Vite production bundle
```
