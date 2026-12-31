/**
 * Hi Struct — beam workbench on the real project document.
 *
 * All inputs live in the document (`structDocumentSpec`); every edit goes
 * through a document command so undo/redo and the audit trail stay honest.
 * The diagrams and checks come straight from `structProEngine`; nothing on
 * screen is invented. Everything shown is UNFACTORED and PRELIMINARY.
 */
import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  Download,
  MousePointer2,
  Plus,
  Trash2,
  Undo2,
  Redo2,
  Waves,
} from 'lucide-react';
import { useProjectDocument } from '../../context/useProjectDocument';
import { GhostHintBar } from '../../components/GhostHintBar';
import { useGhostSketch } from '../../hooks/useGhostSketch';
import {
  PRELIMINARY_BASIS,
  SECTION_PRESETS,
  SUPPORT_LABELS,
  analyzeBeam,
  calculationRows,
  diagramCsv,
  findSection,
  type BeamAnalysis,
  type LoadCase,
  type SupportType,
  type UdlLoad,
  type UtilisationCheck,
} from '../../core/structProEngine';
import { structDocumentSpec } from '../../core/structDocument';

type Tool = 'select' | 'point' | 'udl';
type NumberField = 'span' | 'elasticModulus' | 'yieldStrength' | 'deflectionLimit';

const BORDER = 'border-[#c9d5e6] dark:border-[#1b2a47]';
const BTN = `inline-flex items-center justify-center gap-1 border ${BORDER} px-2 py-1 text-[11px] leading-none hover:bg-[var(--hi-surface-alt)] disabled:cursor-not-allowed disabled:opacity-40`;
const BTN_ACTIVE = 'border-[var(--hi-navy-accent)] bg-[var(--hi-navy-soft)] text-[var(--hi-navy-accent)]';
const CARD = `border ${BORDER} bg-[var(--hi-surface)]`;
const INPUT = `w-20 border ${BORDER} bg-transparent px-1.5 py-1 text-right font-mono text-[11px] outline-none focus:border-[var(--hi-navy-accent)]`;

