# Human Intelligence (HI) — Active Development Handoff

**Last updated:** 2026-12-24  
**Repository:** `ernestkibz/HI` (private, attached to HI project, cloned at `/home/antigravity/ernestkibz/HI`)  
**Branch:** `feature/unified-workspaces` (HEAD commit `6b15807`; `main` untouched at `e805c1b`)  
**Working tree:** `app/` untouched. New clean-room spec files created and currently **uncommitted** on `feature/unified-workspaces`.

---

## 1. Strategic Pivot (READ FIRST — OVERRIDES OLD DOCS)

The user issued a **Master Handoff** overriding the earlier `COMBINE → REFACTOR → IMPROVE → UNIFY` strategy in `docs/STRATEGY.md`, `docs/ARCHITECTURE.md`, `docs/INTEGRATION_MATRIX.md`, `docs/COMPLETION_MATRIX.md`, `docs/inventory/*`, and `THIRD_PARTY_NOTICES.md`.

Non-negotiable directives:
1. **Genuinely original software:** Build HI's own frontend, backend, business logic, data models, editing/processing engines, APIs, file formats, settings, and shared infrastructure independently.
2. **~35 upstream repos are REFERENCE ONLY:** Do NOT copy, translate, refactor, embed, or wrap them as hidden engines or sidecar launchers. Ordinary license-compatible third-party libraries are allowed with proper notices.
3. **Full professional depth:** No stripped-down demos, no placeholder buttons, no faked states.
4. **Distinct dark-first UI:** User provided reference `https://dribbble.com/tags/black-website` (and will provide screenshots separately). Seven distinct profession-specific workspaces—not one generic dashboard.
5. **No AI yet:** Zero AI assistants, agents, LLM calls, or AI-dependent workflows in this phase (architecture may stay extensible later).
6. **Clinical jurisdiction = Uganda:** **Synthetic-data-only** until legal, privacy, regulatory, and security gates pass.
7. **Process:** Finish audit/specs/architecture/UI design **before** modifying `app/`. Preserve repo history, upstream submodules, and unrelated user work. Never push directly to `main`.

---

## 2. Environment & Setup State

- Node `v22.23.5`, npm `12.2.2`, Rust/Cargo `1.100.0`, Python `3.12.16`.
- `app/node_modules/` installed via `npm ci --no-audit --no-fund` (132 packages).
- `npx tsc --noEmit` in `app/` **passes**.
- `esbuild@0.25.12` postinstall script was blocked by npm `allowScripts` (enable only if `npm run build` fails).
- `webkit2gtk-4.1` and `gtk+-3.0` dev headers are **not installed** on this Linux VM (needed before `cargo check` / Linux Tauri builds).
- Submodules are **not initialized**; `docs/inventory/` already contains full summaries of all 36 entries / 35 unique repos.
- GitHub: no open PRs or issues.

---

## 3. Completed Work in This Session

### Written & saved on disk (uncommitted)
- [`docs/MASTER_PRODUCT_SPEC.md`](docs/MASTER_PRODUCT_SPEC.md)
- [`docs/specs/01-office.md`](docs/specs/01-office.md)
- [`docs/specs/02-code.md`](docs/specs/02-code.md)
- [`docs/specs/03-design.md`](docs/specs/03-design.md)
- [`docs/specs/04-architecture-drawing.md`](docs/specs/04-architecture-drawing.md)

### Phase A Audit Findings (DO NOT RE-AUDIT — already verified)

#### A. Original HI code worth preserving (with fixes)
- `app/src/lib/csv.ts` (561 LOC): original CSV parser + recursive-descent formula engine (add tests, remove unused `key` at `L174`).
- `app/src/lib/bibtex.ts` (214 LOC): original BibTeX parser/writer + APA/Vancouver/author-year (fix quoted-string escaping `L102`).
- `app/src/lib/markdown.ts` (107 LOC): minimal HTML-escaping renderer (delete duplicate `markdownToRichHtml` in `office-docs.ts:390`).
- `app/src/components/Icon.tsx` (134 LOC): original stroke SVG icons (deduplicate `design` `L55` vs `palette` `L95`).
- `app/src/lib/stats.ts` (179 LOC, currently dead): descriptive stats/Pearson/histogram (fix duplicate-header `indexOf` bug `L106-107`).
- `app/src/components/{Common,HistoryMenu,FileExplorer}.tsx` concepts (remove `window.confirm`, dedupe `bytesToBase64`, validate rename).
- `app/src/styles/app.css` 4 diurnal token concept (`L3-90`), extracted out of the 3,425-line monolith.
- `app/src-tauri/src/lib.rs` snapshot/history & backup-manifest concepts (`L243-430`, `L1434-1583`), split into modules + secured.

