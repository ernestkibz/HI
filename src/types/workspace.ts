export type WorkspaceSuiteId =
  | 'overview'
  | 'developers'
  | 'design-arch'
  | 'office'
  | 'medical';

export type AppModuleId =
  | 'overview'
  | 'code'
  | 'vector'
  | 'raster'
  | 'arch'
  | 'cad'
  | 'struct'
  | 'render'
  | 'writer'
  | 'sheets'
  | 'slides'
  | 'clinical';

export interface AppModuleMeta {
  id: AppModuleId;
  suite: WorkspaceSuiteId;
  group?: 'design' | 'arch-eng';
  name: string;
  shortLabel: string;
  category: string;
  description: string;
  fileExt: string;
  accent: string;
}

export interface RecentFileItem {
  id: string;
  name: string;
  appId: AppModuleId;
  suiteLabel: string;
  owner: string;
  modified: string;
  size: string;
  status: 'Saved' | 'In Review' | 'Draft' | 'Final';
}

export const APP_MODULES: AppModuleMeta[] = [
  {
    id: 'code',
    suite: 'developers',
    name: 'Hi Code',
    shortLabel: 'Code',
    category: 'Integrated Development Environment',
    description: 'Full source editor with file explorer, search, source control, debug configs, and integrated terminal.',
    fileExt: '.ts',
    accent: '#007acc',
  },
  {
    id: 'vector',
    suite: 'design-arch',
    group: 'design',
    name: 'Hi Vector',
    shortLabel: 'Vector',
    category: 'Vector Illustration',
    description: 'Precision Bezier paths, artboards, layers, stroke geometry, alignment controls, and swatch libraries.',
    fileExt: '.svg',
    accent: '#d97706',
  },
  {
    id: 'raster',
    suite: 'design-arch',
    group: 'design',
    name: 'Hi Raster',
    shortLabel: 'Raster',
    category: 'Image & Pixel Studio',
    description: 'Multi-layer canvas with live RGB histogram, blend modes, brushes, tonal adjustments, and history stack.',
    fileExt: '.psd',
    accent: '#2563eb',
  },
  {
    id: 'arch',
    suite: 'design-arch',
    group: 'arch-eng',
    name: 'Hi Arch',
    shortLabel: 'Arch',
    category: 'BIM Architectural Authoring',
    description: 'Multi-story building modeling, parametric walls, doors, windows, room area schedules, and elevations.',
    fileExt: '.pln',
    accent: '#0284c7',
  },
  {
    id: 'cad',
    suite: 'design-arch',
    group: 'arch-eng',
    name: 'Hi CAD',
    shortLabel: 'CAD',
    category: '2D Technical Drafting',
    description: 'Command-line driven drafting workbench with layers, snaps, orthogonal grids, dimensions, and layout tabs.',
    fileExt: '.dwg',
    accent: '#dc2626',
  },
  {
    id: 'struct',
    suite: 'design-arch',
    group: 'arch-eng',
    name: 'Hi Struct',
    shortLabel: 'Struct',
    category: 'MasterSeries Structural Design',
    description: 'Steel frame and beam analysis with shear force, bending moment, deflection curves, and Eurocode checks.',
    fileExt: '.msd',
    accent: '#059669',
  },
  {
    id: 'render',
    suite: 'design-arch',
    group: 'arch-eng',
    name: 'Hi Render',
    shortLabel: 'Render',
    category: '3D Scene & Visualization',
    description: 'Real-time architectural viewport with orbit camera, sun study, outliner, materials, and turntable timeline.',
    fileExt: '.blend',
    accent: '#ea580c',
  },
  {
    id: 'writer',
    suite: 'office',
    name: 'Hi Writer',
    shortLabel: 'Writer',
    category: 'Word Processing',
    description: 'Ribbon-driven paginated document editor with styles, margins, rulers, layout controls, and print export.',
    fileExt: '.docx',
    accent: '#1d4ed8',
  },
  {
    id: 'sheets',
    suite: 'office',
    name: 'Hi Sheets',
    shortLabel: 'Sheets',
    category: 'Spreadsheet Workbook',
    description: 'Multi-sheet calculation grid with formula parser, embedded charts, formatting tools, and CSV export.',
    fileExt: '.xlsx',
    accent: '#15803d',
  },
  {
    id: 'slides',
    suite: 'office',
    name: 'Hi Slides',
    shortLabel: 'Slides',
    category: 'Presentation Deck',
    description: 'Slide sorter, editable canvas, theme palette, speaker notes, and full-screen presentation mode.',
    fileExt: '.pptx',
    accent: '#c2410c',
  },
  {
    id: 'clinical',
    suite: 'medical',
    name: 'Hi Clinical',
    shortLabel: 'Clinical',
    category: 'Physician MD Workstation',
    description: 'Patient chart summary, vitals trends, SOAP clinical notes, medication orders, lab results, and schedule.',
    fileExt: '.ehr',
    accent: '#0f766e',
  },
];