/** Monotonic-enough id that satisfies the document's udl-/point-/lc- rules. */
function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.floor(Math.random() * 1296).toString(36)}`;
}

function fmt(value: number, digits = 2): string {
  return Number.isFinite(value) ? value.toFixed(digits) : '—';
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function csvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

function downloadText(filename: string, text: string, mime: string): void {
  const blob = new Blob(['\ufeff', text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function slug(text: string): string {
  return text.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'beam';
}

interface NumFieldProps {
  label?: string;
  unit?: string;
  value: number;
  draft: string | undefined;
  onDraft: (value: string) => void;
  onCommit: () => void;
  title?: string;
  wide?: boolean;
}

/** One numeric document input: local draft while typing, command on blur/Enter. */
const NumField: React.FC<NumFieldProps> = ({
  label,
  unit,
  value,
  draft,
  onDraft,
  onCommit,
  title,
  wide,
}) => (
  <label className="flex items-center gap-1" title={title}>
    {label && <span className="w-[74px] shrink-0 text-[11px] text-[var(--hi-text-muted)]">{label}</span>}
    <input
      type="number"
      step="any"
      value={draft ?? String(value)}
      onChange={(event) => onDraft(event.target.value)}
      onBlur={onCommit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') onCommit();
        if (event.key === 'Escape') onDraft(String(value));
      }}
      className={`${INPUT} ${wide ? 'w-full flex-1' : ''}`}
    />
    {unit && <span className="w-9 shrink-0 text-[10px] text-[var(--hi-text-muted)]">{unit}</span>}
  </label>
);

/** Hi Struct beam workbench driven by the project document. */
export const HiStructProjectWorkspace: React.FC = () => {
  const doc = useProjectDocument(structDocumentSpec);
  const state = doc?.state ?? null;
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [tool, setTool] = useState<Tool>('select');
  const [selectedLoad, setSelectedLoad] = useState<string | null>(null);

  const activeCase = useMemo<LoadCase | null>(() => {
    if (!state) return null;
    return state.loadCases.find((entry) => entry.id === state.activeLoadCaseId) ?? state.loadCases[0] ?? null;
  }, [state]);

  const analysed = useMemo<{ analysis: BeamAnalysis | null; error: string | null }>(() => {
    if (!state || !activeCase) return { analysis: null, error: null };
    try {
      return {
        analysis: analyzeBeam({
          span: state.span,
          support: state.support,
          sectionId: state.sectionId,
          elasticModulus: state.elasticModulus,
          yieldStrength: state.yieldStrength,
          deflectionLimit: state.deflectionLimit,
          loadCase: activeCase,
        }),
        error: null,
      };
    } catch (error) {
      return { analysis: null, error: error instanceof Error ? error.message : 'Invalid beam input' };
    }
  }, [state, activeCase]);

  // Ghost: a quiet, prefilled optimization note. Accepting it writes through
  // struct.setNote, so it is undoable like any other document change.
  const ghost = useGhostSketch({
    workspace: 'struct',
    prompt:
      'Optimize this preliminary steel beam study. Suggest one concrete next step (deeper section, shorter loaded span or lighter load) as a short inline note. Never claim code compliance or certification.',
    context: {
      span: state?.span,
      support: state?.support,
      sectionId: state?.sectionId,
      activeCase: activeCase?.name,
      loads: activeCase
        ? {
            udl: activeCase.udl.map((load) => ({ w: load.intensity, start: load.start, end: load.end })),
            points: activeCase.points.map((load) => ({ p: load.magnitude, x: load.position })),
          }
        : null,
      checks: analysed.analysis?.checks.map((check) => ({
        id: check.id,
        ratio: Number(check.ratio.toFixed(3)),
        pass: check.pass,
      })),
      overall: analysed.analysis?.pass ?? null,
      basis: 'unfactored preliminary',
    },
    enabled: !!doc,
    onAccept: async (suggestion) => {
      if (suggestion.workspace !== 'struct' || !doc) return;
      const note = typeof suggestion.data.note === 'string' ? suggestion.data.note.trim() : '';
      if (note) await doc.execute('struct.setNote', { note });
    },
  });

  if (!doc || !state || !activeCase) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 text-center">
        <div className="max-w-md space-y-2">
          <h2 className="text-lg font-bold">Hi Struct</h2>
          <p className="text-sm opacity-70">
            Open or create a project from the project bar above to run a saved beam study.
          </p>
        </div>
      </div>
    );
  }

  const { analysis, error: analysisError } = analysed;
  const section = analysis?.section ?? findSection(state.sectionId);
  const checks: UtilisationCheck[] = analysis?.checks ?? [];
  const worstRatio = checks.length ? Math.max(...checks.map((check) => check.ratio)) : 0;
  const peakMoment = analysis
    ? Math.max(Math.abs(analysis.maxMoment), Math.abs(analysis.minMoment))
    : 0;
  const peakMomentX = analysis
    ? Math.abs(analysis.maxMoment) >= Math.abs(analysis.minMoment)
      ? analysis.maxMomentX
      : analysis.minMomentX
    : 0;

  const setDraft = (key: string, value: string) => setDrafts((prev) => ({ ...prev, [key]: value }));
  const clearDraft = (key: string) =>
    setDrafts((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });

  const commitNumber = async (key: string, apply: (value: number) => Promise<void>) => {
    const raw = drafts[key];
    if (raw === undefined) return;
    const value = Number(raw);
    if (!Number.isFinite(value)) return;
    await apply(value);
    clearDraft(key);
  };

  const commitField = (field: NumberField) =>
    void commitNumber(`field:${field}`, (value) => doc.execute('struct.setField', { field, value }));

  const commitTitle = async () => {
    const raw = drafts.title;
    if (raw === undefined) return;
    const title = raw.trim();
    if (title && title !== state.title) await doc.execute('struct.rename', { title });
    clearDraft('title');
  };

  const commitCaseName = async () => {
    const key = `case:${activeCase.id}`;
    const raw = drafts[key];
    if (raw === undefined) return;
    const name = raw.trim();
    if (name && name !== activeCase.name) {
      await doc.execute('struct.renameLoadCase', { caseId: activeCase.id, name });
    }
    clearDraft(key);
  };

  const addPoint = async (position: number) => {
    const load = {
      id: uid('point'),
      magnitude: 10,
      position: Math.round(clamp(position, 0, state.span) * 1000) / 1000,
    };
    await doc.execute('struct.upsertPoint', { caseId: activeCase.id, load });
    setSelectedLoad(load.id);
  };

  const addUdl = async (start: number, end: number) => {
    const load: UdlLoad = {
      id: uid('udl'),
      intensity: 5,
      start: Math.min(start, end),
      end: Math.max(start, end),
    };
    if (load.end - load.start < 0.05) return;
    await doc.execute('struct.upsertUdl', { caseId: activeCase.id, load });
    setSelectedLoad(load.id);
  };

  const addCase = async () => {
    const index = state.loadCases.length + 1;
    await doc.execute('struct.addLoadCase', {
      caseId: uid('lc'),
      name: `LC${index} · Load case`,
    });
    setSelectedLoad(null);
  };

  const removeCase = async () => {
    if (state.loadCases.length <= 1) return;
    await doc.execute('struct.removeLoadCase', { caseId: activeCase.id });
    setSelectedLoad(null);
  };

  const totalLoad =
    activeCase.udl.reduce((sum, load) => sum + load.intensity * (load.end - load.start), 0) +
    activeCase.points.reduce((sum, load) => sum + load.magnitude, 0);

  const exportCalcSheet = () => {
    if (!analysis) return;
    const rows: Array<[string, string]> = calculationRows(analysis, state.title);
    const loadRows: Array<[string, string]> = [
      ...activeCase.udl.map((load): [string, string] => [
        'UDL',
        `${load.intensity} kN/m from x = ${load.start} m to x = ${load.end} m`,
      ]),
      ...activeCase.points.map((load): [string, string] => [
        'Point load',
        `${load.magnitude} kN at x = ${load.position} m`,
      ]),
      ['Total applied load (unfactored)', `${totalLoad.toFixed(3)} kN`],
    ];
    const note = state.note ? [['Ghost note', state.note] as [string, string]] : [];
    const csv = [
      'Hi Struct — preliminary calculation sheet',
      '"Item","Value"',
      ...[...loadRows, ...rows, ...note].map(([key, value]) => `${csvCell(key)},${csvCell(value)}`),
      '',
      '"Diagram samples"',
      ...diagramCsv(analysis).split('\n').map((line) => line.split(',').map(csvCell).join(',')),
    ].join('\r\n');
    downloadText(`${slug(state.title)}-calc-sheet.csv`, csv, 'text/csv');
  };

  const exportDiagrams = () => {
    if (!analysis) return;
    downloadText(`${slug(state.title)}-diagrams.csv`, diagramCsv(analysis), 'text/csv');
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[var(--hi-canvas)] text-[var(--hi-text)]">
      <div
        className={`flex flex-wrap items-center gap-2 border-b ${BORDER} bg-[var(--hi-surface)] px-3 py-1.5`}
      >
        <span className="text-xs font-bold tracking-tight">Hi Struct</span>
        <input
          value={drafts.title ?? state.title}
          onChange={(event) => setDraft('title', event.target.value)}
          onBlur={() => void commitTitle()}
          onKeyDown={(event) => {
            if (event.key === 'Enter') void commitTitle();
          }}
          aria-label="Study title"
          title="Rename this beam study (document command)"
          className={`w-48 border ${BORDER} bg-transparent px-1.5 py-1 text-xs font-semibold outline-none focus:border-[var(--hi-navy-accent)]`}
        />
        <span
          className="inline-flex items-center border border-amber-500/60 bg-amber-500/10 px-1.5 py-1 text-[9px] font-bold uppercase tracking-[0.14em] text-amber-700 dark:text-amber-400"
          title={PRELIMINARY_BASIS}
        >
          Unfactored · Preliminary
        </span>
        <span className="ml-auto flex flex-wrap items-center gap-1">
          <button
            type="button"
            className={BTN}
            onClick={() => void doc.undo()}
            disabled={!doc.canUndo}
            title="Undo the last document change"
          >
            <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
            Undo
          </button>
          <button
            type="button"
            className={BTN}
            onClick={() => void doc.redo()}
            disabled={!doc.canRedo}
            title="Redo the next document change"
          >
            <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
            Redo
          </button>
          <button
            type="button"
            className={BTN}
            onClick={exportCalcSheet}
            disabled={!analysis}
            title="Export the preliminary calculation sheet as CSV"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Calc sheet CSV
          </button>
          <button
            type="button"
            className={BTN}
            onClick={exportDiagrams}
            disabled={!analysis}
            title="Export the diagram sample table as CSV"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Diagram CSV
          </button>
          <span className="font-mono text-[10px] text-[var(--hi-text-muted)]">rev {doc.revision}</span>
        </span>
      </div>
      {doc.error && (
        <div
          className="border-b border-red-500/40 bg-red-500/10 px-3 py-1 text-[11px] text-red-700 dark:text-red-400"
          role="alert"
        >
          {doc.error}
        </div>
      )}
      {(ghost.suggestion || ghost.status === 'thinking') && (
        <div className={`flex items-center gap-2 border-b ${BORDER} bg-[var(--hi-surface)] px-3 py-1`}>
          <GhostHintBar
            suggestion={ghost.suggestion}
            status={ghost.status}
            isLocal={ghost.isLocal}
            onAccept={() => void ghost.accept()}
            onRefresh={ghost.refresh}
            onDismiss={ghost.dismiss}
          />
          <span className="hidden min-w-0 truncate font-mono text-[10px] text-[var(--hi-text-muted)] md:inline">
            optimization suggestion · Tab or Ink writes it to the study note
          </span>
        </div>
      )}
      <div className="flex flex-1 min-h-0">
        <aside
          className={`flex w-[72px] shrink-0 flex-col items-stretch gap-1 border-r ${BORDER} bg-[var(--hi-surface)] px-1.5 py-2`}
          aria-label="Beam tools"
        >
          <span className="pb-1 text-center text-[8px] font-bold uppercase tracking-[0.16em] text-[var(--hi-text-muted)]">
            Tools
          </span>
          {(
            [
              { id: 'select' as Tool, label: 'Select', Icon: MousePointer2 },
              { id: 'point' as Tool, label: 'Point', Icon: ArrowDown },
              { id: 'udl' as Tool, label: 'UDL', Icon: Waves },
            ]
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTool(id)}
              aria-pressed={tool === id}
              title={
                id === 'select'
                  ? 'Select loads on the diagram'
                  : id === 'point'
                    ? 'Add point loads by clicking the beam'
                    : 'Add a UDL by clicking its start and end on the beam'
              }
              className={`flex flex-col items-center gap-1 border px-1 py-2 text-[9px] leading-none ${
                tool === id
                  ? 'border-[var(--hi-navy-accent)] bg-[var(--hi-navy-soft)] text-[var(--hi-navy-accent)]'
                  : `${BORDER} text-[var(--hi-text-muted)] hover:bg-[var(--hi-surface-alt)]`
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              {label}
            </button>
          ))}
          <span className="my-1 h-px bg-[var(--hi-border)]" aria-hidden="true" />
          <button
            type="button"
            onClick={() => void addUdl(0, state.span)}
            title="Add a full-span UDL of 5 kN/m to the active load case"
            className={`flex flex-col items-center gap-1 border ${BORDER} px-1 py-1.5 text-[9px] leading-none text-[var(--hi-text-muted)] hover:bg-[var(--hi-surface-alt)]`}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Full UDL
          </button>
          <button
            type="button"
            onClick={() => void addPoint(state.span / 2)}
            title="Add a 10 kN point load at midspan to the active load case"
            className={`flex flex-col items-center gap-1 border ${BORDER} px-1 py-1.5 text-[9px] leading-none text-[var(--hi-text-muted)] hover:bg-[var(--hi-surface-alt)]`}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Mid point
          </button>
          <span className="mt-auto text-center font-mono text-[8px] text-[var(--hi-text-muted)]">
            kN · m · mm
          </span>
        </aside>

        <main className="flex-1 min-w-0 overflow-y-auto">
          <div className="space-y-3 p-3">
            <div className={`${CARD} p-2`}>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 pb-1 text-[11px]">
                <span className="font-semibold">Beam elevation</span>
                <span className="text-[var(--hi-text-muted)]">{SUPPORT_LABELS[state.support]}</span>
                <span className="text-[var(--hi-text-muted)]">· {section.name}</span>
                <span className="text-[var(--hi-text-muted)]">· {activeCase.name}</span>
                <span className="ml-auto text-[10px] text-[var(--hi-text-muted)]">
                  unfactored · kN, m, mm
                </span>
              </div>
              <BeamDiagram
                key={`${tool}-${activeCase.id}`}
                span={state.span}
                support={state.support}
                loadCase={activeCase}
                tool={tool}
                selectedId={selectedLoad}
                onSelect={setSelectedLoad}
                onAddPoint={(position) => void addPoint(position)}
                onAddUdl={(start, end) => void addUdl(start, end)}
              />
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-[var(--hi-border)] px-2 py-2 font-mono text-[10px] text-[var(--hi-text-muted)]">
                {analysis ? (
                  <>
                    <span>
                      R<sub>L</sub> {fmt(analysis.reactions.left, 2)} kN
                    </span>
                    <span>
                      R<sub>R</sub> {fmt(analysis.reactions.right, 2)} kN
                    </span>
                    <span>
                      M<sub>L</sub> {fmt(analysis.endMoments.left, 2)} kN·m
                    </span>
                    <span>
                      M<sub>R</sub> {fmt(analysis.endMoments.right, 2)} kN·m
                    </span>
                    <span>
                      max |V| {fmt(Math.abs(analysis.maxShear), 2)} kN @{' '}
                      {fmt(analysis.maxShearX, 2)} m
                    </span>
                    <span>
                      max |M| {fmt(peakMoment, 2)} kN·m @ {fmt(peakMomentX, 2)} m
                    </span>
                    <span>
                      max |δ| {fmt(Math.abs(analysis.maxDeflection), 3)} mm @{' '}
                      {fmt(analysis.maxDeflectionX, 2)} m
                    </span>
                  </>
                ) : (
                  <span>No analysis is available for the current inputs.</span>
                )}
              </div>
            </div>

            {analysisError && (
              <div
                role="alert"
                className="border border-red-500/40 bg-red-500/10 px-3 py-2 text-[11px] text-red-700 dark:text-red-400"
              >
                {analysisError}
              </div>
            )}

            {analysis && (
              <>
                <div className="grid gap-3 xl:grid-cols-3">
                  <DiagramPlot
                    title="Shear force (SFD)"
                    unit="kN"
                    span={state.span}
                    samples={analysis.samples}
                    pick={(sample) => sample.shear}
                    color="#0ea5e9"
                    note="SFD"
                  />
                  <DiagramPlot
                    title="Bending moment (BMD)"
                    unit="kN·m"
                    span={state.span}
                    samples={analysis.samples}
                    pick={(sample) => sample.moment}
                    color="#8b5cf6"
                    note="BMD"
                  />
                  <DiagramPlot
                    title="Deflection"
                    unit="mm"
                    span={state.span}
                    samples={analysis.samples}
                    pick={(sample) => sample.deflection}
                    color="#f59e0b"
                    note="δ, downward +"
                  />
                </div>
                <div className={`${CARD} p-3`}>
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--hi-text-muted)]">
                      Design checks · {activeCase.name}
                    </h3>
                    <span
                      className={`border px-1.5 py-0.5 text-[10px] font-bold ${
                        analysis.pass
                          ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                          : 'border-red-500/50 bg-red-500/10 text-red-700 dark:text-red-400'
                      }`}
                    >
                      {analysis.pass ? 'PASS' : 'FAIL'} · unfactored preliminary
                    </span>
                  </div>
                  <UtilTable checks={checks} overall={analysis.pass} />
                </div>
              </>
            )}

            {state.note && (
              <div className={`${CARD} px-3 py-2 text-[11px] leading-relaxed`}>
                <span className="font-semibold">Study note · </span>
                {state.note}
              </div>
            )}
          </div>
        </main>

        <aside
          className={`w-[356px] shrink-0 overflow-y-auto border-l ${BORDER} bg-[var(--hi-surface)] p-3`}
          aria-label="Beam inputs"
        >
          <div className="space-y-3">
            <section className="space-y-2">
              <h3 className="text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--hi-text-muted)]">
                Geometry &amp; material
              </h3>
              <NumField
                label="Span L"
                unit="m"
                value={state.span}
                draft={drafts['field:span']}
                onDraft={(value) => setDraft('field:span', value)}
                onCommit={() => void commitField('span')}
                title="Clear span; it must cover every existing load"
              />
              <div>
                <span className="mb-1 block text-[10px] text-[var(--hi-text-muted)]">Support</span>
                <div className="grid grid-cols-3 gap-1">
                  {(['simply-supported', 'cantilever', 'fixed-fixed'] as SupportType[]).map((kind) => (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => void doc.execute('struct.setSupport', { support: kind })}
                      title={SUPPORT_LABELS[kind]}
                      className={`${BTN} px-1 text-center text-[10px] ${
                        state.support === kind ? BTN_ACTIVE : ''
                      }`}
                    >
                      {kind === 'simply-supported'
                        ? 'Simply supported'
                        : kind === 'cantilever'
                          ? 'Cantilever'
                          : 'Fixed–fixed'}
                    </button>
                  ))}
                </div>
              </div>
              <label className="block">
                <span className="mb-1 block text-[10px] text-[var(--hi-text-muted)]">
                  Section preset
                </span>
                <select
                  value={state.sectionId}
                  onChange={(event) =>
                    void doc.execute('struct.setSection', { sectionId: event.target.value })
                  }
                  title="Elastic section used by every check"
                  className={`w-full border ${BORDER} bg-[var(--hi-surface)] px-1.5 py-1 text-[11px]`}
                >
                  {SECTION_PRESETS.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.name} · {preset.family}
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 font-mono text-[10px] text-[var(--hi-text-muted)]">
                <span>d {fmt(section.depth, 0)} mm</span>
                <span>b {fmt(section.width, 0)} mm</span>
                <span>I {section.inertia.toExponential(3)} mm⁴</span>
                <span>W {section.sectionModulus.toExponential(3)} mm³</span>
                <span>A {section.area.toExponential(3)} mm²</span>
                <span>A_v {section.shearArea.toExponential(3)} mm²</span>
              </div>
              <NumField
                label="E"
                unit="MPa"
                value={state.elasticModulus}
                draft={drafts['field:elasticModulus']}
                onDraft={(value) => setDraft('field:elasticModulus', value)}
                onCommit={() => void commitField('elasticModulus')}
                title="Elastic modulus"
              />
              <NumField
                label="f_y"
                unit="MPa"
                value={state.yieldStrength}
                draft={drafts['field:yieldStrength']}
                onDraft={(value) => setDraft('field:yieldStrength', value)}
                onCommit={() => void commitField('yieldStrength')}
                title="Yield strength"
              />
              <NumField
                label="δ limit"
                unit="L/x"
                value={state.deflectionLimit}
                draft={drafts['field:deflectionLimit']}
                onDraft={(value) => setDraft('field:deflectionLimit', value)}
                onCommit={() => void commitField('deflectionLimit')}
                title="Deflection limit expressed as span / value"
              />
            </section>

            <section className={`space-y-2 border-t ${BORDER} pt-3`}>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--hi-text-muted)]">
                  Load cases
                </h3>
                <button
                  type="button"
                  className={BTN}
                  onClick={() => void addCase()}
                  title="Add an empty load case to the study"
                >
                  <Plus className="h-3 w-3" aria-hidden="true" />
                  Add case
                </button>
              </div>
              <div className="flex flex-wrap gap-1">
                {state.loadCases.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => {
                      void doc.execute('struct.setActiveLoadCase', { caseId: entry.id });
                      setSelectedLoad(null);
                    }}
                    title="Make this the active load case for the checks"
                    className={`${BTN} ${entry.id === activeCase.id ? BTN_ACTIVE : ''}`}
                  >
                    {entry.name}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1">
                <input
                  value={drafts[`case:${activeCase.id}`] ?? activeCase.name}
                  onChange={(event) => setDraft(`case:${activeCase.id}`, event.target.value)}
                  onBlur={() => void commitCaseName()}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') void commitCaseName();
                  }}
                  aria-label="Active load case name"
                  title="Rename the active load case"
                  className={`min-w-0 flex-1 border ${BORDER} bg-transparent px-1.5 py-1 text-[11px] outline-none focus:border-[var(--hi-navy-accent)]`}
                />
                <button
                  type="button"
                  className={BTN}
                  onClick={() => void removeCase()}
                  disabled={state.loadCases.length <= 1}
                  title="Remove the active load case (the last case must stay)"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
              <p className="text-[10px] text-[var(--hi-text-muted)]">
                Active case: {activeCase.name} · total applied load {totalLoad.toFixed(2)} kN
                (unfactored)
              </p>
            </section>

            <section className={`space-y-2 border-t ${BORDER} pt-3`}>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--hi-text-muted)]">
                  Loads · {activeCase.name}
                </h3>
                <span className="font-mono text-[10px] text-[var(--hi-text-muted)]">
                  {activeCase.udl.length} UDL · {activeCase.points.length} point
                </span>
              </div>
              {activeCase.udl.length === 0 && activeCase.points.length === 0 && (
                <p className="text-[11px] text-[var(--hi-text-muted)]">
                  No loads in this case yet. Add one below, or use the Point / UDL tool on the
                  beam.
                </p>
              )}
              {activeCase.udl.map((load) => (
                <div
                  key={load.id}
                  onClick={() => setSelectedLoad(load.id)}
                  className={`space-y-1 border p-2 ${
                    selectedLoad === load.id
                      ? 'border-[var(--hi-navy-accent)] bg-[var(--hi-navy-soft)]'
                      : BORDER
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] text-[var(--hi-text-muted)]">
                      UDL · {load.id}
                    </span>
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        void doc.execute('struct.removeUdl', {
                          caseId: activeCase.id,
                          loadId: load.id,
                        });
                        if (selectedLoad === load.id) setSelectedLoad(null);
                      }}
                      title="Remove this UDL from the active case"
                      className="text-[var(--hi-text-muted)] hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                  <NumField
                    label="Intensity"
                    unit="kN/m"
                    value={load.intensity}
                    draft={drafts[`udl:${load.id}:intensity`]}
                    onDraft={(value) => setDraft(`udl:${load.id}:intensity`, value)}
                    onCommit={() =>
                      void commitNumber(`udl:${load.id}:intensity`, (value) =>
                        doc.execute('struct.upsertUdl', {
                          caseId: activeCase.id,
                          load: { ...load, intensity: value },
                        }),
                      )
                    }
                    title="Uniformly distributed load intensity (unfactored)"
                  />
                  <NumField
                    label="Start x"
                    unit="m"
                    value={load.start}
                    draft={drafts[`udl:${load.id}:start`]}
                    onDraft={(value) => setDraft(`udl:${load.id}:start`, value)}
                    onCommit={() =>
                      void commitNumber(`udl:${load.id}:start`, (value) =>
                        doc.execute('struct.upsertUdl', {
                          caseId: activeCase.id,
                          load: { ...load, start: value },
                        }),
                      )
                    }
                    title="Start of the loaded length, measured from the left end"
                  />
                  <NumField
                    label="End x"
                    unit="m"
                    value={load.end}
                    draft={drafts[`udl:${load.id}:end`]}
                    onDraft={(value) => setDraft(`udl:${load.id}:end`, value)}
                    onCommit={() =>
                      void commitNumber(`udl:${load.id}:end`, (value) =>
                        doc.execute('struct.upsertUdl', {
                          caseId: activeCase.id,
                          load: { ...load, end: value },
                        }),
                      )
                    }
                    title="End of the loaded length, measured from the left end"
                  />
                </div>
              ))}
              {activeCase.points.map((load) => (
                <div
                  key={load.id}
                  onClick={() => setSelectedLoad(load.id)}
                  className={`space-y-1 border p-2 ${
                    selectedLoad === load.id
                      ? 'border-[var(--hi-navy-accent)] bg-[var(--hi-navy-soft)]'
                      : BORDER
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] text-[var(--hi-text-muted)]">
                      Point · {load.id}
                    </span>
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        void doc.execute('struct.removePoint', {
                          caseId: activeCase.id,
                          loadId: load.id,
                        });
                        if (selectedLoad === load.id) setSelectedLoad(null);
                      }}
                      title="Remove this point load from the active case"
                      className="text-[var(--hi-text-muted)] hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                  <NumField
                    label="Magnitude"
                    unit="kN"
                    value={load.magnitude}
                    draft={drafts[`point:${load.id}:magnitude`]}
                    onDraft={(value) => setDraft(`point:${load.id}:magnitude`, value)}
                    onCommit={() =>
                      void commitNumber(`point:${load.id}:magnitude`, (value) =>
                        doc.execute('struct.upsertPoint', {
                          caseId: activeCase.id,
                          load: { ...load, magnitude: value },
                        }),
                      )
                    }
                    title="Point load magnitude (unfactored)"
                  />
                  <NumField
                    label="Position x"
                    unit="m"
                    value={load.position}
                    draft={drafts[`point:${load.id}:position`]}
                    onDraft={(value) => setDraft(`point:${load.id}:position`, value)}
                    onCommit={() =>
                      void commitNumber(`point:${load.id}:position`, (value) =>
                        doc.execute('struct.upsertPoint', {
                          caseId: activeCase.id,
                          load: { ...load, position: value },
                        }),
                      )
                    }
                    title="Position measured from the left end"
                  />
                </div>
              ))}
              <div className="flex flex-wrap items-center gap-1 pt-1">
                <button
                  type="button"
                  className={BTN}
                  onClick={() => void addUdl(0, state.span)}
                  title="Add a full-span UDL of 5 kN/m to the active case"
                >
                  <Plus className="h-3 w-3" aria-hidden="true" />
                  UDL
                </button>
                <button
                  type="button"
                  className={BTN}
                  onClick={() => void addPoint(state.span / 2)}
                  title="Add a 10 kN point load at midspan to the active case"
                >
                  <Plus className="h-3 w-3" aria-hidden="true" />
                  Point load
                </button>
                <span className="ml-auto text-[10px] text-[var(--hi-text-muted)]">
                  new loads: UDL 5 kN/m · point 10 kN
                </span>
              </div>
            </section>
          </div>
        </aside>
      </div>
      <div
        className={`flex flex-wrap items-center gap-x-3 gap-y-1 border-t ${BORDER} bg-[var(--hi-surface)] px-3 py-1 font-mono text-[10px] text-[var(--hi-text-muted)]`}
      >
        <span>rev {doc.revision}</span>
        <span>{SUPPORT_LABELS[state.support]}</span>
        <span>{section.name}</span>
        <span>L {fmt(state.span, 3)} m</span>
        <span>
          {activeCase.name} · {activeCase.udl.length + activeCase.points.length} loads ·{' '}
          {totalLoad.toFixed(2)} kN
        </span>
        {analysis && <span>worst utilisation {fmt(worstRatio * 100, 1)}%</span>}
        <span className="ml-auto flex items-center gap-2">
          {analysis ? (
            <span
              className={`border px-1.5 py-0.5 font-bold ${
                analysis.pass
                  ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                  : 'border-red-500/50 bg-red-500/10 text-red-700 dark:text-red-400'
              }`}
            >
              {analysis.pass ? 'PASS' : 'FAIL'}
            </span>
          ) : (
            <span className="border border-amber-500/50 px-1.5 py-0.5 font-bold text-amber-700 dark:text-amber-400">
              NO RESULT
            </span>
          )}
          <span>unfactored preliminary</span>
        </span>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Beam diagram
