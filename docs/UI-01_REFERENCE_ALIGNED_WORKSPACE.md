# UI-01 — Reference-aligned unified workspace experience

**Status:** Implemented and locally verified on the feature branch; native Windows desktop acceptance is not complete.  
**Branch:** `freepi/ui-01-reference-aligned-workspace-experience`, created from the completed S5 profile-creation recovery commit `fa1b7f38fd67b309b65af3be58b6eee642830b50`.  
**Implementation commit:** `e1280ec8188ed2aab65929984eec358e0d0cc913`.  
**Security prerequisite:** Stage 1 remains separately recorded in `HANDOFF.md` and in commit `fa1b7f3`. UI-01 is not merged into `main` and does not change S5 audit or profile-creation authority.  
**Owner:** HI lead engineering agent. **Reference:** `C:\Users\earne\Downloads\HI\ui-reference\` (worked copy outside this branch; study only).

This record covers the UI foundation and representative integration requested for UI-01. It does not claim that every workspace has been recomposed to the reference layout, and it does not claim native Windows acceptance.

## 1. Reference inspection

The reference was read recursively from its source tree. No reference source, images, demo records, branding, or protected expression was copied into HI. The following files were inspected for structure, design language, and interaction behaviour:

| Area | Reference files inspected |
| --- | --- |
| Package and handoff | `HANDOFF.md`, `package.json`, `vite.config.ts` |
| Shell and workspace flows | `src/App.tsx`, `src/main.tsx` |
| Design tokens and motion | `src/index.css` |
| Components | `src/components/TopBar.tsx`, `FlipCollageCard.tsx`, `CardVisual.tsx`, `CardExpandModal.tsx`, `DeckView.tsx`, `ComponentsView.tsx`, `GuideView.tsx` |
| Data and state | `src/data/workspaces.ts`, `src/types/workspace.ts`, `src/lib/workspaceState.ts`, `src/lib/workspaceState.test.ts` |

Reference SHA-256 (source inspection record):

- `HANDOFF.md` — `2855168bab09991c5145051ae5ae6a67f300e7b22b26610d562f1ba5b8ef0541`
- `src/App.tsx` — `d691729adf118c33dbd1049747fd6bbe7b353fc77c4e523402210c816c55c3de`
- `src/index.css` — `d6c9396a710a42749b7122a70df95f83e6aae7a945fd1753e0f67a3938490e6d`
- `src/components/TopBar.tsx` — `1b3a75ed675ea2063d33468b79cb0f58703282868d034fa887701225b62f9aaa`
- `src/components/FlipCollageCard.tsx` — `f8c5809a9e4cfc7a2d17d33c8ee782c6d1142687ef25acd28636f3f5d227f324`
- `src/components/CardExpandModal.tsx` — `b77f5b56e1307dcd0a36956c53b71ab11017928b5b47a0b4a40902192232647c`
- `src/components/DeckView.tsx` — `9a9f2ca013632a409cc4915bbf623d580392a34e38207d1e4c7da0c9551039de`
- `src/lib/workspaceState.ts` — `fd8b6e0c8b56a233fdcff51224f1914222d7ff2edac2e95855fa7e23cc8f16fe`

The reference uses React 19, Tailwind CSS v4, and `lucide-react`, and self-hosted Google font families in its demo package. HI keeps its React 18, TypeScript, Vite, and plain-CSS architecture. The three font families are bundled as OFL-licensed WOFF2 assets with their license texts; no Tailwind or icon package was added.

## 2. Reference-to-HI mapping

| Reference element | HI equivalent | Surface | Existing HI implementation | UI-01 decision | Dependency / verification |
| --- | --- | --- | --- | --- | --- |
| `TopBar` brand, primary action, and workspace tabs | Topbar shell with HI wordmark, horizontal workspace navigation, search/command trigger, engine status, theme, help and settings | Unified shell for all environments | Existing left rail plus topbar actions, command palette, overlays | Replaced the rail with a topbar shell; retained command/overlay behaviour | HI React/CSS only; keyboard and viewport checks |
| Reference workspace definitions and discipline switching | `WORKSPACES` driven navigation and atlas cards | Home / overview, all workspaces | Existing `WORKSPACES`, workspace IDs and file context | Added data-driven overview primitives and used real capability metadata | No demo data imported |
| `FlipCollageCard` and `CardVisual` | `WorkspaceAtlas` CSS card with front, flipped specification side and CSS artwork | Home / overview and future workspace views | Existing workspace cards | Implemented accessible flip controls and an inspector action; no reference code copied | Keyboard, pointer and reduced-motion checks |
| `CardExpandModal` | Workspace inspector dialog with description, capabilities, real loaded state and enter action | Home / overview and reusable in later workspace views | Existing modal patterns | Added as shared primitive with Escape/focus handling | Native dialog role, focus path, viewport checks |
| `DeckView` fanned deck and cycle controls | Not added as a product surface in this slice | Future workspace "pinned work" surface | No existing deck equivalent | Deferred; do not fabricate deck state | Future task with real pinned/active records |
| Index/table view | "Recent work" index table using real recent files | Home / overview | Existing `recent-list` | Replaced with a reference-style index, with real open actions | Clicking rows must pass through the existing context/file open path |
| Checklist and note persistence from demo data | Not represented as fake local task state | Future checklist/task surface | No shared checklist model exists | Deferred; capability specifications are shown as read-only metadata where used | Must not invent completion |
| `ComponentsView` and `GuideView` | Shared design-system rules and existing help/command surfaces | Developer record and Help overlay | Existing help topics and settings | No demo gallery added as a product page; design primitives are documented and reused | Documentation review |
| Day/light/dark theme controls | Obsidian reference theme plus preserved morning, afternoon, evening and night themes | Settings, command palette and shell cycle | Existing four themes and persisted preferences | Added an Obsidian default for new sessions without removing existing themes | Theme selection/persistence checks |
| Dot-grid canvas, 3D flip, tilt, modal entrance and reduced-motion rules | Scoped `.hi-` / `.atlas-` CSS with focus-visible and reduced-motion support | Shell and overview | Existing `app.css` design system | Added original CSS tokens and contained motion; preserved light-theme legibility | Browser visual checks |

## 3. Architecture delivered

UI-01 is an additive design layer rather than a replacement of HI's capability boundaries. The sequence is:

1. **Theme and typography layer** — a fifth `obsidian` theme and self-hosted font faces. Theme selection remains inside the existing typed preference system, so the UI does not introduce a second theme store.
2. **Shell layer** — a topbar consumes the same `WORKSPACES`, preferences, engine readiness, search, overlay and notification APIs as before. It changes navigation presentation, not backend authority.
3. **Overview layer** — a new home composition uses data already held by `AppProvider` and workspace definitions. Cards, flips, inspection and recent-file rows are display/navigation controls; they do not replace file or engine operations.
4. **Workspace layers** — the existing seven workspace implementations keep their file explorers, tool tabs, canvases and dialogs. They inherit the unified shell and tokens. Workspace-specific layouts are intentionally preserved rather than flattened into one screen.
5. **Shared primitives** — reusable atlas/card pieces are data-driven and kept separate from the home page, leaving a clear extension path for workspace-specific views.

## 4. Implementation inventory

| Area | Files | What was implemented |
| --- | --- | --- |
| Unified shell | `app/src/components/AppShell.tsx`, `app/src/styles/app.css` | Replaced the left rail with a reference-aligned topbar: HI brand, Home plus seven workspace destinations, command search trigger, engine readiness, theme cycle, Help and Settings. Existing overlays, keyboard shortcuts, notifications and status bar are retained. |
| Theme and typography | `app/src/lib/types.ts`, `app/src/lib/context.tsx`, `app/index.html`, `app/src/components/Overlays.tsx`, `app/src/styles/app.css` | Added the `obsidian` theme as the default for new sessions while preserving Morning, Afternoon, Evening and Night. Added self-hosted Bricolage Grotesque, Plus Jakarta Sans and JetBrains Mono font faces and their Obsidian tokens. Existing saved theme preferences continue to load. |
| Workspace atlas | `app/src/components/WorkspaceAtlas.tsx` | New reusable `AtlasArtwork`, `WorkspaceAtlas` and `WorkspaceInspector` exports. Cards have CSS-drawn discipline artwork, accessible front/back faces, a 3D flip, an explicit inspect action and keyboard focus moved to the newly visible face after a flip. |
| Home overview | `app/src/workspaces/Home.tsx` | Reference-aligned hero, real workspace count, engine readiness, recent-file count, atlas, recent-work index, readiness panel and inspector. Entry and resume actions call the existing workspace and file-opening APIs. |
| Recent-work integration | `app/src/components/FileExplorer.tsx` | Opening a file from any shared file explorer now records it in HI's persisted recent-work context, so the new Home index reflects real opens rather than placeholder data. |
| Workspace inheritance | `app/src/workspaces/Code.tsx` and existing workspace pages | The seven workspaces keep their own operating layouts and inherit the unified shell and theme. Code's dark-token check now recognises Obsidian. |
| Motion and responsive rules | `app/src/styles/app.css` | Added scoped focus-visible treatment, reduced-motion rules, and desktop breakpoints. The topbar was checked down to 860 px; no horizontal document overflow was present at 1366, 1440 or 1920 px. |
| Licensing and records | `THIRD_PARTY_NOTICES.md`, `docs/ORIGINALITY_DEPENDENCY_AUDIT.md`, `docs/SPRINT_ROADMAP.md`, `docs/UX_AND_INTERFACE_PLAN.md`, `docs/WORKSPACE_FEATURE_INVENTORY.md`, this record | Recorded the three OFL font licenses, reference-to-HI design mapping, sprint placement, UX changes and feature-inventory impact. No reference source, demo data, upstream component or icon package was added. |

## 5. Verification

Verification was run on 2026-12-28 against the feature branch in the Windows worktree. It is frontend, browser-preview and Rust-suite verification, not a native Windows desktop acceptance run.

| Check | Result |
| --- | --- |
| `npm test` | PASS — 87 tests, 87 passed, 0 failed. |
| `npm run build` | PASS — `tsc --noEmit` clean; Vite 6.4.6 transformed 602 modules and produced the production bundle. The generated `dist/index.html` carries the correct title and the production bundle includes the bundled font files. |
| `cargo test --all-targets` | PASS — 63 tests, 63 passed, 0 failed, 0 ignored. Rust reported unused-code and unused-mutability warnings; no Rust source was changed by UI-01. |
| `cargo fmt --all -- --check` | PASS — no formatting changes required. |
| Clippy | Not available on the installed stable Rust toolchain; this was already recorded for the S5 recovery work and no Rust logic changed here. |

Browser interaction checks used the local Vite preview in Chromium at 1366×768, 1440×900 and 1920×1080. The checks covered:

- All eight topbar destinations render their corresponding workspace; the Home overview remains the default.
- Navigation, theme cycling, Help, Settings and the command palette open through their shared context APIs.
- Theme selection persists after reload. The Settings overlay offers Obsidian and the preserved themes.
- A workspace card flips with a pointer and with Enter. After a keyboard flip, focus moves to the visible face instead of remaining on an `aria-hidden` face.
- The inspector opens with a pointer, exposes all workspaces through Previous/Next and arrow keys, and closes with Escape. Repeated Tab presses stayed inside the dialog; closing restored focus to the inspect control.
- Opening a file from the Office file explorer records it in the persisted recent-work store and displays it on Home. A reload of the Home view retains recent entries.
- At 1366 px, 1440 px, 1920 px, 1024 px and 860 px, the topbar and document width did not overflow horizontally.

Visual evidence (each file is a browser preview screenshot, not native-window capture):

- `docs/screenshots/ui-01/home-1366x768.png` — default Obsidian home (also the at-rest reference for the smaller desktop viewport).
- `docs/screenshots/ui-01/home-1440x900.png` — home at the 1440×900 desktop size.
- `docs/screenshots/ui-01/home-1920x1080.png` — home at 1920×1080.
- `docs/screenshots/ui-01/home-atlas-1366x768.png` — atlas section after scrolling.
- `docs/screenshots/ui-01/office-card-flipped-1366x768.png` — Office card flipped by pointer.
- `docs/screenshots/ui-01/office-card-flipped-keyboard-1920x1080.png` — keyboard flip evidence.
- `docs/screenshots/ui-01/inspector-code-1366x768.png` — Code inspector with capabilities, facts and actions.
- `docs/screenshots/ui-01/inspector-design-1366x768.png` — Code inspector after ArrowRight navigation to Design.
- `docs/screenshots/ui-01/home-morning-1920x1080.png` — the preserved Morning light theme using the same unified overview.

Observed at review time: some secondary labels and topbar utility text are intentionally muted; at small desktop heights the lower atlas row needs a scroll. No content overlap or horizontal clipping was observed in the tested layouts.

## 6. Remaining migration and limitations

- Deep workspace recomposition (Office ribbon/page navigation, Code panels, Design modes, Architecture model trees, Research reading/writing composition, Clinical patient context, Infrastructure service detail) remains future work. UI-01 supplies the shell, tokens, and reusable overview primitives that future slices can consume.
- The reference deck and checklist demo flows were not added because HI has no corresponding real persisted task/pin model in this slice.
- Browser preview verification is not a native Windows acceptance run. Tauri release packaging and native desktop workflows remain outstanding.
- The reference and HI use different React and CSS foundations. The visual language was adapted, not copied: HI remains React 18 with the existing HI CSS system.
