# HI Workspace UI audit and upgrade log

Baseline: 2026-12-29, checked in the browser preview (Vite dev server, 1440×900).
Most increments below were verified in that preview only; the native Tauri
window was verified once in Increment 18 (see that section). Screenshots live in
`docs/screenshots/ui-upgrade/`.

## Acceptance standard

HI must provide professional, comfortable, genuinely usable working
environments: discipline-appropriate canvases, ribbons and toolbars, resizable
and persistent panels, contextual inspectors, library/project browsers,
keyboard workflows, and honest states for unbuilt capabilities.

## Baseline findings (before any change)

| Workspace | Finding |
| --- | --- |
| Office | Generic centred "Start a document" hero; module strip is the only toolbar; no document tabs, inspector or status bar. |
| Code | Centred "Open a file to edit" hero; editor appears only after a file is opened; no project explorer chrome beyond the file list, no status bar. |
| Design | Fixed 268 px sidebar, asset grid and 330 px inspector hard-coded; preview lives inside the inspector; no zoom/stage, no search/filter; stale "planned" sidecar contradicts shipped engines; mojibake in labels. |
| Architecture Drawing | Two viewer toolbars stacked vertically with mostly bare centre; "Model review" has no viewport framing; sidebar fixed. |
| Research | Dense but unbounded library column; centre is a centred empty state; no resizable panes or status bar. |
| Clinical | Whole workspace is a centred "synthetic records only" card; no working chrome until acknowledgment. |

Common issues: fixed pane widths, low information density, tiny module tabs
with a visible horizontal scrollbar, mixed typographic scale, and prototype-like
"developer notes" in the inspector rails.

## Increment 1 — Design and Architecture Drawing (2026-12-29)

### New shared workbench primitives

- `app/src/components/Workbench.tsx`
  - `usePersistedSize(key, initial, min, max)` — clamped, rounded panel size
    persisted under `hi.workbench.v1.<key>` in local storage.
  - `PaneResizer` — accessible splitter (`role="separator"`, `aria-valuenow`,
    `tabIndex=0`): pointer drag, `ArrowLeft/Right` (Shift for 3× step),
    `Home/End`, double-click and `Enter` reset.
- `app/src/styles/workbench.css` — panel grammar (library / stage / inspector),
  resizer styling, checkerboard stage viewport, stage toolbar and status bar,
  Architecture segmented viewport switch, framed viewport empty states.

### Design

- Assets is now a three-pane studio: filterable asset library (resizable,
  keyboard arrow navigation with `role="listbox"`), central preview stage on a
  checkerboard with zoom (−/+/Fit, `+`/`-`/`0` keys) and a status bar
  (format, dimensions, file size, swatch count, zoom), and the inspector
  (resizable) with the palette and colour library.
- The file sidebar is resizable; all three widths persist.
- Removed the stale "Design engines — planned" sidecar and mojibake labels
  (`·`, `×`).

### Architecture Drawing

- Model review now has a segmented IFC / Mesh viewport switch and one framed
  viewport at a time instead of two stacked toolbars.
- IFC and mesh viewports get a framed empty state listing the supported
  formats; the file sidebar is resizable and persistent.
- Module strip scrolls horizontally without a visible scrollbar.

### Verification

- Browser preview at 1440×900: before/after captured for both workspaces.
- Keyboard: focused the library splitter and pressed `ArrowRight` twice; library
  width moved 264 → 296 and `hi.workbench.v1.design.library` stored `296`.
- `npx tsc --noEmit` clean; `node --test tests/*.test.ts` 372 passed.
- Native Tauri window: not verified (WebView2 unavailable in this environment).

## Remaining gaps (current at Increment 13)

The earlier list here (Office/Code/Research/Clinical still on pre-upgrade
shells; no reset-layout command) was superseded by Increments 2–13 and is kept
only as a note. Open items now:

- Native desktop verification: performed once in Increment 18 after pointing
  `WEBVIEW2_USER_DATA_FOLDER` at a fresh folder (the default WebView2 data
  folder was locked). Startup, rendering and a mouse-driven module switch were
  confirmed; deeper native interaction passes are still light.
- Code's tab close control is still a nested `span role="button"` inside the
  tab button; only Enter closes from the keyboard. (Fixed in Increment 15.)
- Overflow buttons on the module bar are pointer-only (the tabs themselves stay
  reachable by Tab + arrow keys).
- Narrow-width caps for the Design studio are CSS-only; persisted widths return
  when the window widens again.
- Arrow navigation in the Research reference list and Clinical patient list
  moves the selection but does not move focus into the detail area.
- Deeper module surfaces inside Research (citations/publishing/review) and
  Clinical (orders/labs, imaging, reports) were not re-audited for layout after
  the shared changes.
- The legacy `SheetsTool` in `Office.tsx` is dead code left in place; the live
  spreadsheet UI is `components/SpreadsheetEditor.tsx`.

## Increment 2 — Office, Code, Research, Clinical (2026-12-29)

All four workspaces now use the shared resizable panel: the file / project /
cohort sidebar is sized by `usePersistedSize` and can be dragged or moved with
the keyboard; the width persists per workspace.

| Workspace | Persistence key | Default | Range |
| --- | --- | --- | --- |
| Office | `hi.workbench.v1.office.sidebar` | 268 | 200–460 |
| Code | `hi.workbench.v1.code.sidebar` | 300 | 220–520 |
| Research | `hi.workbench.v1.research.sidebar` | 268 | 200–460 |
| Clinical | `hi.workbench.v1.clinical.sidebar` | 300 | 220–480 |

Code's empty editor state also gained a real **Open folder** action that calls
the same project-folder picker as the explorer toolbar.

### Honest limits of this increment

- The four workspaces still show centred empty states; their surface-level
  layout (document tabs, inspector, stage chrome) is materially less developed
  than Design and Architecture and is the next work item.
- Clinical's start gate and Research's reference library were left as they were.
- Verification in this increment was browser preview at 1440×900 plus
  `tsc --noEmit`; native desktop was not verified.

## Increment 3 — Office and Research start surfaces (2026-12-29)

- **Office · Documents** no longer shows a centred hero. The start surface has a
  template gallery (Blank, Letter, Report, Resume, Invoice, Meeting Minutes,
  Project Brief — the real `listBuiltinTemplates()` list, selectable, applied to
  DOCX/ODT creation), the three create actions, and a list of the workspace's
  Markdown/DOCX/ODT documents that opens them on click.
- **Research · Writing** uses the same start surface: "New note" plus a list of
  the workspace's writable notes that opens them.
- New shared styles `.start-surface`, `.start-head`, `.start-grid`,
  `.start-card`, `.template-grid`, `.template-card`, `.start-list`, `.start-row`
  in `app/src/styles/workbench.css` (single column below 1100 px).
- After screenshots: `office-start.png`, `research-writing-start.png`.

### Honest limits of this increment

- The blank content area below the start cards is intentional (empty workspace),
  but the surface does not yet offer a "recent" list across other modules.
- Clinical and Code surfaces were unchanged in this increment.

## Increment 4 — Code status bar and global layout reset (2026-12-29)

- **Code status bar** now reports live file state instead of static text: file
  name, language, cursor line/column, line count and Saved/Unsaved (unsaved in
  the warning colour), with the project path pushed to the right.
- **Command palette → Panels → Reset workspace panel layout** clears every
  `hi.workbench.v1.*` entry and reloads, restoring all default panel widths.
  This gives every workspace a one-command layout reset.
- After screenshot: `code-editor-status.png`.

### Honest limits of this increment

- The reset command reloads the window (it does not restore widths in place).
- Clinical's start gate and the remaining module-level surfaces are unchanged.

## Increment 5 — Clinical cohort start surface and Office Sheets (2026-12-29)