// ---------------------------------------------------------------------------
const VIEW_W = 1000;
const VIEW_H = 228;
const BEAM_Y = 128;
const BEAM_X0 = 84;
const BEAM_X1 = 916;
const ACCENT = 'var(--hi-navy-accent)';

function GroundHatch({ x0, x1, y }: { x0: number; x1: number; y: number }) {
  const count = Math.max(2, Math.round((x1 - x0) / 9));
  return (
    <g stroke="currentColor" strokeWidth={1} opacity={0.5}>
      {Array.from({ length: count }, (_, index) => {
        const x = x0 + ((index + 0.5) / count) * (x1 - x0);
        return <line key={index} x1={x} y1={y} x2={x - 5} y2={y + 7} />;
      })}
    </g>
  );
}

const SupportGlyph: React.FC<{
  kind: 'pin' | 'roller' | 'fixed';
  x: number;
  side: 'left' | 'right';
}> = ({ kind, x, side }) => {
  if (kind === 'fixed') {
    const width = 18;
    const wx = side === 'left' ? x - width : x;
    const outsideX = side === 'left' ? x - width : x + width;
    const dir = side === 'left' ? -1 : 1;
    return (
      <g>
        <rect
          x={wx}
          y={BEAM_Y - 46}
          width={width}
          height={92}
          fill="var(--hi-surface-alt)"
          stroke="currentColor"
          strokeWidth={2}
        />
        {Array.from({ length: 7 }, (_, index) => {
          const y = BEAM_Y - 40 + index * 13;
          return (
            <line
              key={index}
              x1={outsideX}
              y1={y}
              x2={outsideX + dir * 10}
              y2={y + 9}
              stroke="currentColor"
              strokeWidth={1}
              opacity={0.55}
            />
          );
        })}
      </g>
    );
  }
  const baseY = BEAM_Y + 34;
  const groundY = kind === 'roller' ? baseY + 13 : baseY + 2;
  return (
    <g>
      <path
        d={`M ${x} ${BEAM_Y + 5} L ${x - 17} ${baseY} L ${x + 17} ${baseY} Z`}
        fill="var(--hi-surface-alt)"
        stroke="currentColor"
        strokeWidth={2}
      />
      {kind === 'roller' && (
        <>
          <circle cx={x - 10} cy={baseY + 7} r={4.5} fill="none" stroke="currentColor" strokeWidth={1.5} />
          <circle cx={x + 10} cy={baseY + 7} r={4.5} fill="none" stroke="currentColor" strokeWidth={1.5} />
        </>
      )}
      <line x1={x - 27} y1={groundY} x2={x + 27} y2={groundY} stroke="currentColor" strokeWidth={2} />
      <GroundHatch x0={x - 27} x1={x + 27} y={groundY} />
    </g>
  );
};