#### B. Violations of Independent-Engineering Directive in `app/`
- **draw.io embed:** `lib.rs:1061-1077, 1664-1748` (`start_drawio_server`), `vite.config.ts:8,31-61`, `Office.tsx:784-888`.
- **Synthea jar:** `lib.rs:47-56, 1109-1130, 1815-1896` (`run_synthea`), `Clinical.tsx:316`.
- **Sculta CLI:** `lib.rs:952-970, 1215-1241, 1910-1971` (`run_sculta`), `Design.tsx:495`.
- **IfcOpenShell / rhino3dm Python bridges:** `engines/inspect_model.py`, `engines/model_tools.py`, `lib.rs:1014-1053, 1133-1144, 1750-1803, 1985-2086`, `tauri.conf.json:36-39`, `Architecture.tsx:31`.
- **Quarto CLI:** `lib.rs:1147-1157`, `Research.tsx:755-772`.
- **9 Desktop sidecar launchers (`launch_app`):** `lib.rs:1244-1348, 1974-1983`, `Design.tsx:172-182,209-217`, `Architecture.tsx:63-77` (LibreOffice, GIMP, Krita, Inkscape, Scribus, LibreCAD, FreeCAD, Zotero, JabRef).
- **Ecosystem probes:** `lib.rs:1158-1212`, `Infrastructure.tsx:18-27`, `backend.ts:92-95`.
- **Ordinary npm deps (separate category):** active `react`, `react-dom`, `@tauri-apps/*`, `monaco-editor@0.58.0` (evaluate keep vs custom), `pdfjs-dist@6.5.438`, `docx@9.19.0`, `jszip@3.10.2`, `mammoth@1.13.1`; dead/unused `xlsx@0.18.5` (unmaintained/CVEs — replace!), `pptxgenjs@4.0.1`, `pdf-lib@1.17.1`. Notice gap in `app/public/licenses/`: missing `monaco-editor`, `pdfjs-dist`, `pdf-lib`, `pptxgenjs`, `xlsx`.

#### C. Critical Security Defects in Prototype
1. `tauri.conf.json:24` — `"csp": null`.
2. `lib.rs:846-876` — `run_command` arbitrary `sh -lc` / `cmd /C` execution.
3. `Research.tsx:762` — command injection (`quarto render "${abs}"`).
4. `lib.rs:1974-1983` — `launch_app` spawns arbitrary binary/args.
5. `lib.rs:568-612, 454-504` — unrestricted `list_abs_dir`/`read_abs_text`/`write_abs_text` & import/export without root scoping.
6. `lib.rs:84-108` — `safe_rel()` never `canonicalize()`s (symlink escape).
7. `lib.rs:1709,1726-1729` — draw.io server traversal + `Access-Control-Allow-Origin: *`; `vite.config.ts:41` `startsWith` missing `path.sep`.
8. `Office.tsx:839` (`postMessage` `'*'`), `Office.tsx:394` (`dangerouslySetInnerHTML` unsanitized), `Research.tsx:729` (unescaped `<title>`).
9. `lib.rs:1364-1393,1603-1662` — SSRF; `Cargo.toml:22` declares `ureq` with `default-features = false` and **NO TLS feature** (HTTPS fails at runtime!).
10. `lib.rs:1516-1583` — `restore_backup` zip bomb risk; `create_backup` unencrypted plaintext.
11. `lib.rs:839` — `git_switch_branch` missing `--` before branch name.

#### D. Key Bugs, Dead Code & Architecture Gaps
- Dead files: `office-sheets.ts`, `office-slides.ts`, `pdf-annotate.ts`, `stats.ts`, `engines/model_tools.py`.
- Dead Rust commands (3 of 38): `http_request`, `create_model`, `model_takeoff`.
- Dead context items: `searchAllWorkspaces`, `OverlayName 'assistant'`, `prefs.autoSave`, `timers` writes.
- Bugs: `transfer_workspace_file` CWD check (`lib.rs:537`); `rename_workspace_entry` drops `.history` (`lib.rs:352-371`); ms-timestamp snapshot collisions (`lib.rs:270`); `repo_root()` uses `env!("CARGO_MANIFEST_DIR")` (`lib.rs:37-58`); probes `python` not `python3`; `Clinical.tsx:241-247` writes inside `setAudit` updater; `Office.tsx:336` uses deprecated `document.execCommand`; `office-docs.ts:289-290` drops combined ODT inline styles; `office-slides.ts:152-154` inverted box height; `pdf-annotate.ts:29-34` `asciiFold` destroys Unicode/Luganda/Swahili; `model_tools.py:231` zero-length wall & `fail()` exits `0`; `Code.tsx:446` drops empty diff lines.
- Gaps: zero tests/lint (`tsconfig.json` disables `noUnusedLocals`/`noUnusedParameters`), zero SQLite/FTS5 index, zero IPC event streaming/job cancellation, zero PTY terminal, zero real undo/redo stack, zero multi-window, zero plugin bus, `localStorage`-based prefs/mock fallback mixed into `backend.ts`.

