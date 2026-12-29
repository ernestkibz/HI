export interface HelpTopic {
  title: string;
  intro: string;
  steps: string[];
  limits: string[];
}

export const HELP_TOPICS: Record<string, HelpTopic> = {
  overview: {
    title: 'HI overview',
    intro:
      'HI is one desktop application with six professional workspaces. Each workspace uses the same file management, themes, history, search and notifications. Shared Infrastructure is a platform administration layer, not a seventh workspace.',
    steps: [
      'Use the top navigation to move between workspaces.',
      'Press Ctrl+K to search files in the current workspace or run a command.',
      'Every save keeps the previous version in History, so you can restore earlier work.',
      'Workspace files live in the HI data folder on this device. Use the upload and export buttons in the file list.',
      'Open Engine readiness to see which optional developer toolchains (git, .NET SDK, language servers) are available on this device.',
    ],
    limits: [
      'Professional editing engines (PDF, code editor, diagrams, models, clinical simulation) are HI-owned and planned in upcoming sprints; their surfaces show honest not-yet-available states.',
      'HI does not send your files anywhere by itself. Optional external services are used only when you configure their addresses and open them in the system browser.',
    ],
  },
  office: {
    title: 'Office',
    intro: 'Documents, sheets and PDF files share one workspace folder and one interface.',
    steps: [
      'Documents: write Markdown or text with a live preview, or open, create and save DOCX and ODT files in the Folio editor. Each save keeps a restorable version.',
      'Sheets: edit CSV tables, select a cell and use the formula bar. Formulas support SUM, AVERAGE, MIN, MAX, COUNT, ROUND, ABS and PRODUCT.',
      'PDF: import a PDF with the upload button in the file list. PDF viewing is not yet available; the HI-owned PDF engine is planned for Sprint S6.',
      'Diagrams: .drawio files remain listed in the workspace. Diagram editing is not yet available; the HI-owned diagram engine is planned for Sprint S6.',
      'Optional collaboration services (ONLYOFFICE, Grist, Nextcloud) are external connectors configured in Shared Infrastructure; their UIs open in the system browser.',
    ],
    limits: [
      'DOCX and ODT preserve supported text, headings, lists, basic formatting and tables. Page layout, embedded objects, comments and tracked changes may not round-trip. Full spreadsheet and presentation editing is not yet available.',
      'Sheet formulas cover common arithmetic and aggregates, not the full spreadsheet function set.',
    ],
  },
  code: {
    title: 'Code',
    intro: 'A project explorer, code editing surface, local terminal and Git status in one development workspace.',
    steps: [
      'Press the folder button in the project sidebar to open any folder on this device.',
      'Select a file in the tree to edit it. Ctrl+S saves back to the file.',
      'Open Terminal to run commands in the project folder.',
      'Open Source control to read the current branch, tracked changes and recent commits.',
    ],
    limits: [
      'The full HI-owned code editor component with syntax highlighting and language services is planned for Sprint S7. Code-OSS, Theia and IntelliJ are reference study only and are never embedded or launched.',
      '.NET SDK is detected on PATH for C# builds. Gitea is an optional external service configured by URL. Language servers, debug adapters and the test explorer are planned next.',
    ],
  },
  design: {
    title: 'Design',
    intro: 'One asset library for images and SVG, with previews and colour palettes.',
    steps: [
      'Import visual assets with the upload button. Select an asset to preview it.',
      'For raster images HI reads the dimensions and extracts a colour palette from the image. Click a swatch to copy its hex value.',
      'Export copies an asset out of the workspace.',
    ],
    limits: [
      'Raster editing, painting, vector illustration, page layout, interface design and 3D modelling are HI-owned engines planned for Sprints S9–S10. Their surfaces show honest not-yet-available states.',
      'External-application handoffs (GIMP, Krita, Inkscape, Scribus) were prohibited routes and were removed in Sprint S0.',
    ],
  },
  'architecture-drawing': {
    title: 'Architecture Drawing',
    intro: 'Model review for IFC, 3DM and DXF files. HI-owned inspection engines are planned.',
    steps: [
      'Import an .ifc, .3dm or .dxf model, then select it in the file list.',
      'IFC, 3DM and DXF inspection is not yet available. The HI-owned IFC STEP parser, 3DM codec and DXF reader are planned for Sprints S11–S12.',
      'Existing model files remain listed in the workspace and can be exported or transferred.',
    ],
    limits: [
      'HI does not yet provide a 3D viewport, IFC property editor or quantity takeoff. These arrive with the HI-owned engines in Sprints S11–S13.',
      'The former IfcOpenShell/rhino3dm Python routes and LibreCAD/FreeCAD handoffs were prohibited reference-project integrations and were removed in Sprint S0.',
    ],
  },
  research: {
    title: 'Research',
    intro: 'One research workflow connecting references, PDFs, page annotations and writing with citations.',
    steps: [
      'References: import a .bib file or add a reference. Choose APA, Vancouver or in-text style and copy the citation.',
      'PDF reading is not yet available. The HI-owned PDF engine is planned for Sprint S6; existing PDF files remain listed in the workspace.',
      'Writing: draft Markdown notes, insert citations from your library, and export HTML. The HI-owned document renderer is planned for Sprint S15.',
    ],
    limits: [
      'PDF viewing, annotation anchoring and document rendering are planned HI-owned capabilities (Sprints S6, S14 and S15).',
      'Annotations stay local to this workspace file; no external annotation service is used.',
    ],
  },
  clinical: {
    title: 'Clinical',
    intro: 'A local training workspace for synthetic patients with records, encounters and an audit trail.',
    steps: [
      'Synthetic patient generation is not yet available. The HI-owned clinical simulation engine (CL-1) is planned for Sprint S16.',
      'Existing synthetic CSV files in the Clinical workspace folder still load into the patient chart below.',
      'Select a synthetic patient to view records, encounters, diagnoses, medications, allergies, observations and procedures.',
      'Write clinical notes in the notes tab. Notes and every patient view are recorded in the local audit trail.',
    ],
    limits: [
      'This workspace is restricted to synthetic patients. Do not enter real patient data.',
      'OpenEMR, OpenMRS, OpenELIS and Orthanc are reference study material; optional external connectors arrive in a later increment and open in the system browser.',
      'Access control is a local training notice and audit trail only. It is not a clinical security boundary.',
    ],
  },
  'shared-infrastructure': {
    title: 'Shared Infrastructure',
    intro: 'The shared service registry for HI with live status checks.',
    steps: [
      'Edit a service address and press Check to test it from the desktop app. Check all tests each service in order.',
      'Press Save addresses to store the registry in services.json in this workspace.',
      'Add your own local service with the form in the sidebar.',
    ],
    limits: [
      'Nextcloud, Keycloak, Syncthing, Node-RED and Gitea are full server or desktop applications. HI stores their configured URL and checks it over HTTP; it does not host, detect or launch them.',
      'Restic CLI integration was explicitly cancelled. HI\'s built-in workspace archive (zip-based backup) is the only backup mechanism in the current build.',
    ],
  },
};

export const SHORTCUTS: { keys: string; action: string }[] = [
  { keys: 'Ctrl + K', action: 'Open command palette and file search' },
  { keys: 'F1', action: 'Open contextual help' },
  { keys: 'Alt + 0 … 6', action: 'Switch workspace — 0 Home, 1 Office, 2 Code, 3 Design, 4 Architecture, 5 Research, 6 Clinical' },
  { keys: '← / → / Home / End', action: 'Move between tabs in the active tab strip (modules, open files, chart sections)' },
  { keys: '↑ / ↓ / Home / End', action: 'Move through focused lists such as the asset library, references or patients' },
  { keys: 'Tab then ← / →', action: 'Resize a focused panel divider; Enter or double-click restores its default width' },
  { keys: 'Ctrl + S', action: 'Save the current document, sheet or file' },
  { keys: 'Esc', action: 'Close the active panel' },
  { keys: 'Ctrl + Z / Ctrl + Y', action: 'Undo and redo inside editors' },
  { keys: 'Enter', action: 'Commit a formula cell and move down' },
];