interface BeamDiagramProps {
  span: number;
  support: SupportType;
  loadCase: LoadCase;
  tool: Tool;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onAddPoint: (position: number) => void;
  onAddUdl: (start: number, end: number) => void;
}

/** Interactive beam elevation: click loads to select, click the beam to add. */
const BeamDiagram: React.FC<BeamDiagramProps> = ({
  span,
  support,
  loadCase,
  tool,
  selectedId,
  onSelect,
  onAddPoint,
  onAddUdl,
}) => {
  const [udlStart, setUdlStart] = useState<number | null>(null);
  const sx = (x: number) => BEAM_X0 + (clamp(x, 0, span) / span) * (BEAM_X1 - BEAM_X0);

  const xAt = (event: React.MouseEvent<SVGSVGElement>): number => {
    const rect = event.currentTarget.getBoundingClientRect();
    const ux = ((event.clientX - rect.left) / rect.width) * VIEW_W;
    return clamp(((ux - BEAM_X0) / (BEAM_X1 - BEAM_X0)) * span, 0, span);
  };

  const handleClick = (event: React.MouseEvent<SVGSVGElement>) => {
    const x = Math.round(xAt(event) * 1000) / 1000;
    if (tool === 'point') {
      onAddPoint(x);
      return;
    }
    if (tool === 'udl') {
      if (udlStart === null) {
        setUdlStart(x);
        return;
      }
      const start = Math.round(Math.min(udlStart, x) * 1000) / 1000;
      const end = Math.round(Math.max(udlStart, x) * 1000) / 1000;
      setUdlStart(null);
      if (end - start >= 0.05) onAddUdl(start, end);
      return;
    }
    onSelect(null);
  };

  const hint =
    tool === 'point'
      ? 'Point tool — click the beam to place a point load (kN, unfactored)'
      : tool === 'udl'
        ? udlStart === null
          ? 'UDL tool — click the beam to set the start of the loaded length'
          : 'UDL tool — click again to set the end of the loaded length'
        : 'Select tool — click a load to edit it in the panel on the right';

  return (
    <svg
      viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
      className="block w-full select-none"
      role="img"
      aria-label={`Beam elevation, ${SUPPORT_LABELS[support]} support, span ${span} m`}
      onClick={handleClick}
    >
      <rect x={0} y={0} width={VIEW_W} height={VIEW_H} fill="transparent" />
      <text x={16} y={18} fontSize={12} fill="var(--hi-text-muted)">
        {hint}
      </text>

      {/* supports */}
      {support === 'simply-supported' && (
        <>
          <SupportGlyph kind="pin" x={BEAM_X0} side="left" />
          <SupportGlyph kind="roller" x={BEAM_X1} side="right" />
        </>
      )}
      {support === 'cantilever' && <SupportGlyph kind="fixed" x={BEAM_X0} side="left" />}
      {support === 'fixed-fixed' && (
        <>
          <SupportGlyph kind="fixed" x={BEAM_X0} side="left" />
          <SupportGlyph kind="fixed" x={BEAM_X1} side="right" />
        </>
      )}

      {/* UDLs */}
      {loadCase.udl.map((load) => {
        const x0 = sx(load.start);
        const x1 = sx(load.end);
        const width = Math.max(4, x1 - x0);
        const topY = 44;
        const bottomY = BEAM_Y - 12;
        const selected = selectedId === load.id;
        const arrowCount = Math.max(2, Math.min(16, Math.round(width / 42)));
        const ink = selected ? ACCENT : 'currentColor';
        return (
          <g
            key={load.id}
            className={tool === 'select' ? 'cursor-pointer' : undefined}
            onClick={(event) => {
              if (tool !== 'select') return;
              event.stopPropagation();
              onSelect(load.id);
            }}
          >
            <rect x={x0} y={topY - 18} width={width} height={bottomY - topY + 34} fill="transparent" />
            <rect
              x={x0}
              y={topY}
              width={width}
              height={bottomY - topY}
              fill={selected ? 'var(--hi-navy-soft)' : 'currentColor'}
              fillOpacity={selected ? 1 : 0.06}
            />
            <line x1={x0} y1={topY} x2={x1} y2={topY} stroke={ink} strokeWidth={selected ? 2.6 : 1.6} />
            {Array.from({ length: arrowCount }, (_, index) => {
              const ax = x0 + ((index + 0.5) / arrowCount) * width;
              return (
                <g key={index} stroke={ink} strokeWidth={1.2} fill="none">
                  <line x1={ax} y1={topY} x2={ax} y2={bottomY - 9} />
                  <path d={`M ${ax - 4.5} ${bottomY - 18} L ${ax} ${bottomY} L ${ax + 4.5} ${bottomY - 18}`} />
                </g>
              );
            })}
            <text
              x={(x0 + x1) / 2}
              y={topY - 8}
              textAnchor="middle"
              fontSize={12}
              fontWeight={600}
              fill={ink}
            >
              {load.intensity} kN/m
            </text>
          </g>
        );
      })}

      {/* beam */}
      <rect
        x={BEAM_X0}
        y={BEAM_Y - 5}
        width={BEAM_X1 - BEAM_X0}
        height={10}
        rx={1.5}
        fill="var(--hi-text)"
        opacity={0.86}
      />

      {/* point loads */}
      {loadCase.points.map((load) => {
        const px = sx(load.position);
        const topY = 42;
        const tipY = BEAM_Y - 7;
        const selected = selectedId === load.id;
        const ink = selected ? ACCENT : 'currentColor';
        return (
          <g
            key={load.id}
            className={tool === 'select' ? 'cursor-pointer' : undefined}
            onClick={(event) => {
              if (tool !== 'select') return;
              event.stopPropagation();
              onSelect(load.id);
            }}
          >
            <rect x={px - 24} y={topY - 22} width={48} height={tipY - topY + 34} fill="transparent" />
            <line x1={px} y1={topY} x2={px} y2={tipY - 13} stroke={ink} strokeWidth={2.4} />
            <path d={`M ${px - 6.5} ${tipY - 15} L ${px} ${tipY} L ${px + 6.5} ${tipY - 15} Z`} fill={ink} />
            <text x={px} y={topY - 10} textAnchor="middle" fontSize={12} fontWeight={600} fill={ink}>
              {load.magnitude} kN
            </text>
          </g>
        );
      })}

      {/* live UDL start marker */}
      {udlStart !== null && (
        <g>
          <line
            x1={sx(udlStart)}
            y1={26}
            x2={sx(udlStart)}
            y2={BEAM_Y}
            stroke={ACCENT}
            strokeWidth={1.5}
            strokeDasharray="5 4"
          />
          <circle cx={sx(udlStart)} cy={BEAM_Y} r={4} fill={ACCENT} />
        </g>
      )}

      {/* span dimension */}
      <g stroke="currentColor" strokeWidth={1} opacity={0.45}>
        <line x1={BEAM_X0} y1={VIEW_H - 10} x2={BEAM_X1} y2={VIEW_H - 10} />
        <line x1={BEAM_X0} y1={VIEW_H - 16} x2={BEAM_X0} y2={VIEW_H - 4} />
        <line x1={BEAM_X1} y1={VIEW_H - 16} x2={BEAM_X1} y2={VIEW_H - 4} />
      </g>
      <rect x={(BEAM_X0 + BEAM_X1) / 2 - 52} y={VIEW_H - 25} width={104} height={17} fill="var(--hi-surface)" />
      <text
        x={(BEAM_X0 + BEAM_X1) / 2}
        y={VIEW_H - 12}
        textAnchor="middle"
        fontSize={12}
        fill="var(--hi-text-muted)"
      >
        L = {span.toFixed(3)} m
      </text>
    </svg>
  );
};