export const RECENT_FILES: RecentFileItem[] = [
  {
    id: 'f1',
    name: 'telemetry-gateway.ts',
    appId: 'code',
    suiteLabel: 'Developers',
    owner: 'E. Kibz',
    modified: '10 min ago',
    size: '14.2 KB',
    status: 'Saved',
  },
  {
    id: 'f2',
    name: 'NorthWing_Level01_Rev4.pln',
    appId: 'arch',
    suiteLabel: 'Architecture',
    owner: 'M. Okafor',
    modified: '38 min ago',
    size: '4.8 MB',
    status: 'In Review',
  },
  {
    id: 'f3',
    name: 'Site_Boundary_Grid.dwg',
    appId: 'cad',
    suiteLabel: 'Architecture',
    owner: 'D. Kowalski',
    modified: '1 hr ago',
    size: '1.1 MB',
    status: 'Final',
  },
  {
    id: 'f4',
    name: 'PortalFrame_B04_S355.msd',
    appId: 'struct',
    suiteLabel: 'Engineering',
    owner: 'R. Patel',
    modified: '2 hrs ago',
    size: '620 KB',
    status: 'Saved',
  },
  {
    id: 'f5',
    name: 'Q4_Operating_Ledger.xlsx',
    appId: 'sheets',
    suiteLabel: 'Office',
    owner: 'S. Lindqvist',
    modified: '3 hrs ago',
    size: '284 KB',
    status: 'Final',
  },
  {
    id: 'f6',
    name: 'Patient_Chart_MRN-40819',
    appId: 'clinical',
    suiteLabel: 'Medical',
    owner: 'Dr. H. Sato',
    modified: '3 hrs ago',
    size: '96 KB',
    status: 'In Review',
  },
  {
    id: 'f7',
    name: 'Courtyard_Pavilion_Sun.blend',
    appId: 'render',
    suiteLabel: 'Architecture',
    owner: 'M. Okafor',
    modified: 'Yesterday',
    size: '28.4 MB',
    status: 'Draft',
  },
  {
    id: 'f8',
    name: 'Executive_Board_Deck_Q4.pptx',
    appId: 'slides',
    suiteLabel: 'Office',
    owner: 'S. Lindqvist',
    modified: 'Yesterday',
    size: '3.6 MB',
    status: 'In Review',
  },
  {
    id: 'f9',
    name: 'Brand_System_Marks.svg',
    appId: 'vector',
    suiteLabel: 'Design',
    owner: 'A. Mensah',
    modified: '2 days ago',
    size: '412 KB',
    status: 'Final',
  },
  {
    id: 'f10',
    name: 'Facility_Operations_SOP.docx',
    appId: 'writer',
    suiteLabel: 'Office',
    owner: 'E. Kibz',
    modified: '3 days ago',
    size: '158 KB',
    status: 'Saved',
  },
];