- **Clinical** no longer dead-ends on a centred "Synthetic cohort" notice. With
  no cohort loaded, the patients area is a start surface that states the
  synthetic-only constraint honestly, gives the three steps to load a cohort
  (export, place under `synthea/<name>/csv/`, reload), lists the seven CSV
  files the loader reads, and offers a working **Reload cohort** button wired to
  the existing `reload()` loader. The long "generator not yet available" box in
  the sidebar was condensed to two lines.
- **Office · Spreadsheets**: the real empty state lives in
  `components/SpreadsheetEditor.tsx` (the `SheetsTool` function in Office.tsx is
  unused legacy and was left untouched). It is now the same start surface:
  new workbook / new CSV / import actions, plus a "Sheets in this workspace"
  list (e.g. `Budget.csv`) that opens the workbook on click.
- After screenshots: `clinical-cohort-start.png`, `office-sheets-start.png`.

### Honest limits of this increment

- Presentation, PDF, diagram and relational-data empty states still use the
  older centred card.
- The unused `SheetsTool` function in `Office.tsx` remains dead code; removing
  it was out of scope for a UI change.

## Increment 6 — Office Relational data and PDF start surfaces (2026-12-29)

- **Relational data**: the start surface lists the workspace's `.hidb`/`.json`
  databases (open on click) beside the New database and Import actions; the
  description of what a database holds is unchanged.
- **PDF reader**: the empty state is now a start surface listing the
  workspace's PDFs (opens on click) plus an "Annotations" card; Upload came from
  the workspace files list, which the card still points at.
- After screenshots: `office-relational-start.png`, `office-pdf-start.png`.
  Presentations already had its own richer empty state and was left as is.

### Honest limits of this increment

- Diagrams still show the older centred card (the diagram panel's own empty
  state when no file is selected).
- Research's PDF module shares the same older empty state and is not changed
  yet.

## Increment 7 — Diagrams and Research PDF start surfaces, annotations wrap (2026-12-29)

- **Office · Diagrams**: the empty state is now the shared start surface with
  New diagram / Import diagram and a workspace diagram list (`.hidiagram`,
  `.drawio`, `.xml`). The hidden file input no longer leaks as a raw browser
  control inside the surface (`.start-surface .hidden-input`).
- **Research · PDF reader**: the no-PDF state is a start surface that adapts to
  whether PDFs exist (select-one vs. import prompt) and lists up to 12 PDFs to
  open.
- **Annotations pane header**: `Import XFDF` / `Export XFDF` were clipped at
  the pane edge; the header now wraps its actions inside the pane.
- After screenshots: `office-diagrams-start.png`, `research-pdf-start.png`.

### Honest limits of this increment

- The remaining `EmptyState` on diagram parse failure is intentional (error, not
  an empty-start state) and was not restyled.
- Other panes with long headers were not audited for the same clipping issue.

## Increment 8 — Research reference library resizable list (2026-12-29)

- The Research reference library's list/detail split now has the shared
  `PaneResizer` between the panes: drag, arrow keys, Shift ×3, Home/End and
  Enter/double-click reset. Width persists at
  `hi.workbench.v1.research.references` (default 330, range 240–620).
- Verified in browser preview: focusing the separator and pressing ArrowRight
  twice moved the list from 330 to 362 and stored `"362"` in local storage.
- After screenshot: `research-library-resizable.png`.

### Honest limits of this increment

- The list pane still has no keyboard listbox navigation (rows are plain
  buttons in tab order).

## Increment 9 — Reference list keyboard listbox (2026-12-29)

- The reference list is a real listbox: `role="listbox"` on the scroll region
  (focusable), `role="option"` + `aria-selected` on rows, and ArrowUp /
  ArrowDown / Home / End move the selection (the detail pane follows it).
- Verified in the browser preview: two ArrowDown presses selected the second
  reference ("Evidence and Archives") and the detail pane showed it.
- After screenshot: `research-library-keyboard.png`.

### Honest limits of this increment