// ---------------------------------------------------------------------------
// Result diagrams (SFD / BMD / deflection) and the utilisation table
// ---------------------------------------------------------------------------
const PLOT_W = 1000;
const PLOT_H = 172;
const PLOT_PAD_X = 44;
const PLOT_PAD_Y = 22;

interface DiagramPlotProps {
  title: string;
  unit: string;
  span: number;
  samples: BeamAnalysis['samples'];
  pick: (sample: BeamAnalysis['samples'][number]) => number;
  color: string;
  note: string;
}

const DiagramPlot: React.FC<DiagramPlotProps> = ({ title, unit, span, samples, pick, color, note }) => {
  const midY = PLOT_H / 2;
  const values = samples.map(pick);
  const maxAbs = Math.max(1e-9, ...values.map((value) => Math.abs(value)));
  const xOf = (x: number) => PLOT_PAD_X + (clamp(x, 0, span) / span) * (PLOT_W - 2 * PLOT_PAD_X);
  const yOf = (value: number) => midY - (value / maxAbs) * (PLOT_H / 2 - PLOT_PAD_Y);
  const line = samples
    .map((sample, index) => `${index === 0 ? 'M' : 'L'} ${xOf(sample.x).toFixed(2)} ${yOf(values[index]).toFixed(2)}`)
    .join(' ');
  const area = `${line} L ${xOf(samples[samples.length - 1].x).toFixed(2)} ${midY} L ${xOf(samples[0].x).toFixed(2)} ${midY} Z`;
  let peakIndex = 0;
  values.forEach((value, index) => {
    if (Math.abs(value) > Math.abs(values[peakIndex])) peakIndex = index;
  });
  const peak = samples[peakIndex];
  const peakValue = values[peakIndex];
  const ticks = [
    { x: 0, label: '0' },
    { x: span / 2, label: fmt(span / 2, 1) },
    { x: span, label: fmt(span, 1) },
  ];

  return (
    <div className={`${CARD} p-3`}>
      <div className="mb-1 flex items-center justify-between gap-2 text-[11px]">
        <span className="flex items-center gap-1.5 font-semibold">
          <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: color }} />
          {title}
        </span>
        <span className="font-mono text-[10px] text-[var(--hi-text-muted)]" title={note}>
          max |value| = {fmt(Math.abs(peakValue), 2)} {unit} at x = {fmt(peak.x, 2)} m
        </span>
      </div>
      <svg
        viewBox={`0 0 ${PLOT_W} ${PLOT_H}`}
        className="block w-full select-none"
        role="img"
        aria-label={`${title} diagram for the active load case`}
        style={{ color }}
      >
        <rect x={0} y={0} width={PLOT_W} height={PLOT_H} fill="transparent" />
        {ticks.map((tick) => (
          <g key={tick.x} stroke="currentColor" strokeWidth={1} opacity={0.22}>
            <line x1={xOf(tick.x)} y1={PLOT_PAD_Y} x2={xOf(tick.x)} y2={PLOT_H - PLOT_PAD_Y} />
          </g>
        ))}
        <path d={area} fill="currentColor" fillOpacity={0.16} />
        <line x1={PLOT_PAD_X} y1={midY} x2={PLOT_W - PLOT_PAD_X} y2={midY} stroke="currentColor" strokeWidth={1.2} />
        <path d={line} fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" />
        {ticks.map((tick) => (
          <text
            key={tick.x}
            x={xOf(tick.x)}
            y={PLOT_H - 5}
            textAnchor={tick.x === 0 ? 'start' : tick.x === span ? 'end' : 'middle'}
            fontSize={11}
            fill="var(--hi-text-muted)"
          >
            {tick.label} m
          </text>
        ))}
        <text x={8} y={PLOT_PAD_Y + 4} fontSize={11} fill="var(--hi-text-muted)">
          {note}
        </text>
      </svg>
    </div>
  );
};

