import { SOFTWARE_DIRECTORY } from '../data/softwareDirectory';
import { APP_MODULES, type AppModuleId } from '../types/workspace';

export type CoverageStatus = 'implemented-ui' | 'mode-shell' | 'planned-backend';

export interface CategoryCoverageRow {
  category: string;
  count: number;
  tools: string[];
  status: CoverageStatus;
  uiModeLabel: string;
}

export interface AppCoverageSummary {
  appId: AppModuleId;
  appName: string;
  totalRefs: number;
  implementedCount: number;
  modeShellCount: number;
  plannedBackendCount: number;
  categories: CategoryCoverageRow[];
  exportFormats: string[];
}

const CATEGORY_COVERAGE_MAP: Record<
  string,
  { status: CoverageStatus; uiModeLabel: string }
> = {
  // Code (54)
  'Editors & IDEs': { status: 'implemented-ui', uiModeLabel: 'Editor · Diff · Diagnostics' },
  'Version Control': { status: 'implemented-ui', uiModeLabel: 'Source Control · Branch · History' },
  'Research & Docs': { status: 'mode-shell', uiModeLabel: 'Docs Reference Drawer' },
  'Systems & Shell': { status: 'implemented-ui', uiModeLabel: 'Terminal · Shell · Tasks' },
  'APIs & Connectivity': { status: 'implemented-ui', uiModeLabel: 'API Client · Collections · History' },
  'Databases': { status: 'implemented-ui', uiModeLabel: 'SQL Explorer · Schema · Results' },
  'Testing & Security': { status: 'implemented-ui', uiModeLabel: 'Test Explorer · Configs · Coverage' },
  'Containers & DevOps': { status: 'implemented-ui', uiModeLabel: 'Containers · CI/CD Pipeline' },
  'Packages & Registries': { status: 'planned-backend', uiModeLabel: 'Package Registry (Backend)' },
  'Automation & BI': { status: 'mode-shell', uiModeLabel: 'BI Rollup & Metric Slicer' },
  'Mechanical & EDA': { status: 'mode-shell', uiModeLabel: 'Electrical DRC & Schematic Overlay' },

  // Design (Vector 5 + Raster 1)
  'Design & Graphics': { status: 'implemented-ui', uiModeLabel: 'Primary Canvas Studio' },
  'UI/UX & Diagrams': { status: 'implemented-ui', uiModeLabel: 'Layers · Typography · Proto Links' },
  'Publishing': { status: 'mode-shell', uiModeLabel: 'CMYK / Bleed / Preflight' },

  // Arch (11) / CAD (12) / Struct (13) / Render (16)
  'Architecture & BIM': { status: 'implemented-ui', uiModeLabel: 'Parametric BIM Authoring' },
  'BIM Coordination': { status: 'implemented-ui', uiModeLabel: 'Clash · BCF · RFI Log' },
  'MEP Systems': { status: 'mode-shell', uiModeLabel: 'MEP / Electrical / HAP Mode' },
  'Planning & Site': { status: 'mode-shell', uiModeLabel: 'IFC Phasing & Site Coordination' },
  'Structural & Civil': { status: 'implemented-ui', uiModeLabel: 'Eurocode Solver / Civil Mode' },
  'Surveying & GIS': { status: 'mode-shell', uiModeLabel: 'Civil / GIS Datum & Contours' },
  'QS & Estimating': { status: 'implemented-ui', uiModeLabel: 'Takeoff · Cost Rates · Markups' },
  'Visualization & Render': { status: 'implemented-ui', uiModeLabel: '3D Orbit · PBR · Render Queue' },

  // Office (Writer 15 + Sheets 22 + Slides 4)
  'Productivity': { status: 'implemented-ui', uiModeLabel: 'Core Document / Grid / Deck' },
  'PDF & Signatures': { status: 'implemented-ui', uiModeLabel: 'PDF Redaction · OCR · E-Sign' },
  'Email & Meetings': { status: 'mode-shell', uiModeLabel: 'Memo Log & Presenter Tools' },
  'Storage & Records': { status: 'implemented-ui', uiModeLabel: 'Records · Retention · Archive' },
  'CRM & ERP': { status: 'planned-backend', uiModeLabel: 'CRM / ERP Mode (Backend)' },
  'Finance & HR': { status: 'mode-shell', uiModeLabel: 'Finance Ledger & BOQ Preview' },
  'Scheduling & Desk': { status: 'planned-backend', uiModeLabel: 'Scheduling API (Backend)' },
  'Workflow & Tasks': { status: 'implemented-ui', uiModeLabel: 'Gantt Schedule · Critical Path' },

  // Clinical (6)
  'Biomedical Literature': { status: 'mode-shell', uiModeLabel: 'MeSH / PubMed Builder' },
  'Evidence Synthesis': { status: 'mode-shell', uiModeLabel: 'Evidence & RoB Tables' },
  'Point-of-Care Decision Support': { status: 'implemented-ui', uiModeLabel: 'SOAP · Calculators · DICOM Demo' },
};