- Arrow navigation does not auto-focus the detail pane; Tab does.

## Increment 10 — Responsive check of the Design studio (2026-12-29)

- At 1024 px wide the Design studio crushed the preview stage to roughly
  130 px (the three fixed panes left no room). Below 1150 px the library now
  narrows to 200 px and the inspector to 244 px, giving the stage ~290 px at
  1024. Defaults at 1440 px are unchanged (library 264, inspector 336,
  stage 551).
- Verified with `agent-browser set viewport 1024 768` and a 1440 re-check;
  screenshot `design-1024.png`.

### Honest limits of this increment

- The narrow-width rule is CSS-only: it caps what the user can drag the
  library/inspector to at those widths, and the persisted width returns when
  the window is widened again.
- The module tab strip at 1024 still scrolls horizontally with a hidden
  scrollbar (no overflow affordance yet).

## Increment 11 — Module tab strip overflow affordance (2026-12-29)

- `WorkspaceModuleBar` measures its tab strip (scroll + ResizeObserver) and
  shows chevron buttons on whichever side has hidden tabs; clicking scrolls
  180 px. The selected tab is scrolled into view whenever the active module
  changes (keyboard or click).
- Verified at 1024 px in Office: one right button initially (scrollWidth 961,
  clientWidth 677), clicking moved scrollLeft to 180 and both buttons appeared.
  At 1440 the Office strip still overflows (961 vs 911), so the affordance
  correctly remains.
- After screenshot: `module-tab-overflow.png`.

### Honest limits of this increment

- The overflow buttons are mouse/touch only (the tab strip itself remains
  reachable by Tab + arrow keys).
- The buttons are not announced as a live region; they simply appear/disappear.

## Increment 12 — Code open-file tab strip semantics (2026-12-29)

- The Code editor's open-file tabs are a real `tablist` (`role="tab"`,
  `aria-selected`) and ArrowLeft / ArrowRight / Home / End switch files with
  focus following the active tab.
- Each tab's close control gained an `aria-label` (`Close <file>`), which it
  previously lacked despite being a focusable control.
- Verified in the browser preview with `README.md` and `main.ts` open:
  focusing the active tab and pressing ArrowLeft switched to README.md and
  moved focus with it.
- After screenshot: `code-tabs-keyboard.png`.

### Honest limits of this increment

- The nested close control remains a `span role="button"` inside the tab
  button (existing structure); a full restructure to a non-nested control was
  not done.
- Only Enter closes a tab from the keyboard; Delete/Backspace were left to the
  editor.

## Increment 13 — Clinical patient list as a keyboard listbox (2026-12-29)

- The synthetic-patient list is an ARIA listbox (`role="listbox"` on the
  focusable list, `role="option"` + `aria-selected` on rows). ArrowUp /
  ArrowDown / Home / End select a patient and the chart follows.
- Verified in browser preview with a seeded 3-patient synthea CSV folder:
  ArrowDown moved Ada → Alan → Grace, ArrowUp back to Alan, Home to Ada, End
  to Grace, each time updating the chart identity and counts.
- After screenshot: `clinical-patient-listbox.png`.

### Honest limits of this increment

- The preview cohort was seeded into the browser's local workspace store just
  for this check; it is not committed test data.
- List selection does not move focus into the chart; Tab does.

## Increment 14 — Clinical chart section tabs and refreshed gap list (2026-12-29)

- The patient chart's section tabs (Overview … Clinical notes) are now an ARIA
  tablist with a labelled tabpanel: ArrowLeft / ArrowRight / Home / End switch
  sections with focus following, and roving `tabIndex` keeps only the active
  tab in the tab order.
- Verified in the browser preview: from Overview, ArrowRight switched to
  Encounters (focus and `aria-labelledby` followed), Home returned to Overview.
- The stale "Remaining gaps" block in this document was replaced with the
  current open list (native WebView2 verification still outstanding, nested
  close control, CSS-only width caps, etc.).