interface UtilTableProps {
  checks: UtilisationCheck[];
  overall: boolean | undefined;
}

/** Explicit PASS/FAIL per check. Never shown without the preliminary basis. */
const UtilTable: React.FC<UtilTableProps> = ({ checks, overall }) => {
  if (!checks.length) {
    return <p className="text-[11px] text-[var(--hi-text-muted)]">Checks are unavailable for this input.</p>;
  }
  return (
    <div className="space-y-2 text-[11px]">
      <table className="w-full border-collapse">
        <thead>
          <tr className="text-left text-[9px] uppercase tracking-[0.12em] text-[var(--hi-text-muted)]">
            <th className="py-1 font-semibold">Check</th>
            <th className="py-1 text-right font-semibold">Demand / capacity</th>
            <th className="py-1 text-right font-semibold">Util.</th>
            <th className="py-1 text-right font-semibold">Verdict</th>
          </tr>
        </thead>
        <tbody>
          {checks.map((check) => (
            <tr key={check.id} className={`border-t ${BORDER}`}>
              <td className="py-1.5 pr-2">
                <div className="font-semibold">{check.label}</div>
                <div className="text-[10px] text-[var(--hi-text-muted)]">
                  at x = {fmt(check.at, 2)} m · {check.formula}
                </div>
              </td>
              <td className="py-1.5 text-right font-mono leading-tight">
                {fmt(check.demand, 2)} {check.unit}
                <br />
                <span className="text-[10px] text-[var(--hi-text-muted)]">/ {fmt(check.capacity, 2)}</span>
              </td>
              <td className="py-1.5 text-right font-mono">{fmt(check.ratio * 100, 1)}%</td>
              <td className="py-1.5 text-right">
                <span
                  className={`inline-block px-1.5 py-0.5 text-[10px] font-bold ${
                    check.pass
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                      : 'bg-red-500/15 text-red-700 dark:text-red-400'
                  }`}
                >
                  {check.pass ? 'PASS' : 'FAIL'}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {overall !== undefined && (
        <div
          className={`flex items-center justify-between border ${BORDER} px-2 py-1.5 text-[11px] font-semibold ${
            overall
              ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
              : 'bg-red-500/10 text-red-700 dark:text-red-400'
          }`}
        >
          <span>Overall</span>
          <span>{overall ? 'PASS' : 'FAIL'} — unfactored preliminary only</span>
        </div>
      )}
      <p className="text-[10px] leading-relaxed text-[var(--hi-text-muted)]">{PRELIMINARY_BASIS}</p>
    </div>
  );
};
