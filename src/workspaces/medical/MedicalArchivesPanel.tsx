import React, { useMemo, useState } from 'react';
import {
  Globe,
  BookOpen,
  Plus,
  Trash2,
  RefreshCw,
  Search,
  Pin,
  FilePlus2,
  Edit3,
  Power,
  ExternalLink,
  X,
  Table2,
} from 'lucide-react';

export type ArchiveCategory =
  | 'Literature'
  | 'Evidence Synthesis'
  | 'Point-of-Care'
  | 'Guidelines'
  | 'Formulary'
  | 'Coding'
  | 'Custom Archive';

export interface ArchivePlugin {
  id: string;
  name: string;
  publisher: string;
  url: string;
  category: ArchiveCategory;
  accessTier: string;
  enabled: boolean;
  lastSynced: string;
  capabilities: string[];
  tags: string[];
  snapshot: string;
}

export interface ResearchNote {
  id: string;
  patientId: string;
  icd10: string;
  title: string;
  sourceName: string;
  tags: string[];
  pinned: boolean;
  updatedAt: string;
  body: string;
}

export const INITIAL_ARCHIVE_PLUGINS: ArchivePlugin[] = [
  {
    id: 'plug-pubmed',
    name: 'PubMed',
    publisher: 'NCBI / NLM / NIH',
    url: 'https://pubmed.ncbi.nlm.nih.gov/',
    category: 'Literature',
    accessTier: 'Free index · PMC / publisher full text',
    enabled: true,
    lastSynced: '2026-12-29 08:15',
    capabilities: ['MeSH database', 'Clinical Queries', 'Single Citation Matcher', 'E-utilities API'],
    tags: ['I20.0', 'NSTEMI', 'troponin', 'J18.9', 'MEDLINE'],
    snapshot:
      'High-sensitivity cardiac troponin (hs-cTn) serial 0/3-hr algorithms: delta >= 20% with peak above 99th percentile URL confirms acute myocardial injury (Fourth Universal Definition). Search combines MeSH terms with free-text title/abstract tags.',
  },
  {
    id: 'plug-scholar',
    name: 'Google Scholar',
    publisher: 'Google',
    url: 'https://scholar.google.com/',
    category: 'Literature',
    accessTier: 'Free discovery · Institutional link resolver',
    enabled: true,
    lastSynced: '2026-12-29 08:05',
    capabilities: ['Cited by tracking', 'Related articles', 'BibTeX / EndNote export', 'Author metrics'],
    tags: ['citation-chaining', 'theses', 'h-index', 'preprints', 'I20.0'],
    snapshot:
      'Cross-disciplinary scholarly discovery covering journal articles, theses, books, and repositories. Use Cited by trails for forward citation chaining and export BibTeX/EndNote/RefMan metadata after verifying bibliographic fields.',
  },
  {
    id: 'plug-cochrane',
    name: 'Cochrane Library',
    publisher: 'Cochrane',
    url: 'https://www.cochranelibrary.com/',
    category: 'Evidence Synthesis',
    accessTier: 'Open after 12 mo · National licences',
    enabled: true,
    lastSynced: '2026-12-29 07:50',
    capabilities: ['CDSR reviews', 'CENTRAL trial register', 'Clinical Answers', 'RoB 2 & Search Manager'],
    tags: ['systematic-review', 'RCT', 'GRADE', 'meta-analysis', 'J18.9'],
    snapshot:
      'Cochrane Database of Systematic Reviews (CDSR), CENTRAL controlled-trial register (updated monthly), and concise Cochrane Clinical Answers linking PICO questions directly to graded outcomes and underlying review protocols.',
  },
  {
    id: 'plug-uptodate',
    name: 'UpToDate',
    publisher: 'Wolters Kluwer',
    url: 'https://www.wolterskluwer.com/en/solutions/uptodate',
    category: 'Point-of-Care',
    accessTier: 'Subscription · Institutional / EHR',
    enabled: true,
    lastSynced: '2026-12-29 07:45',
    capabilities: ['Graded recommendations', 'Lexidrug interactions', 'Clinical calculators', 'Patient education'],
    tags: ['I20.0', 'I10', 'E11.9', 'dosing', 'CME'],
    snapshot:
      'Expert-authored clinical topics covering differential diagnosis, evaluation, graded management recommendations, renal dosing via Lexidrug, and multilingual patient education handouts with continuous peer-reviewed monitoring.',
  },
  {
    id: 'plug-bmj',
    name: 'BMJ Best Practice',
    publisher: 'BMJ Group',
    url: 'https://bestpractice.bmj.com/info/',
    category: 'Point-of-Care',
    accessTier: 'Subscription · Offline mobile app',
    enabled: true,
    lastSynced: '2026-12-29 07:40',
    capabilities: ['Comorbidities Manager', 'GRADE evidence tables', '250+ calculators', '500+ patient leaflets'],
    tags: ['J18.9', 'consultation', 'guidelines', 'procedures', 'E11.9'],
    snapshot:
      'Consultation-structured guidance organized from prevention and assessment through diagnosis and follow-up. Embeds Cochrane Clinical Answers, regional guideline links, procedural videos, and multi-condition Comorbidities Manager.',
  },
  {
    id: 'plug-clinicalkey',
    name: 'Elsevier ClinicalKey',
    publisher: 'Elsevier',
    url: 'https://www.clinicalkey.com/',
    category: 'Point-of-Care',
    accessTier: 'Institutional / Individual licence',
    enabled: true,
    lastSynced: '2026-12-29 07:35',
    capabilities: ['Clinical overviews', 'Drug monographs', 'Textbooks & journals', 'Procedure videos'],
    tags: ['overviews', 'monographs', 'imaging', 'textbooks', 'I20.0'],
    snapshot:
      'Unified clinical library connecting rapid clinical overviews to full-text reference books, specialty journals, drug monographs, guidelines, procedural videos, and clinical calculators from one faceted search interface.',
  },
  {
    id: 'plug-formulary',
    name: 'Hospital Drug Formulary & Interactions',
    publisher: 'Local Pharmacy Committee',
    url: 'https://formulary.hi-clinical.local/',
    category: 'Formulary',
    accessTier: 'Internal hospital access',
    enabled: true,
    lastSynced: '2026-12-29 09:05',
    capabilities: ['Renal adjustment', 'IV compatibility', 'Hold protocols', 'Interaction alerts'],
    tags: ['heparin', 'metformin', 'potassium', 'ceftriaxone', 'interactions'],
    snapshot:
      'Metformin HOLD protocol: hold prior to iodinated contrast or acute unstable ischemia / eGFR < 30 mL/min. Potassium repletion: target K+ >= 4.0 mEq/L in ACS patients to lower arrhythmia risk.',
  },
  {
    id: 'plug-icd10',
    name: 'ICD-10-CM Reference Index',
    publisher: 'CDC / NCHS',
    url: 'https://icd10cmtool.cdc.gov/',
    category: 'Coding',
    accessTier: 'Public reference',
    enabled: true,
    lastSynced: '2026-12-28 22:00',
    capabilities: ['Tabular index', 'Excludes notes', 'Specificity checks', 'Diagnostic mapping'],
    tags: ['I20.0', 'I10', 'E11.9', 'J18.9', 'Z98.89'],
    snapshot:
      'I20.0 Unstable angina (includes crescendo/pre-infarction angina). I10 Essential (primary) hypertension. J18.9 Pneumonia, unspecified organism. Z98.89 Other specified postprocedural states.',
  },
];