- After screenshot: `clinical-chart-tabs.png`.

## Increment 15 — Code tab chip restructure (2026-12-29)

- Each open-file tab is now an `editor-tab-chip` container holding two sibling
  buttons: the `role="tab"` selector and a real `<button>` close control. This
  removes the invalid nested-interactive markup (`span role="button"` inside a
  button) and makes the close control a normal focusable button with a
  focus-visible outline.
- Styling moved to the chip (background, border, hover/active) with the inner
  buttons transparent, so the visual result is unchanged.
- Verified in browser preview with `README.md` and `main.ts` open: ArrowLeft
  still switched tabs with focus following, and clicking the close button
  removed that tab (2 chips → 1).
- After screenshot: `code-tab-chip.png`.

### Honest limits of this increment

- The tab strip still fits each tab name with `white-space: nowrap`; long names
  are clipped by the strip rather than ellipsised.

## Increment 16 — Module surface audit and workspace shortcuts (2026-12-29)

**Audit of deeper module surfaces** (screenshots in `docs/screenshots/ui-upgrade/`):

- Research → Citations and Publishing: honest `ModulePlaceholder` panels that
  read capability records from the manifest (RS-7 Partial, RS-8 Unavailable).
  No fake controls, no layout issues. `research-citations.png`,
  `research-publishing.png`.
- Clinical → Orders & labs: honest placeholder listing CL-6 and CL-13 as
  Planned. `clinical-orders.png`.
- Architecture → Model review: working IFC/mesh review with an honest
  `viewer-empty` state and labelled selectors. `arch-models.png`.
- Conclusion: no placeholder presents itself as a working capability; these
  panels were left as they are.

**Workspace shortcuts:**

- Added global Alt+0…6 (0 = Home, 1 = Office … 6 = Clinical) in the app shell
  and appended the shortcut to each navigation item's tooltip. The command
  palette already had equivalent "Go to <workspace>" entries.
- Verified in browser preview: Alt+0 → Home, Alt+3 → Design, Alt+6 → Clinical.
  `workspace-shortcut.png`.

### Honest limits of this increment

- Shortcuts are not listed in the in-app Help panel.
- The shortcuts use Alt+digit because Ctrl+digit is reserved by browsers.

## Increment 17 — Shortcut reference in Help (2026-12-29)

- The Help panel's Keyboard shortcuts table now documents the workspace
  shortcuts (Alt+0…6), tab-strip keys (←/→/Home/End), list keys
  (↑/↓/Home/End), and the panel-divider keys (Tab to the divider, ←/→ to
  resize, Enter to reset) alongside the existing Ctrl+K / F1 / Ctrl+S rows.
- Verified in the browser preview: pressing F1 opened Help and the new rows
  rendered in the table. Screenshot `help-shortcuts.png`.

### Honest limits of this increment

- The table is static text; it does not reflect which pane dividers are
  currently visible in the active workspace.

## Increment 18 — Native Tauri window verification (2026-12-29)

The Tauri window had been failing to start with WebView2 `HRESULT 0x800700AA`
("The requested resource is in use"). Diagnosis: the default WebView2 user
data folder (`%LOCALAPPDATA%\com.hi.workspace\EBWebView`) is locked in this
environment. Starting `app/src-tauri/target/debug/hi-desktop.exe` with
`WEBVIEW2_USER_DATA_FOLDER` pointed at a fresh folder let the window start:

- Window title `HI — Unified Professional Workspace`, process responding.
- The UI rendered in the WebView2 window (no white page): top navigation,
  workspace files list, Office Documents start surface with the template grid.
  `native-window.png`.
- A native mouse click on a module tab switched Office → Spreadsheets and the
  start surface changed accordingly. `native-spreadsheets.png`.

Not covered by this pass: keyboard interaction in the native window (synthetic
Alt+3 via `WScript.Shell` did not reach the web view), drag-resize, persistence
across app restarts, and the release build. Native verification therefore
remains light compared with the browser-preview checks.
