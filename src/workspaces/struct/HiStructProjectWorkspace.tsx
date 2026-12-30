import React, { useMemo, useState } from 'react';
import { useProjectDocument } from '../../context/useProjectDocument';
import { computeBeam } from '../../core/structBeam';
import {
  beamInputsOf,
  structDocumentSpec,
  type StructDocumentState,
} from '../../core/structDocument';

const FIELD_META: { key: keyof ReturnType<typeof beamInputsOf>; label: string; unit: string }[] = [
  { key: 'span', label: 'Span', unit: 'm' },
  { key: 'udl', label: 'Load', unit: 'kN/m' },
  { key: 'elasticModulus', label: 'E', unit: 'N/mm²' },
  { key: 'inertia', label: 'I', unit: 'mm⁴' },
  { key: 'sectionModulus', label: 'W', unit: 'mm³' },
  { key: 'yieldStrength', label: 'fy', unit: 'N/mm²' },
  { key: 'deflectionLimit', label: 'Deflection limit', unit: 'L / x' },
];

/** Hi Struct on the real project document: beam inputs saved, results derived. */
export const HiStructProjectWorkspace: React.FC = () => {
  const doc = useProjectDocument(structDocumentSpec);
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  const results = useMemo(() => {
    if (!doc) return null;
    try {
      return computeBeam(beamInputsOf(doc.state));
    } catch (error) {
      return error instanceof Error ? error.message : 'Invalid input';
    }
  }, [doc]);

  if (!doc) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 text-center">
        <div className="max-w-md space-y-2">
          <h2 className="text-lg font-bold">Hi Struct</h2>
          <p className="text-sm opacity-70">
            Open or create a project from the project bar above to run a saved beam check.
          </p>
        </div>
      </div>
    );
  }

  const state: StructDocumentState = doc.state;

  const commitField = async (key: string) => {
    const draft = drafts[key];
    if (draft === undefined) return;
    const value = Number(draft);
    if (!Number.isFinite(value) || String(value) === String(state[key as keyof StructDocumentState])) {
      return;
    }
    await doc.execute('struct.setField', { field: key, value });
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const exportReport = () => {
    if (!results || typeof results === 'string') return;
    const report = [
      state.title,
      '',
      `Span: ${state.span} m`,
      `Load: ${state.udl} kN/m`,
      `E: ${state.elasticModulus} N/mm²`,
      `I: ${state.inertia} mm⁴`,
      `W: ${state.sectionModulus} mm³`,
      `fy: ${state.yieldStrength} N/mm²`,
      `Deflection limit: L/${state.deflectionLimit}`,
      '',
      `Max moment: ${results.moment.toFixed(2)} kN·m`,
      `Bending stress: ${results.stress.toFixed(2)} N/mm²`,
      `Utilisation: ${(results.utilisation * 100).toFixed(1)}%`,
      `Deflection: ${results.deflection.toFixed(2)} mm (allowed ${results.allowedDeflection.toFixed(2)} mm)`,
      `L/x: ${Number.isFinite(results.deflectionRatio) ? `L/${results.deflectionRatio.toFixed(0)}` : 'n/a'}`,
      `Result: ${results.ok ? 'PASS' : 'FAIL'}`,
    ].join('\n');
    const blob = new Blob([report], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'beam-check.txt';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="flex items-center gap-2 px-3 py-2 border-b border-[#c9d5e6] dark:border-[#1b2a47] text-xs">
        <span className="font-bold text-sm">{state.title}</span>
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
          onClick={exportReport}
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
        >
          Export report
        </button>
        <span className="ml-auto opacity-60">rev {doc.revision}</span>
        {doc.error && <span className="text-red-500">{doc.error}</span>}
      </div>

      <div className="flex-1 overflow-auto p-4">
        <div className="max-w-3xl mx-auto grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            {FIELD_META.map((field) => (
              <label key={field.key} className="flex items-center gap-2 text-xs">
                <span className="w-28 shrink-0 opacity-70">{field.label}</span>
                <input
                  type="number"
                  value={drafts[field.key] ?? String(state[field.key as keyof StructDocumentState])}
                  onChange={(event) =>
                    setDrafts((prev) => ({ ...prev, [field.key]: event.target.value }))
                  }
                  onBlur={() => void commitField(field.key)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') void commitField(field.key);
                  }}
                  className="w-32 px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent"
                />
                <span className="opacity-50">{field.unit}</span>
              </label>
            ))}
          </div>

          <div className="p-3 border border-[#c9d5e6] dark:border-[#1b2a47] space-y-1.5 text-xs">
            <div className="uppercase tracking-[0.1em] opacity-50">Results</div>
            {typeof results === 'string' && <div className="text-red-500">{results}</div>}
            {results && typeof results !== 'string' && (
              <>
                <div>Max moment: <b>{results.moment.toFixed(2)}</b> kN·m</div>
                <div>Bending stress: <b>{results.stress.toFixed(2)}</b> N/mm²</div>
                <div>Utilisation: <b>{(results.utilisation * 100).toFixed(1)}%</b></div>
                <div>
                  Deflection: <b>{results.deflection.toFixed(2)}</b> mm (allowed{' '}
                  {results.allowedDeflection.toFixed(2)} mm)
                </div>
                <div>
                  L/x:{' '}
                  <b>
                    {Number.isFinite(results.deflectionRatio)
                      ? `L/${results.deflectionRatio.toFixed(0)}`
                      : 'n/a'}
                  </b>
                </div>
                <div
                  className={results.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500'}
                >
                  <b>{results.ok ? 'PASS' : 'FAIL'}</b>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