export const INITIAL_RESEARCH_NOTES: ResearchNote[] = [
  {
    id: 'rn1',
    patientId: 'p1',
    icd10: 'I20.0',
    title: 'ACS Troponin Delta Interpretation & K+ Target',
    sourceName: 'PubMed',
    tags: ['ACS', 'troponin', 'K+'],
    pinned: true,
    updatedAt: 'Today 11:20',
    body: 'Serial hs-Troponin rose from 29 -> 48 ng/L (+65% delta), surpassing acute injury threshold. Per hospital formulary, maintain serum K+ >= 4.0 mEq/L and Mg2+ >= 2.0 mg/dL alongside IV heparin.',
  },
  {
    id: 'rn2',
    patientId: 'p2',
    icd10: 'J18.9',
    title: 'Inpatient CAP Step-Down Criteria',
    sourceName: 'BMJ Best Practice',
    tags: ['CAP', 'antibiotics', 'ED'],
    pinned: true,
    updatedAt: 'Today 09:45',
    body: 'Repeat blood lactate within 2h (initial 2.3 mmol/L). Monitor SpO2 >= 94% on nasal cannula; eligible for PO transition once hemodynamically stable and afebrile for 24h.',
  },
  {
    id: 'rn3',
    patientId: 'p1',
    icd10: 'I20.0',
    title: 'Early Invasive vs. Conservative Strategy Check',
    sourceName: 'Cochrane Library',
    tags: ['CDSR', 'NSTEMI', 'review'],
    pinned: false,
    updatedAt: 'Today 08:30',
    body: 'Cross-referenced Cochrane systematic review findings on routine invasive versus selective invasive management in non-ST-elevation acute coronary syndromes; continue serial ECG and cardiology consult.',
  },
];

