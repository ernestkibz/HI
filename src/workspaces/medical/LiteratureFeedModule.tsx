import React, { useMemo, useState } from 'react';
import { BookOpen, Check, Download, Plus, Search, Upload, X } from 'lucide-react';
import { studioButton, studioInput } from '../../components/studio/StudioKit';
import { GhostHintBar } from '../../components/GhostHintBar';
import { useGhostSketch } from '../../hooks/useGhostSketch';

const STUDY_TYPES = [
  'Randomized trial',
  'Cohort',
  'Case-control',
  'Cross-sectional',
  'Systematic review',
  'Case report',
  'Preclinical',
  'Other',
] as const;

type StudyType = (typeof STUDY_TYPES)[number];
type ScreenStatus = 'include' | 'exclude' | 'maybe';

interface Paper {
  id: string;
  title: string;
  authors: string;
  year: string;
  journal: string;
  doi: string;
  studyType: StudyType;
  status: ScreenStatus | null;
  notes: string;
}

const REVIEW_CHECKS = [
  'Eligibility criteria defined before screening',
  'Search strategy and date recorded',
  'Duplicate references removed',
  'Study design and sample size recorded',
  'Outcome and comparator consistent with the question',
  'Reasons for exclusion recorded',
];

function nextPaperId(): string {
  return `paper-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function parseBibtex(text: string): Paper[] {
  const papers: Paper[] = [];
  const entries = text.split(/@(?=[a-zA-Z]+\s*\{)/).slice(1);
  for (const entry of entries) {
    const title = entry.match(/\btitle\s*=\s*[{"]([\s\S]*?)[}"]\s*,?/i)?.[1]?.replace(/\s+/g, ' ').trim() ?? '';
    if (!title) continue;
    const authors = entry.match(/\bauthor\s*=\s*[{"]([\s\S]*?)[}"]\s*,?/i)?.[1]?.replace(/\s+/g, ' ').trim() ?? '';
    const year = entry.match(/\byear\s*=\s*[{"']?(\d{4})[},"']?/i)?.[1] ?? '';
    const journal = entry.match(/\b(?:journal|booktitle)\s*=\s*[{"]([\s\S]*?)[}"]\s*,?/i)?.[1]?.trim() ?? '';
    const doi = entry.match(/\bdoi\s*=\s*[{"]([\s\S]*?)[}"]\s*,?/i)?.[1]?.trim() ?? '';
    papers.push({
      id: nextPaperId(),
      title,
      authors,
      year,
      journal,
      doi,
      studyType: 'Other',
      status: null,
      notes: '',
    });
  }
  return papers;
}

function bibtexEntry(paper: Paper): string {
  const key = `${paper.authors.split(/[ ,]/)[0] || 'ref'}${paper.year || '0000'}`.replace(/[^a-zA-Z0-9]/g, '');
  const fields = [
    `title = {${paper.title}}`,
    paper.authors ? `author = {${paper.authors}}` : '',
    paper.year ? `year = {${paper.year}}` : '',
    paper.journal ? `journal = {${paper.journal}}` : '',
    paper.doi ? `doi = {${paper.doi}}` : '',
  ].filter(Boolean);
  return `@article{${key},\n  ${fields.join(',\n  ')}\n}`;
}

function downloadText(name: string, text: string, type: string): void {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  URL.revokeObjectURL(url);
}

function citationOf(paper: Paper): string {
  return [paper.authors, paper.year, paper.journal, paper.doi ? `doi:${paper.doi}` : '']
    .filter(Boolean)
    .join('. ');
}

export const LiteratureFeedModule: React.FC<{ onCite: (label: string, citation: string) => Promise<void> | void }> = ({ onCite }) => {
  const [papers, setPapers] = useState<Paper[]>([]);
  const [query, setQuery] = useState('');
  const [studyFilter, setStudyFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [checked, setChecked] = useState<boolean[]>(() => REVIEW_CHECKS.map(() => false));
  const [draft, setDraft] = useState({
    title: '',
    authors: '',
    year: '',
    journal: '',
    doi: '',
    studyType: 'Other' as StudyType,
  });
  const [notice, setNotice] = useState('No papers loaded.');
  const [importError, setImportError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return papers.filter((paper) => {
      const haystack = [paper.title, paper.authors, paper.journal, paper.doi, paper.notes].join(' ').toLowerCase();
      const matchesQuery = !needle || haystack.includes(needle);
      const matchesType = studyFilter === 'all' || paper.studyType === studyFilter;
      const matchesStatus = statusFilter === 'all' || (paper.status ?? 'unscreened') === statusFilter;
      return matchesQuery && matchesType && matchesStatus;
    });
  }, [papers, query, studyFilter, statusFilter]);

  const selected = papers.find((paper) => paper.id === selectedId) ?? null;
  const counts = useMemo(
    () => ({
      include: papers.filter((paper) => paper.status === 'include').length,
      exclude: papers.filter((paper) => paper.status === 'exclude').length,
      maybe: papers.filter((paper) => paper.status === 'maybe').length,
      unscreened: papers.filter((paper) => paper.status === null).length,
    }),
    [papers],
  );

  const ghost = useGhostSketch({
    workspace: 'clinical',
    prompt: 'Suggest a short de-identified research screening note and, when clearly present in the title, a tentative study design. Never invent authors, years, or citations.',
    context: selected
      ? { title: selected.title, authors: selected.authors, year: selected.year, journal: selected.journal, doi: selected.doi, notes: selected.notes }
      : { title: '', notes: '', paperCount: papers.length },
    enabled: true,
    onAccept: async (suggestion) => {
      if (!selected || suggestion.workspace !== 'clinical') return;
      const text = typeof suggestion.data.text === 'string' ? suggestion.data.text.trim() : '';
      if (!text) return;
      const notes = [selected.notes, text].filter(Boolean).join('\n');
      setPapers((current) => current.map((paper) => (paper.id === selected.id ? { ...paper, notes } : paper)));
    },
  });

  const updatePaper = (id: string, patch: Partial<Paper>) => {
    setPapers((current) => current.map((paper) => (paper.id === id ? { ...paper, ...patch } : paper)));
  };

  const addManual = () => {
    if (!draft.title.trim()) {
      setNotice('A title is required to add a paper.');
      return;
    }
    const paper: Paper = {
      id: nextPaperId(),
      title: draft.title.trim(),
      authors: draft.authors.trim(),
      year: draft.year.trim(),
      journal: draft.journal.trim(),
      doi: draft.doi.trim(),
      studyType: draft.studyType,
      status: null,
      notes: '',
    };
    setPapers((current) => [paper, ...current]);
    setSelectedId(paper.id);
    setDraft({ title: '', authors: '', year: '', journal: '', doi: '', studyType: 'Other' });
    setNotice(`Added “${paper.title}”.`);
  };

  const setStatus = (id: string, status: ScreenStatus) => {
    updatePaper(id, { status });
  };

  const cite = async (paper: Paper) => {
    await onCite(paper.title, citationOf(paper));
    setNotice('Source added to the clinical research note.');
  };

  const markFiltered = (status: ScreenStatus) => {
    const ids = new Set(filtered.map((paper) => paper.id));
    setPapers((current) => current.map((paper) => (ids.has(paper.id) ? { ...paper, status } : paper)));
  };

  return (
    <div className="relative flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--hi-border)] px-3 py-1.5 text-xs">
          <BookOpen className="h-4 w-4" />
          <span className="font-semibold">Literature feed</span>
          <span className="text-[10px] text-[var(--hi-text-muted)]">Manual and BibTeX records · no live database</span>
          <label className={`${studioButton} ml-auto cursor-pointer`}>
            <Upload className="h-3 w-3" /> Import BibTeX
            <input
              type="file"
              accept=".bib,text/plain"
              className="hidden"
              onChange={async (event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (!file) return;
                setImportError(null);
                if (file.size > 2 * 1024 * 1024) {
                  setImportError('BibTeX file limit is 2 MB.');
                  return;
                }
                const imported = parseBibtex(await file.text());
                if (imported.length === 0) {
                  setImportError('No title fields found in that BibTeX file.');
                  return;
                }
                setPapers((current) => [...imported, ...current]);
                setSelectedId(imported[0].id);
                setNotice(`Imported ${imported.length} reference(s). Review study types and screening status.`);
              }}
            />
          </label>
          <button
            type="button"
            className={studioButton}
            disabled={papers.length === 0}
            onClick={() => downloadText('hi-literature-feed.bib', papers.map(bibtexEntry).join('\n\n'), 'text/plain;charset=utf-8')}
          >
            <Download className="h-3 w-3" /> Export BibTeX
          </button>
        </div>

        <div className="grid grid-cols-4 divide-x divide-[var(--hi-border)] border-b border-[var(--hi-border)] text-center text-[10px]">
          {([
            ['include', 'Include'],
            ['exclude', 'Exclude'],
            ['maybe', 'Maybe'],
            ['unscreened', 'Unscreened'],
          ] as const).map(([key, label]) => (
            <div key={key} className="px-2 py-1.5">
              <div className="text-base font-semibold tabular-nums">{counts[key]}</div>
              <div className="uppercase tracking-[0.1em] text-[var(--hi-text-muted)]">{label}</div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--hi-border)] px-3 py-1.5 text-[11px]">
          <label className="relative min-w-[180px] flex-1">
            <Search className="pointer-events-none absolute left-2 top-1.5 h-3.5 w-3.5 text-[var(--hi-text-muted)]" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search title, authors, journal, notes"
              className={`${studioInput} w-full pl-7`}
            />
          </label>
          <select value={studyFilter} onChange={(event) => setStudyFilter(event.target.value)} className={studioInput} aria-label="Filter by study type">
            <option value="all">All study types</option>
            {STUDY_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
          </select>
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className={studioInput} aria-label="Filter by screening status">
            <option value="all">All statuses</option>
            <option value="include">Include</option>
            <option value="exclude">Exclude</option>
            <option value="maybe">Maybe</option>
            <option value="unscreened">Unscreened</option>
          </select>
          <button type="button" className={studioButton} onClick={() => markFiltered('include')} disabled={filtered.length === 0}>Include filtered</button>
          <button type="button" className={studioButton} onClick={() => markFiltered('exclude')} disabled={filtered.length === 0}>Exclude filtered</button>
        </div>

        {importError && <div role="alert" className="border-b border-red-300 bg-red-50 px-3 py-1 text-[11px] text-red-700">{importError}</div>}
        <div className="border-b border-[var(--hi-border)] bg-amber-500/5 px-3 py-1 text-[10px] text-[var(--hi-text-muted)]">
          De-identified research notebook only. This is not an EHR, does not provide clinical advice, and does not fetch live PubMed records.
        </div>

        <div className="flex min-h-0 flex-1 overflow-hidden">
          <div className="min-w-0 flex-1 overflow-auto p-2">
            {filtered.length === 0 ? (
              <div className="p-8 text-center text-xs text-[var(--hi-text-muted)]">
                {papers.length === 0 ? 'Add a paper by hand or import a BibTeX file above.' : 'No references match these filters.'}
              </div>
            ) : (
              <div className="space-y-1.5">
                {filtered.map((paper) => (
                  <button
                    key={paper.id}
                    type="button"
                    onClick={() => setSelectedId(paper.id)}
                    className={`block w-full border p-2 text-left ${selectedId === paper.id ? 'border-[var(--hi-navy-accent)]' : 'border-[var(--hi-border)]'}`}
                  >
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-semibold">{paper.title}</div>
                        <div className="truncate text-[10px] text-[var(--hi-text-muted)]">
                          {[paper.authors, paper.year, paper.journal].filter(Boolean).join(' · ') || 'Citation details not entered'}
                        </div>
                      </div>
                      <span className="shrink-0 border border-[var(--hi-border)] px-1.5 py-0.5 text-[9px]">{paper.studyType}</span>
                      <span className={`shrink-0 px-1.5 py-0.5 text-[9px] ${
                        paper.status === 'include' ? 'bg-emerald-500/15 text-emerald-700' : paper.status === 'exclude' ? 'bg-red-500/15 text-red-700' : paper.status === 'maybe' ? 'bg-amber-500/15 text-amber-700' : 'opacity-50'
                      }`}>
                        {paper.status ?? 'unscreened'}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <aside className="w-80 shrink-0 overflow-auto border-l border-[var(--hi-border)] p-2 text-[11px]">
            <div className="mb-2 text-xs font-semibold">Add paper</div>
            <div className="space-y-1.5">
              {([
                ['title', 'Title'],
                ['authors', 'Authors'],
                ['year', 'Year'],
                ['journal', 'Journal'],
                ['doi', 'DOI'],
              ] as const).map(([field, label]) => (
                <label key={field} className="block">
                  <span className="mb-0.5 block text-[9.5px] uppercase tracking-wide text-[var(--hi-text-muted)]">{label}</span>
                  <input
                    value={draft[field]}
                    onChange={(event) => setDraft((current) => ({ ...current, [field]: event.target.value }))}
                    className={`${studioInput} w-full`}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && draft.title.trim()) addManual();
                    }}
                  />
                </label>
              ))}
              <label className="block">
                <span className="mb-0.5 block text-[9.5px] uppercase tracking-wide text-[var(--hi-text-muted)]">Study type</span>
                <select
                  value={draft.studyType}
                  onChange={(event) => setDraft((current) => ({ ...current, studyType: event.target.value as StudyType }))}
                  className={`${studioInput} w-full`}
                >
                  {STUDY_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
                </select>
              </label>
              <button type="button" onClick={addManual} className={`${studioButton} w-full justify-center`} disabled={!draft.title.trim()}>
                <Plus className="h-3 w-3" /> Add reference
              </button>
            </div>

            <div className="mt-4 mb-1 text-xs font-semibold">Peer-review checklist</div>
            <div className="space-y-1">
              {REVIEW_CHECKS.map((item, index) => (
                <label key={item} className="flex cursor-pointer items-start gap-1.5">
                  <input
                    type="checkbox"
                    checked={checked[index]}
                    onChange={() => setChecked((current) => current.map((value, i) => (i === index ? !value : value)))}
                    className="mt-0.5 accent-[var(--hi-navy-accent)]"
                  />
                  <span>{item}</span>
                </label>
              ))}
            </div>
            <div className="mt-1 text-[10px] text-[var(--hi-text-muted)]">{checked.filter(Boolean).length} of {REVIEW_CHECKS.length} checks complete</div>

            {selected && (
              <div className="mt-4 space-y-1.5 border-t border-[var(--hi-border)] pt-3">
                <div className="text-xs font-semibold">Screening detail</div>
                <div className="font-medium">{selected.title}</div>
                <div className="text-[10px] text-[var(--hi-text-muted)]">{citationOf(selected) || 'No citation details'}</div>
                <div className="flex gap-1">
                  {(['include', 'maybe', 'exclude'] as ScreenStatus[]).map((status) => (
                    <button
                      key={status}
                      type="button"
                      onClick={() => setStatus(selected.id, status)}
                      className={`${studioButton} flex-1 justify-center ${selected.status === status ? 'border-[var(--hi-navy-accent)] text-[var(--hi-navy-accent)]' : ''}`}
                    >
                      {status === 'include' ? <Check className="h-3 w-3" /> : status === 'exclude' ? <X className="h-3 w-3" /> : null}
                      {status}
                    </button>
                  ))}
                </div>
                <label className="block">
                  <span className="mb-0.5 block text-[9.5px] uppercase tracking-wide text-[var(--hi-text-muted)]">Screening notes</span>
                  <textarea
                    value={selected.notes}
                    onChange={(event) => updatePaper(selected.id, { notes: event.target.value })}
                    rows={4}
                    className={`${studioInput} h-auto w-full resize-y py-1`}
                  />
                </label>
                <button type="button" onClick={() => void cite(selected)} className={`${studioButton} w-full justify-center`}>
                  Cite in Note
                </button>
                <button type="button" onClick={() => { setPapers((current) => current.filter((paper) => paper.id !== selected.id)); setSelectedId(null); setNotice('Reference removed from the local feed.'); }} className={`${studioButton} w-full justify-center text-red-600`}>
                  Remove reference
                </button>
              </div>
            )}
          </aside>
        </div>
        <div className="min-h-8 border-t border-[var(--hi-border)] px-3 py-1 text-[10px] text-[var(--hi-text-muted)]">{notice}</div>
      </div>

      <div className="pointer-events-none absolute bottom-10 right-2 z-20 flex max-w-[430px] items-start gap-2">
        <GhostHintBar
          suggestion={ghost.suggestion}
          status={ghost.status}
          isLocal={ghost.isLocal}
          onAccept={() => void ghost.accept()}
          onRefresh={ghost.refresh}
          onDismiss={ghost.dismiss}
          className="pointer-events-auto"
        />
        {ghost.suggestion?.workspace === 'clinical' && typeof ghost.suggestion.data.text === 'string' && (
          <div className="w-64 rounded-sm border border-dashed border-[var(--hi-navy-accent)]/50 bg-[var(--hi-surface)] p-2 text-[10px] italic leading-relaxed text-[var(--hi-text-muted)] shadow-sm">
            {ghost.suggestion.data.text}
          </div>
        )}
      </div>
    </div>
  );
};

export default LiteratureFeedModule;