#### E. Dribbble Dark UI Reference Findings (`https://dribbble.com/tags/black-website`)
Inspected 7 shots (incl. Lumen, AutoDealer, Cracker, G:PLATFORM, AE Solar, ICG Chat, Tract-Pay):
- **Palette direction (translates well):** Stepped matte obsidian `#07080A` (shell) → `#0F1115` (workspace) → `#181A20` (elevated) → `#22252D` (active/hover); `1px` hairlines `#242730` / `rgba(255,255,255,0.08–0.14)`; primary ink `#F4F5F7`, secondary `#8A909B`, muted `#5E6470`. Restrained single functional accent per mode (avoid rainbow panels).
- **Layout & surfaces:** Multi-pane desktop anatomy (slim rail + contextual sidebar + main canvas + optional inspector), cardless vertical lists, key-value spec tables with tabular numbers, crisp `1px` ghost pills. Very restrained glow (flat matte contrast).
- **AVOID for desktop productivity:** bright white/pastel floating islands on pitch-black (halation), iridescent 3D backdrops/hero photography, oversized tight uppercase display headers, low-contrast translucent glass pills over busy content, chunky pastel action tiles.
- Keep optional **time-of-day diurnal themes** (Obsidian/Night default + Dusk/Evening, Afternoon, Morning paper) per user's Settings requirement.

#### F. Uganda Clinical Regulatory Research (Verified)
- **Data Protection and Privacy Act, 2019 (Cap. 97)** enforced by **PDPO** (under NITA-U).
- **April 2026:** Uganda Ministry of Health ordered hospitals/district health offices to appoint a **DPO** and register with PDPO within 60 days, plus adopt security & retention policies.
- **November 2026:** PDPO issued Annual Compliance Report mandate + **Data Protection and Privacy Audit and Inspection Manual**.
- Technical design requirements for future patient-data readiness: consent & minor/guardian consent, 30-day DSAR export, tamper-evident hash-chained audit logs, retention/erasure, encryption at rest, cross-border flags, RBAC/MFA/session timeouts, break-glass access, breach reporting workflow.
- **Uganda MoH standards (DH-ASK / HIE):** **HL7 FHIR** exchange, **eHMIS / DHIS2** monthly reporting (HMIS 105/108), **ICD-11** coding, **FAIR** data principles, Uganda administrative hierarchy (district/sub-county/parish/village) & NIN identifier model (currently **synthetic-data-only**).

#### G. Reference Inventory Totals (`docs/inventory/`)
- 36 workspace entries / 35 unique repos (Nextcloud shared; `wrong-nebula/sculta` added beyond original 34). All 8 files in `docs/inventory/` currently contain old reuse/embed/sidecar framing and must be reframed as **reference only**.

---

## 4. Exact Next Steps for Next Gemini Session

1. **Finish remaining 3 workspace specs:**
   - `docs/specs/05-research.md` (Zotero/JabRef/PDF.js/Hypothesis/Quarto capabilities, robust Unicode selectors, Crossref/OpenAlex opt-in fetchers, stats/notebooks, publishing)
   - `docs/specs/06-clinical.md` (OpenEMR/OpenMRS/Synthea/OpenELIS/Orthanc capabilities, **Uganda DPPA 2019 / MoH / FHIR / DHIS2 / ICD-11**, strict **synthetic-data-only** enforcement, native synthetic generator replacing Synthea jar)
   - `docs/specs/07-shared-infrastructure.md` (`.hi-proj` storage, SQLite WAL + FTS5 index, identity/RBAC/OS keychain, encrypted backups, sync/WebDAV/P2P, workflow automation engine, event bus, settings hierarchy, WASM plugin host, diagnostics)
2. **Write remaining Phase B–D docs:**
   - `docs/ARCHITECTURE.md` (rewrite for clean-room modular Rust kernel + Tauri 2 + React/WebGPU workbench, zero embedded reference apps)
   - `docs/BACKEND_DATA_ARCHITECTURE.md` (crate split, IPC contracts, event streaming, SQLite schema, encryption, security fixes for all 11 defects above)
   - `docs/UI_UX_SPEC.md` (HI Obsidian + diurnal themes, 7 distinct profession-specific workspace layouts, full settings architecture)
   - `docs/ROADMAP.md` (M0 Security & Foundation → M8 Verification & Packaging)
   - `docs/VERIFICATION_LOG.md` (baseline audit record + future test matrix)
3. **Reframe governance docs:**
   - Update `docs/STRATEGY.md`, `docs/INTEGRATION_MATRIX.md`, `docs/COMPLETION_MATRIX.md` (honest clean-room grading), and `THIRD_PARTY_NOTICES.md` (add missing notices, flag `xlsx@0.18.5` removal).
4. **Commit docs on `feature/unified-workspaces`** (do NOT push to `main`).
5. **Wait for user screenshots / priority confirmation** before starting **Milestone M0 (Phase E — Reconstruct)** in `app/`.