const PLATFORM_MATRIX_ROWS: Array<{
  capability: string;
  pubmed: string;
  scholar: string;
  cochrane: string;
  uptodate: string;
  bmj: string;
  clinicalkey: string;
}> = [
  { capability: 'Primary role', pubmed: 'Biomedical index', scholar: 'Scholarly discovery', cochrane: 'Evidence synthesis', uptodate: 'Point-of-care CDS', bmj: 'Point-of-care CDS', clinicalkey: 'Clinical library' },
  { capability: 'Systematic reviews', pubmed: 'Searchable records', scholar: 'If indexed', cochrane: 'CDSR core', uptodate: 'Synthesised', bmj: 'Cochrane Answers', clinicalkey: 'Journals / guides' },
  { capability: 'Controlled-trial register', pubmed: 'MEDLINE records', scholar: 'Broad web', cochrane: 'CENTRAL', uptodate: '—', bmj: '—', clinicalkey: '—' },
  { capability: 'MeSH vocabulary', pubmed: 'Yes', scholar: 'No', cochrane: 'Own syntax', uptodate: 'No', bmj: 'No', clinicalkey: 'No' },
  { capability: 'Drug monographs', pubmed: 'Research only', scholar: 'Research only', cochrane: 'Review data', uptodate: 'Yes (Lexidrug)', bmj: 'Formulary link', clinicalkey: 'Yes' },
  { capability: 'Clinical calculators', pubmed: '—', scholar: '—', cochrane: '—', uptodate: '165+', bmj: '250+', clinicalkey: 'Yes' },
  { capability: 'Patient leaflets', pubmed: '—', scholar: '—', cochrane: 'Plain summaries', uptodate: '1,500+ topics', bmj: '500+ leaflets', clinicalkey: 'Yes' },
  { capability: 'Citation export', pubmed: 'RIS / Cite / API', scholar: 'BibTeX / EndNote', cochrane: 'Platform export', uptodate: 'Topic refs', bmj: 'PubMed links', clinicalkey: 'Content links' },
  { capability: 'API / bulk access', pubmed: 'E-utilities / FTP', scholar: 'No bulk export', cochrane: 'Licensed data', uptodate: 'EHR / HL7 link', bmj: 'EHR integration', clinicalkey: 'EHR / FHIR SSO' },
];

const CATEGORY_FILTERS: Array<'All' | ArchiveCategory> = [
  'All',
  'Literature',
  'Evidence Synthesis',
  'Point-of-Care',
  'Formulary',
  'Coding',
  'Guidelines',
];

