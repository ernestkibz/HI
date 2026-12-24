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
      'HI is one desktop application with seven professional workspaces. Each workspace uses the same file management, themes, history, search, notifications and engine checks.',
    steps: [
      'Use the left rail to move between workspaces.',
      'Press Ctrl+K to search files in the current workspace or run a command.',
      'Every save keeps the previous version in History, so you can restore earlier work.',
      'Workspace files live in the HI data folder on this device. Use the upload and export buttons in the file list.',
      'Open Engine readiness to see which upstream engines are available on this device.',
    ],
    limits: [
      'Some upstream projects are full desktop or server applications. HI embeds or connects them where practical and states clearly when an engine is not installed.',
      'HI does not send your files anywhere by itself. Services are used only when you configure their addresses and check them.',
    ],
  },
  office: {
    title: 'Office',
    intro: 'Documents, sheets, PDF reading and draw.io diagrams share one workspace folder and one interface.',
    steps: [
      'Documents: write Markdown or text with a live preview, or open, create and save DOCX and ODT files in the Folio editor. Each save keeps a restorable version.',
      'Sheets: edit CSV tables, select a cell and use the formula bar. Formulas support SUM, AVERAGE, MIN, MAX, COUNT, ROUND, ABS and PRODUCT.',
      'PDF: import a PDF with the upload button in the file list, then read it with PDF.js page controls and zoom.',
      'Diagrams: create a .drawio file and edit it in the embedded draw.io editor. Autosave writes back to the workspace file.',
      'Collaborative editing, forms, databases, mail and calendar run through ONLYOFFICE, Grist and Nextcloud. Configure and check them in Shared Infrastructure.',
    ],
    limits: [
      'DOCX and ODT preserve supported text, headings, lists, basic formatting and tables. Page layout, embedded objects, comments and tracked changes may not round-trip. Full spreadsheet and presentation editing is not yet available.',
      'Sheet formulas cover common arithmetic and aggregates, not the full spreadsheet function set.',
    ],
  },
  code: {
    title: 'Code',
    intro: 'A project explorer, Monaco editor, local terminal and Git status in one development workspace.',
    steps: [
      'Press the folder button in the project sidebar to open any folder on this device.',
      'Select a file in the tree to edit it. Ctrl+S saves back to the file.',
      'Open Terminal to run commands in the project folder.',
      'Open Source control to read the current branch, tracked changes and recent commits.',
    ],
    limits: [
      'Code-OSS, Eclipse Theia and IntelliJ IDEA Community are full IDEs and are not embedded. HI uses the VS Code editor component (Monaco) and connects to project tools on this device.',
      '.NET SDK and Gitea are detected for builds and service use. Deep language-specific IDE features and debug adapters are planned next.',
    ],
  },
  design: {
    title: 'Design',
    intro: 'One asset library for images and SVG, with previews, colour palettes and handoff to creative suites.',
    steps: [
      'Import visual assets with the upload button. Select an asset to preview it.',
      'For raster images HI reads the dimensions and extracts a colour palette from the image. Click a swatch to copy its hex value.',
      'When GIMP, Krita or Inkscape is installed, use Open to send the selected asset to that application.',
      'Export copies an asset out of the workspace.',
    ],
    limits: [
      'Photo editing, painting, vector illustration and page layout are not rebuilt in HI. GIMP, Krita, Inkscape and Scribus are used as sidecar applications when installed.',
      'Penpot interface design and Scribus page layout connections are planned for the next increment.',
    ],
  },
  'architecture-drawing': {
    title: 'Architecture Drawing',
    intro: 'Model review for IFC, 3DM and DXF files with engine-backed inspection.',
    steps: [
      'Import an .ifc, .3dm or .dxf model, then select it in the file list.',
      'HI runs IfcOpenShell for IFC files and rhino3dm for 3DM files, and summarises schema, storeys, spaces, element counts and layers.',
      'DXF files get a fast entity and layer summary from the built-in group-code reader.',
      'When LibreCAD or FreeCAD is installed, HI can open the selected model in that application.',
    ],
    limits: [
      'HI does not yet show a 3D viewport. Geometry editing stays in FreeCAD, LibreCAD, Bonsai and Dynamo.',
      'IFC and 3DM inspection needs Python with ifcopenshell and rhino3dm installed. Install them with pip: python -m pip install ifcopenshell rhino3dm.',
      'Clash detection, quantity takeoff, point clouds and construction planning are planned next.',
    ],
  },
  research: {
    title: 'Research',
    intro: 'One research workflow connecting references, PDFs, page annotations and writing with citations.',
    steps: [
      'References: import a .bib file or add a reference. Choose APA, Vancouver or in-text style and copy the citation.',
      'PDF and annotations: read PDFs with PDF.js, write a note and pin it to the current page. Click an annotation to return to its page.',
      'Writing: draft Markdown or Quarto files, insert citations from your library, export HTML, and render .qmd with Quarto when the CLI is installed.',
    ],
    limits: [
      'Zotero, JabRef and Hypothesis are not embedded as full applications. HI provides the matching local workflows: BibTeX libraries, PDF.js reading, page annotations and citation output.',
      'Hypothesis web annotations are not synchronised. Annotations stay in this workspace file.',
    ],
  },
  clinical: {
    title: 'Clinical',
    intro: 'A local training workspace where Synthea generates fictional patients and HI presents records with an audit trail.',
    steps: [
      'Choose a patient count and press Generate with Synthea. Synthea writes CSV files into the Clinical workspace folder.',
      'Select a synthetic patient to view records, encounters, diagnoses, medications, allergies, observations and procedures.',
      'Write clinical notes in the notes tab. Notes and every patient view are recorded in the local audit trail.',
    ],
    limits: [
      'This workspace is restricted to synthetic patients from Synthea. Do not enter real patient data.',
      'OpenEMR, OpenMRS, OpenELIS and Orthanc are not embedded. They are planned local training services and will connect through documented APIs.',
      'Access control is a local training notice and audit trail only. It is not a clinical security boundary.',
    ],
  },
  'shared-infrastructure': {
    title: 'Shared Infrastructure',
    intro: 'The shared service registry for HI with live status checks and detected infrastructure tools.',
    steps: [
      'Edit a service address and press Check to test it from the desktop app. Check all tests each service in order.',
      'Press Save addresses to store the registry in services.json in this workspace.',
      'Add your own local service with the form in the sidebar.',
      'Use the tool list to see whether Syncthing, Restic and Node-RED are installed on this device.',
    ],
    limits: [
      'Nextcloud, Keycloak and Node-RED are full server applications. HI checks their address and reports status; it does not host them.',
      'Backup runs and workflow automation inside HI are planned for the next increment. Restic and Node-RED are detected now.',
    ],
  },
};

export const SHORTCUTS: { keys: string; action: string }[] = [
  { keys: 'Ctrl + K', action: 'Open command palette and file search' },
  { keys: 'F1', action: 'Open contextual help' },
  { keys: 'Ctrl + S', action: 'Save the current document, sheet or file' },
  { keys: 'Esc', action: 'Close the active panel' },
  { keys: 'Ctrl + Z / Ctrl + Y', action: 'Undo and redo inside editors' },
  { keys: 'Enter', action: 'Commit a formula cell and move down' },
];