const APP_EXPORTS: Partial<Record<AppModuleId, string[]>> = {
  code: ['.ts/.tsx', '.json', '.patch (Diff)', 'ZIP Archive'],
  vector: ['.svg', '.pdf (CMYK Preflight Spec)', '.png', 'JSON Nodes'],
  raster: ['.png', '.jpg', '.psd-manifest.json'],
  arch: ['.ifc-spec.json', '.csv (Takeoff)', '.svg (Sheet)', '.pdf (Print)'],
  cad: ['.dxf-spec.txt', '.svg', '.pdf (Plot)', '.csv (BOM)'],
  struct: ['.html/.pdf (Calc Sheet)', '.csv (Results)', '.json (Model)'],
  render: ['.jpg (Render)', '.obj (Mesh Export)', '.json (Scene)'],
  writer: ['.docx-spec.xml', '.html', '.md', '.pdf (Print)'],
  sheets: ['.csv', '.tsv', '.json (Workbook)', '.html (Report)'],
  slides: ['.pptx-spec.json', '.html (Deck)', '.pdf (Print)'],
  clinical: ['.json (FHIR R4 Bundle)', '.txt (SOAP Note)', '.csv (Evidence)'],
};

export function buildCoverageMatrix(): AppCoverageSummary[] {
  const summaries: AppCoverageSummary[] = [];

  for (const mod of APP_MODULES) {
    const items = SOFTWARE_DIRECTORY.filter((item) => item.targetApp === mod.id);
    const byCat = new Map<string, string[]>();
    for (const item of items) {
      const list = byCat.get(item.category) ?? [];
      list.push(item.name);
      byCat.set(item.category, list);
    }

    let implementedCount = 0;
    let modeShellCount = 0;
    let plannedBackendCount = 0;

    const categories: CategoryCoverageRow[] = Array.from(byCat.entries())
      .map(([category, tools]) => {
        const meta = CATEGORY_COVERAGE_MAP[category] ?? {
          status: 'planned-backend' as CoverageStatus,
          uiModeLabel: 'Backend Integration Planned',
        };
        if (meta.status === 'implemented-ui') implementedCount += tools.length;
        else if (meta.status === 'mode-shell') modeShellCount += tools.length;
        else plannedBackendCount += tools.length;
        return {
          category,
          count: tools.length,
          tools,
          status: meta.status,
          uiModeLabel: meta.uiModeLabel,
        };
      })
      .sort((a, b) => b.count - a.count);

    summaries.push({
      appId: mod.id,
      appName: mod.name,
      totalRefs: items.length,
      implementedCount,
      modeShellCount,
      plannedBackendCount,
      categories,
      exportFormats: APP_EXPORTS[mod.id] ?? ['.json'],
    });
  }

  return summaries;
}

export function getCoverageTotals() {
  const rows = buildCoverageMatrix();
  return rows.reduce(
    (acc, r) => ({
      totalRefs: acc.totalRefs + r.totalRefs,
      implementedCount: acc.implementedCount + r.implementedCount,
      modeShellCount: acc.modeShellCount + r.modeShellCount,
      plannedBackendCount: acc.plannedBackendCount + r.plannedBackendCount,
    }),
    { totalRefs: 0, implementedCount: 0, modeShellCount: 0, plannedBackendCount: 0 },
  );
}