interface MedicalArchivesPanelProps {
  patientId: string;
  patientName: string;
  patientIcdCodes: string[];
  plugins: ArchivePlugin[];
  setPlugins: React.Dispatch<React.SetStateAction<ArchivePlugin[]>>;
  researchNotes: ResearchNote[];
  setResearchNotes: React.Dispatch<React.SetStateAction<ResearchNote[]>>;
  onCiteInSoap: (citationText: string) => void;
  onNotify: (msg: string) => void;
}

export const MedicalArchivesPanel: React.FC<MedicalArchivesPanelProps> = ({
  patientId,
  patientName,
  patientIcdCodes,
  plugins,
  setPlugins,
  researchNotes,
  setResearchNotes,
  onCiteInSoap,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<'plugins' | 'matrix' | 'notes'>('plugins');
  const [categoryFilter, setCategoryFilter] = useState<'All' | ArchiveCategory>('All');
  const [query, setQuery] = useState('');
  const [showAddPlugin, setShowAddPlugin] = useState(false);
  const [editingPluginId, setEditingPluginId] = useState<string | null>(null);
  const [pForm, setPForm] = useState({
    name: '',
    publisher: '',
    url: '',
    category: 'Custom Archive' as ArchiveCategory,
    accessTier: 'Custom subscription',
    tags: '',
    snapshot: '',
  });

  const [nForm, setNForm] = useState({
    title: '',
    icd10: patientIcdCodes[0] ?? 'I20.0',
    sourceName: plugins[0]?.name ?? 'Custom Reference',
    tags: '',
    body: '',
  });

  const matchingPlugins = useMemo(() => {
    const q = query.trim().toLowerCase();
    return plugins.filter((p) => {
      const catOk = categoryFilter === 'All' || p.category === categoryFilter;
      const qOk =
        !q ||
        `${p.name} ${p.publisher} ${p.url} ${p.category} ${p.capabilities.join(' ')} ${p.tags.join(' ')} ${p.snapshot}`
          .toLowerCase()
          .includes(q);
      return catOk && qOk;
    });
  }, [plugins, query, categoryFilter]);

  const matchingNotes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return researchNotes
      .filter((n) => !q || `${n.title} ${n.icd10} ${n.sourceName} ${n.tags.join(' ')} ${n.body}`.toLowerCase().includes(q))
      .sort((a, b) => Number(b.pinned) - Number(a.pinned));
  }, [researchNotes, query]);

  const savePlugin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pForm.name.trim() || !pForm.url.trim()) return;
    const tagList = pForm.tags.split(',').map((t) => t.trim()).filter(Boolean);
    const stamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
    if (editingPluginId) {
      setPlugins((prev) =>
        prev.map((p) =>
          p.id === editingPluginId
            ? {
                ...p,
                name: pForm.name.trim(),
                publisher: pForm.publisher.trim() || p.publisher,
                url: pForm.url.trim(),
                category: pForm.category,
                accessTier: pForm.accessTier.trim() || p.accessTier,
                tags: tagList,
                snapshot: pForm.snapshot.trim(),
                lastSynced: `Today ${stamp}`,
              }
            : p
        )
      );
      onNotify(`Updated reference platform "${pForm.name.trim()}"`);
    } else {
      setPlugins((prev) => [
        {
          id: `plug-${Date.now()}`,
          name: pForm.name.trim(),
          publisher: pForm.publisher.trim() || 'External Source',
          url: pForm.url.trim(),
          category: pForm.category,
          accessTier: pForm.accessTier.trim() || 'Custom access',
          enabled: true,
          lastSynced: `Today ${stamp}`,
          capabilities: ['Custom indexed excerpt'],
          tags: tagList,
          snapshot: pForm.snapshot.trim() || 'Offline cached excerpt ready for clinical lookup.',
        },
        ...prev,
      ]);
      onNotify(`Added reference platform "${pForm.name.trim()}"`);
    }
    setPForm({
      name: '',
      publisher: '',
      url: '',
      category: 'Custom Archive',
      accessTier: 'Custom subscription',
      tags: '',
      snapshot: '',
    });
    setEditingPluginId(null);
    setShowAddPlugin(false);
  };

  const startEditPlugin = (p: ArchivePlugin) => {
    setEditingPluginId(p.id);
    setPForm({
      name: p.name,
      publisher: p.publisher,
      url: p.url,
      category: p.category,
      accessTier: p.accessTier,
      tags: p.tags.join(', '),
      snapshot: p.snapshot,
    });
    setShowAddPlugin(true);
  };

  const saveResearchNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nForm.title.trim() || !nForm.body.trim()) return;
    const note: ResearchNote = {
      id: `rn-${Date.now()}`,
      patientId,
      icd10: nForm.icd10.trim() || 'General',
      title: nForm.title.trim(),
      sourceName: nForm.sourceName.trim() || 'Physician Note',
      tags: nForm.tags.split(',').map((t) => t.trim()).filter(Boolean),
      pinned: false,
      updatedAt: 'Just now',
      body: nForm.body.trim(),
    };
    setResearchNotes((prev) => [note, ...prev]);
    setNForm({
      title: '',
      icd10: patientIcdCodes[0] ?? 'I20.0',
      sourceName: plugins[0]?.name ?? 'Custom Reference',
      tags: '',
      body: '',
    });
    onNotify('Saved clinical research note');
  };

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-[#1e293b] border border-slate-200 dark:border-slate-700 rounded p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => setSubTab('plugins')}
            className={`px-3 py-1.5 rounded text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap ${subTab === 'plugins' ? 'bg-[#0f766e] text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'}`}
          >
            <Globe className="w-3.5 h-3.5" /> Reference Platforms ({plugins.filter((p) => p.enabled).length}/{plugins.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('matrix')}
            className={`px-3 py-1.5 rounded text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap ${subTab === 'matrix' ? 'bg-[#0f766e] text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'}`}
          >
            <Table2 className="w-3.5 h-3.5" /> Capability Matrix
          </button>
          <button
            type="button"
            onClick={() => setSubTab('notes')}
            className={`px-3 py-1.5 rounded text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap ${subTab === 'notes' ? 'bg-[#0f766e] text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'}`}
          >
            <BookOpen className="w-3.5 h-3.5" /> Research Notes ({researchNotes.length})
          </button>
        </div>

        <div className="flex items-center gap-2 flex-1 max-w-md min-w-[220px]">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search platforms, ICD-10, MeSH, or notes..."
              aria-label="Search medical research archives"
              className="w-full h-8 pl-8 pr-2 text-xs rounded border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 outline-none focus:border-teal-600"
            />
          </div>
          {subTab === 'plugins' && (
            <button
              type="button"
              onClick={() => {
                setEditingPluginId(null);
                setPForm({
                  name: '',
                  publisher: '',
                  url: '',
                  category: 'Custom Archive',
                  accessTier: 'Custom subscription',
                  tags: '',
                  snapshot: '',
                });
                setShowAddPlugin((v) => !v);
              }}
              className="h-8 px-3 rounded bg-[#0f766e] hover:bg-[#0d655e] text-white text-xs font-medium flex items-center gap-1 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" /> Add Archive
            </button>
          )}
        </div>
      </div>

      {subTab === 'plugins' && (
        <div className="space-y-4">
          <div className="flex items-center gap-1 flex-wrap text-[11.5px]">
            {CATEGORY_FILTERS.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-2.5 py-1 rounded font-medium transition-colors whitespace-nowrap ${
                  categoryFilter === cat
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {showAddPlugin && (
            <form onSubmit={savePlugin} className="bg-white dark:bg-[#1e293b] border border-teal-300 dark:border-teal-700 rounded p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-sm">{editingPluginId ? 'Edit Reference Platform' : 'Register Reference Platform'}</h3>
                <button type="button" onClick={() => setShowAddPlugin(false)} aria-label="Close form" className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <input required value={pForm.name} onChange={(e) => setPForm((f) => ({ ...f, name: e.target.value }))} placeholder="Platform name (e.g., WHO Essential Meds)" className="h-8 px-2.5 rounded border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900" />
                <input value={pForm.publisher} onChange={(e) => setPForm((f) => ({ ...f, publisher: e.target.value }))} placeholder="Publisher / organization" className="h-8 px-2.5 rounded border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900" />
                <input required value={pForm.url} onChange={(e) => setPForm((f) => ({ ...f, url: e.target.value }))} placeholder="https://example.org/guidelines" className="h-8 px-2.5 rounded border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 font-mono" />
                <select value={pForm.category} onChange={(e) => setPForm((f) => ({ ...f, category: e.target.value as ArchiveCategory }))} className="h-8 px-2.5 rounded border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900">
                  <option>Literature</option>
                  <option>Evidence Synthesis</option>
                  <option>Point-of-Care</option>
                  <option>Guidelines</option>
                  <option>Formulary</option>
                  <option>Coding</option>
                  <option>Custom Archive</option>
                </select>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <input value={pForm.accessTier} onChange={(e) => setPForm((f) => ({ ...f, accessTier: e.target.value }))} placeholder="Access model (e.g., Free index / Institutional licence)" className="h-8 px-2.5 rounded border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900" />
                <input value={pForm.tags} onChange={(e) => setPForm((f) => ({ ...f, tags: e.target.value }))} placeholder="ICD-10 / keyword tags (comma-separated)" className="h-8 px-2.5 rounded border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900" />
              </div>
              <textarea rows={3} value={pForm.snapshot} onChange={(e) => setPForm((f) => ({ ...f, snapshot: e.target.value }))} placeholder="Indexed clinical summary or protocol excerpt for offline lookup..." className="w-full p-2.5 rounded border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 resize-y" />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowAddPlugin(false)} className="px-3 py-1.5 rounded border border-slate-300 dark:border-slate-600">Cancel</button>
                <button type="submit" className="px-4 py-1.5 rounded bg-[#0f766e] text-white font-medium">{editingPluginId ? 'Save Changes' : 'Register Platform'}</button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
            {matchingPlugins.map((pl) => (
              <div key={pl.id} className={`bg-white dark:bg-[#1e293b] border rounded p-4 flex flex-col gap-2.5 ${pl.enabled ? 'border-slate-200 dark:border-slate-700' : 'border-dashed border-slate-300 dark:border-slate-600 opacity-65'}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {pl.category}
                      <span aria-hidden="true" className="mx-1.5">·</span>
                      <span>{pl.publisher}</span>
                    </div>
                    <h3 className="font-semibold text-sm text-slate-900 dark:text-slate-100 mt-0.5">{pl.name}</h3>
                    <div className="text-[11px] font-mono text-slate-500 truncate mt-0.5 flex items-center gap-1">
                      <ExternalLink className="w-3 h-3 shrink-0" /> {pl.url}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      title={pl.enabled ? 'Disable platform' : 'Enable platform'}
                      aria-label={pl.enabled ? `Disable ${pl.name}` : `Enable ${pl.name}`}
                      onClick={() => setPlugins((prev) => prev.map((x) => (x.id === pl.id ? { ...x, enabled: !x.enabled } : x)))}
                      className={`p-1.5 rounded border ${pl.enabled ? 'text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-900/30' : 'text-slate-500 border-slate-300 dark:border-slate-600'}`}
                    >
                      <Power className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Sync archive index"
                      aria-label={`Sync ${pl.name}`}
                      onClick={() => {
                        const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
                        setPlugins((prev) => prev.map((x) => (x.id === pl.id ? { ...x, lastSynced: `Today ${now}` } : x)));
                        onNotify(`Synced index for ${pl.name}`);
                      }}
                      className="p-1.5 rounded border border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                    <button type="button" title="Edit platform" aria-label={`Edit ${pl.name}`} onClick={() => startEditPlugin(pl)} className="p-1.5 rounded border border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800">
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Remove platform"
                      aria-label={`Remove ${pl.name}`}
                      onClick={() => {
                        setPlugins((prev) => prev.filter((x) => x.id !== pl.id));
                        onNotify(`Removed ${pl.name}`);
                      }}
                      className="p-1.5 rounded border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed bg-slate-50 dark:bg-slate-900/60 p-2.5 rounded border border-slate-100 dark:border-slate-700/70">
                  {pl.snapshot}
                </p>
                <div className="text-[11px] text-slate-600 dark:text-slate-400">
                  <span className="font-medium text-slate-700 dark:text-slate-300">Capabilities: </span>
                  {pl.capabilities.join(' · ')}
                </div>
                <div className="mt-auto flex items-center justify-between flex-wrap gap-2 pt-2 border-t border-slate-100 dark:border-slate-700/70">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {pl.accessTier}
                    <span aria-hidden="true" className="mx-1.5">·</span>
                    Synced {pl.lastSynced}
                  </div>
                  <button
                    type="button"
                    onClick={() => onCiteInSoap(`[Ref: ${pl.name} — ${pl.url}] ${pl.snapshot}`)}
                    className="px-2.5 py-1 rounded bg-[#0f766e] hover:bg-[#0d655e] text-white text-[11px] font-medium flex items-center gap-1 whitespace-nowrap"
                  >
                    <FilePlus2 className="w-3.5 h-3.5" /> Cite in SOAP Note
                  </button>
                </div>
              </div>
            ))}
          </div>
          {matchingPlugins.length === 0 && (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400 bg-white dark:bg-[#1e293b] border border-slate-200 dark:border-slate-700 rounded">
              No platforms match the current filter.
            </div>
          )}
        </div>
      )}

      {subTab === 'matrix' && (
        <div className="bg-white dark:bg-[#1e293b] border border-slate-200 dark:border-slate-700 rounded overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-700">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Clinical Research & Reference Platform Comparison
            </h3>
            <p className="text-[11.5px] text-slate-500 dark:text-slate-400 mt-0.5">
              Feature coverage across PubMed, Google Scholar, Cochrane Library, UpToDate, BMJ Best Practice, and Elsevier ClinicalKey.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-2.5 px-3.5 whitespace-nowrap">Capability</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">PubMed</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Google Scholar</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Cochrane</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">UpToDate</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">BMJ Best Practice</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">ClinicalKey</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700/70 tabular-nums">
                {PLATFORM_MATRIX_ROWS.map((row) => (
                  <tr key={row.capability} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="py-2.5 px-3.5 font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap">{row.capability}</td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">{row.pubmed}</td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">{row.scholar}</td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">{row.cochrane}</td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">{row.uptodate}</td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">{row.bmj}</td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">{row.clinicalkey}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-700 text-[11px] text-slate-500 dark:text-slate-400">
            Verify institutional licences, local formularies, and national clinical guidelines before relying on external summaries for patient care.
          </div>
        </div>
      )}

      {subTab === 'notes' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <form onSubmit={saveResearchNote} className="bg-white dark:bg-[#1e293b] border border-slate-200 dark:border-slate-700 rounded p-4 space-y-3 text-xs self-start">
            <h3 className="font-semibold text-sm">New Clinical Research Note</h3>
            <div className="text-[11px] text-slate-500">Linked to active chart: <strong className="text-slate-800 dark:text-slate-200">{patientName}</strong></div>
            <input required value={nForm.title} onChange={(e) => setNForm((f) => ({ ...f, title: e.target.value }))} placeholder="Note title (e.g., Heparin titration evidence)" className="w-full h-8 px-2.5 rounded border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900" />
            <div className="space-y-2">
              <label className="block space-y-1">
                <span className="text-[10.5px] text-slate-500 font-medium">ICD-10 Code</span>
                <input value={nForm.icd10} onChange={(e) => setNForm((f) => ({ ...f, icd10: e.target.value }))} placeholder="ICD-10 (I20.0)" className="w-full h-8 px-2.5 rounded border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 font-mono" />
              </label>
              <label className="block space-y-1">
                <span className="text-[10.5px] text-slate-500 font-medium">Reference Source</span>
                <select value={nForm.sourceName} onChange={(e) => setNForm((f) => ({ ...f, sourceName: e.target.value }))} className="w-full h-8 px-2 rounded border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900">
                  {plugins.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}
                  <option value="Custom Reference">Custom Reference</option>
                </select>
              </label>
            </div>
            <input value={nForm.tags} onChange={(e) => setNForm((f) => ({ ...f, tags: e.target.value }))} placeholder="Tags (comma-separated)" className="w-full h-8 px-2.5 rounded border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900" />
            <textarea required rows={5} value={nForm.body} onChange={(e) => setNForm((f) => ({ ...f, body: e.target.value }))} placeholder="Document literature excerpts, dosing notes, or case references..." className="w-full p-2.5 rounded border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 resize-y" />
            <button type="submit" className="w-full py-2 rounded bg-[#0f766e] hover:bg-[#0d655e] text-white font-semibold">Save Research Note</button>
          </form>

          <div className="lg:col-span-2 space-y-3">
            {matchingNotes.map((n) => (
              <div key={n.id} className={`bg-white dark:bg-[#1e293b] border rounded p-4 space-y-2 ${n.pinned ? 'border-teal-400 dark:border-teal-600' : 'border-slate-200 dark:border-slate-700'}`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      {n.icd10}
                      <span aria-hidden="true" className="mx-1.5">·</span>
                      <span className="font-sans">{n.sourceName}</span>
                      <span aria-hidden="true" className="mx-1.5">·</span>
                      <span className="font-sans">{n.updatedAt}</span>
                      {n.pinned && (
                        <>
                          <span aria-hidden="true" className="mx-1.5">·</span>
                          <span className="font-sans font-semibold text-amber-700 dark:text-amber-400">Pinned</span>
                        </>
                      )}
                    </div>
                    <h4 className="font-semibold text-sm text-slate-900 dark:text-slate-100 mt-0.5">{n.title}</h4>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button type="button" title="Pin to chart" aria-label={`Pin ${n.title}`} onClick={() => setResearchNotes((prev) => prev.map((x) => (x.id === n.id ? { ...x, pinned: !x.pinned } : x)))} className={`p-1.5 rounded border ${n.pinned ? 'bg-amber-50 border-amber-300 text-amber-700 dark:bg-amber-900/30 dark:border-amber-700 dark:text-amber-300' : 'border-slate-300 dark:border-slate-600'}`}>
                      <Pin className="w-3.5 h-3.5" />
                    </button>
                    <button type="button" title="Delete note" aria-label={`Delete ${n.title}`} onClick={() => setResearchNotes((prev) => prev.filter((x) => x.id !== n.id))} className="p-1.5 rounded border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">{n.body}</p>
                <div className="flex items-center justify-between pt-1.5 border-t border-slate-100 dark:border-slate-700/70">
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    {n.tags.map((t) => `#${t}`).join(' · ')}
                  </div>
                  <button
                    type="button"
                    onClick={() => onCiteInSoap(`[Research Note · ${n.icd10} — ${n.title} (${n.sourceName})] ${n.body}`)}
                    className="px-2.5 py-1 rounded bg-[#0f766e] hover:bg-[#0d655e] text-white text-[11px] font-medium flex items-center gap-1 whitespace-nowrap"
                  >
                    <FilePlus2 className="w-3.5 h-3.5" /> Cite in SOAP Note
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
