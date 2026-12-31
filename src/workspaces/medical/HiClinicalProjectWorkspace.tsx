import React, { useState } from 'react';
import { useProjectDocument } from '../../context/useProjectDocument';
import {
  CLINICAL_SECTIONS,
  CLINICAL_SECTION_LABELS,
  clinicalDocumentSpec,
  clinicalToMarkdown,
  type ClinicalSection,
} from '../../core/clinicalDocument';
import { LiteratureFeedModule } from './LiteratureFeedModule';

/** Hi Clinical note on the real project document: documentation, research and evidence notes only. */
export const HiClinicalProjectWorkspace: React.FC = () => {
  const doc = useProjectDocument(clinicalDocumentSpec);
  const [sectionDrafts, setSectionDrafts] = useState<Partial<Record<ClinicalSection, string>>>({});
  const [titleDraft, setTitleDraft] = useState<string | null>(null);
  const [caseDraft, setCaseDraft] = useState<string | null>(null);
  const [sourceLabel, setSourceLabel] = useState('');
  const [sourceCitation, setSourceCitation] = useState('');
  const [mode, setMode] = useState<'note' | 'literature'>('note');

  if (!doc) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 text-center">
        <div className="max-w-md space-y-2">
          <h2 className="text-lg font-bold">Hi Clinical</h2>
          <p className="text-sm opacity-70">
            Open or create a project from the project bar above to write a saved clinical note.
          </p>
        </div>
      </div>
    );
  }

  const commitSection = async (section: ClinicalSection) => {
    const draft = sectionDrafts[section];
    if (draft === undefined || draft === doc.state[section]) return;
    await doc.execute('clinical.setSection', { section, text: draft });
    setSectionDrafts((prev) => {
      const next = { ...prev };
      delete next[section];
      return next;
    });
  };

  const addSource = async () => {
    if (!sourceLabel.trim()) return;
    await doc.execute('clinical.addSource', {
      id: `src-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      label: sourceLabel,
      citation: sourceCitation,
    });
    setSourceLabel('');
    setSourceCitation('');
  };

  const exportMarkdown = () => {
    const blob = new Blob([clinicalToMarkdown(doc.state)], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${doc.state.title || 'clinical-note'}.md`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="flex items-center gap-2 px-3 py-2 border-b border-[#c9d5e6] dark:border-[#1b2a47] text-xs">
        {titleDraft === null ? (
          <button
            type="button"
            className="font-bold text-sm hover:underline"
            onClick={() => setTitleDraft(doc.state.title)}
          >
            {doc.state.title}
          </button>
        ) : (
          <input
            autoFocus
            value={titleDraft}
            onChange={(event) => setTitleDraft(event.target.value)}
            onBlur={() => setTitleDraft(null)}
            onKeyDown={async (event) => {
              if (event.key === 'Enter') {
                await doc.execute('clinical.rename', { title: titleDraft });
                setTitleDraft(null);
              }
              if (event.key === 'Escape') setTitleDraft(null);
            }}
            className="px-1 py-0.5 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent text-sm font-bold"
          />
        )}
        <button
          type="button"
          onClick={() => setMode('note')}
          aria-pressed={mode === 'note'}
          className={`px-2 py-1 border ${mode === 'note' ? 'border-[var(--hi-navy-accent)] text-[var(--hi-navy-accent)]' : 'border-transparent'}`}
        >
          Research Notebook
        </button>
        <button
          type="button"
          onClick={() => setMode('literature')}
          aria-pressed={mode === 'literature'}
          className={`px-2 py-1 border ${mode === 'literature' ? 'border-[var(--hi-navy-accent)] text-[var(--hi-navy-accent)]' : 'border-transparent'}`}
        >
          Literature Feed
        </button>
        <button
          type="button"
          onClick={() => void doc.undo()}
          disabled={!doc.canUndo}
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] disabled:opacity-40"
        >
          Undo
        </button>
        <button
          type="button"
          onClick={() => void doc.redo()}
          disabled={!doc.canRedo}
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] disabled:opacity-40"
        >
          Redo
        </button>
        <button
          type="button"
          onClick={exportMarkdown}
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
        >
          Export Markdown
        </button>
        <span className="ml-auto opacity-60">rev {doc.revision}</span>
        {doc.error && <span className="text-red-500">{doc.error}</span>}
      </div>

      {mode === 'literature' ? (
        <LiteratureFeedModule
          onCite={async (label, citation) => {
            await doc.execute('clinical.addSource', {
              id: `src-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
              label,
              citation,
            });
          }}
        />
      ) : (
      <div className="flex-1 overflow-auto px-4 py-5">
        <div className="max-w-3xl mx-auto space-y-4 text-sm">
          <div className="p-2 border border-amber-500/60 text-[11px] opacity-80">
            Documentation and evidence notes only. Do not enter patient identifiers — use a
            non-identifying case label.
          </div>

          <label className="block text-xs">
            <span className="opacity-60">Case label (non-identifying)</span>
            <input
              value={caseDraft ?? doc.state.caseLabel}
              onChange={(event) => setCaseDraft(event.target.value)}
              onBlur={async () => {
                if (caseDraft !== null && caseDraft !== doc.state.caseLabel && caseDraft.trim()) {
                  await doc.execute('clinical.setCaseLabel', { caseLabel: caseDraft });
                }
                setCaseDraft(null);
              }}
              className="mt-1 w-full px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent"
            />
          </label>

          {CLINICAL_SECTIONS.map((section) => (
            <label key={section} className="block">
              <span className="text-xs uppercase tracking-[0.1em] opacity-60">
                {CLINICAL_SECTION_LABELS[section]}
              </span>
              <textarea
                value={sectionDrafts[section] ?? doc.state[section]}
                onChange={(event) =>
                  setSectionDrafts((prev) => ({ ...prev, [section]: event.target.value }))
                }
                onBlur={() => void commitSection(section)}
                rows={section === 'assessment' || section === 'plan' ? 4 : 3}
                className="mt-1 w-full px-2 py-1.5 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent text-sm"
              />
            </label>
          ))}

          <div className="space-y-2">
            <div className="text-xs uppercase tracking-[0.1em] opacity-60">Evidence sources</div>
            {doc.state.sources.length === 0 && <div className="text-xs opacity-50">No sources recorded.</div>}
            {doc.state.sources.map((source) => (
              <div
                key={source.id}
                className="flex items-start gap-2 p-2 border border-[#c9d5e6] dark:border-[#1b2a47] text-xs"
              >
                <div className="min-w-0">
                  <div className="font-bold">{source.label}</div>
                  {source.citation && <div className="opacity-60 break-words">{source.citation}</div>}
                </div>
                <button
                  type="button"
                  onClick={() => void doc.execute('clinical.removeSource', { id: source.id })}
                  className="ml-auto px-2 py-0.5 border border-[#c9d5e6] dark:border-[#1b2a47] hover:border-red-500"
                >
                  Remove
                </button>
              </div>
            ))}
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={sourceLabel}
                onChange={(event) => setSourceLabel(event.target.value)}
                placeholder="Source label"
                className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent text-xs"
              />
              <input
                value={sourceCitation}
                onChange={(event) => setSourceCitation(event.target.value)}
                placeholder="Citation / link"
                className="flex-1 min-w-[180px] px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent text-xs"
              />
              <button
                type="button"
                onClick={() => void addSource()}
                className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] text-xs"
              >
                Add source
              </button>
            </div>
          </div>
        </div>
      </div>
      )}
    </div>
  );
};
