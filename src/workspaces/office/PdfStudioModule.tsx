import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Eye,
  FileText,
  Highlighter,
  MessageSquare,
  PenLine,
  Plus,
  StickyNote,
  Trash2,
  Upload,
} from 'lucide-react';
import { StudioField, StudioSection, studioButton, studioInput } from '../../components/studio/StudioKit';

type AnnotationKind = 'note' | 'highlight' | 'stamp' | 'signature' | 'callout';

interface Annotation {
  id: string;
  kind: AnnotationKind;
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  color: string;
  scale: number;
}

const ANNOTATION_STYLES: Record<AnnotationKind, { label: string; color: string; icon: React.ReactNode }> = {
  note: { label: 'Sticky note', color: '#f59e0b', icon: <StickyNote className="h-3.5 w-3.5" /> },
  highlight: { label: 'Highlight', color: '#fde047', icon: <Highlighter className="h-3.5 w-3.5" /> },
  stamp: { label: 'Stamp', color: '#dc2626', icon: <FileText className="h-3.5 w-3.5" /> },
  signature: { label: 'Signature', color: '#1d4ed8', icon: <PenLine className="h-3.5 w-3.5" /> },
  callout: { label: 'Scaled callout', color: '#0f766e', icon: <MessageSquare className="h-3.5 w-3.5" /> },
};

const SAMPLE_PAGE_TEXT = [
  'Project document',
  'This page sheet is a live preview of the PDF Studio annotation layer. Upload a local PDF to preview it in the native viewer.',
  'Metadata, annotations and exports remain available even when a browser blocks inline PDF display.',
];

function escapePdfText(value: string): string {
  return value.replace(/[^\x20-\x7e]/g, '?').replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function utf8Bytes(value: string): Uint8Array {
  return new TextEncoder().encode(value);
}

function buildPdf(metadata: Metadata, annotations: Annotation[]): Blob {
  const lines: string[] = [];
  let cursor = 800;
  lines.push(`BT /F1 18 Tf 50 ${cursor} Td (${escapePdfText(metadata.title || 'Untitled')}) Tj ET`);
  cursor -= 24;
  for (const field of [
    metadata.author ? `Author: ${metadata.author}` : '',
    metadata.subject ? `Subject: ${metadata.subject}` : '',
    metadata.keywords ? `Keywords: ${metadata.keywords}` : '',
  ]) {
    if (!field) continue;
    lines.push(`BT /F1 10 Tf 50 ${cursor} Td (${escapePdfText(field)}) Tj ET`);
    cursor -= 16;
  }
  cursor -= 10;
  for (const paragraph of SAMPLE_PAGE_TEXT) {
    for (let index = 0; index < paragraph.length; index += 88) {
      lines.push(`BT /F1 11 Tf 50 ${cursor} Td (${escapePdfText(paragraph.slice(index, index + 88))}) Tj ET`);
      cursor -= 16;
      if (cursor < 80) break;
    }
    if (cursor < 80) break;
    cursor -= 8;
  }
  if (annotations.length > 0 && cursor > 120) {
    lines.push(`BT /F1 11 Tf 50 ${cursor} Td (Annotations) Tj ET`);
    cursor -= 18;
    for (const annotation of annotations) {
      const description = `${annotation.kind.toUpperCase()} p${annotation.page}: ${annotation.text}`;
      for (let index = 0; index < description.length; index += 88) {
        if (cursor < 40) break;
        lines.push(`BT /F1 9 Tf 50 ${cursor} Td (${escapePdfText(description.slice(index, index + 88))}) Tj ET`);
        cursor -= 13;
      }
    }
  }
  const stream = lines.join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${utf8Bytes(stream).length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let output = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (let index = 0; index < objects.length; index += 1) {
    offsets.push(utf8Bytes(output).length);
    output += `${index + 1} 0 obj\n${objects[index]}\nendobj\n`;
  }
  const xref = utf8Bytes(output).length;
  output += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let index = 1; index <= objects.length; index += 1) {
    output += `${String(offsets[index]).padStart(10, '0')} 00000 n \n`;
  }
  output += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Blob([output], { type: 'application/pdf' });
}

interface Metadata {
  title: string;
  author: string;
  subject: string;
  keywords: string;
}

function downloadBlob(name: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  URL.revokeObjectURL(url);
}

export const PdfStudioModule: React.FC = () => {
  const [file, setFile] = useState<File | null>(null);
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  const [nativeView, setNativeView] = useState(false);
  const [metadata, setMetadata] = useState<Metadata>({
    title: 'Untitled PDF',
    author: '',
    subject: '',
    keywords: '',
  });
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [activeKind, setActiveKind] = useState<AnnotationKind>('note');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(100);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState('Page sheet preview');
  const fileInput = useRef<HTMLInputElement | null>(null);
  const pageRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ id: string; startX: number; startY: number; x: number; y: number } | null>(null);

  useEffect(() => {
    return () => {
      if (fileUrl) URL.revokeObjectURL(fileUrl);
    };
  }, [fileUrl]);

  const selected = annotations.find((annotation) => annotation.id === selectedId) ?? null;
  const pageAnnotations = useMemo(
    () => annotations.filter((annotation) => annotation.page === page),
    [annotations, page],
  );

  const upload = (next: File) => {
    setError(null);
    if (next.size > 20 * 1024 * 1024) {
      setError('PDF not loaded: the local file limit is 20 MB.');
      return;
    }
    if (next.type && next.type !== 'application/pdf' && !next.name.toLowerCase().endsWith('.pdf')) {
      setError('Choose a PDF file.');
      return;
    }
    if (fileUrl) URL.revokeObjectURL(fileUrl);
    const url = URL.createObjectURL(next);
    setFile(next);
    setFileUrl(url);
    setNativeView(false);
    setPage(1);
    setStatus(`Loaded ${next.name}`);
  };

  const addAnnotation = (x = 18 + (annotations.length % 4) * 15, y = 24 + (annotations.length % 5) * 12) => {
    const id = `ann-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const style = ANNOTATION_STYLES[activeKind];
    setAnnotations((current) => [
      ...current,
      {
        id,
        kind: activeKind,
        page,
        x,
        y,
        w: activeKind === 'highlight' || activeKind === 'signature' ? 30 : 22,
        h: activeKind === 'highlight' ? 5 : activeKind === 'signature' ? 9 : 14,
        text: activeKind === 'stamp' ? 'REVIEWED' : activeKind === 'signature' ? 'Signed' : 'Note',
        color: style.color,
        scale: 100,
      },
    ]);
    setSelectedId(id);
  };

  const placeAnnotation = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!pageRef.current || (event.target as HTMLElement).closest('[data-annotation]')) return;
    const rect = pageRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(80, ((event.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(88, ((event.clientY - rect.top) / rect.height) * 100));
    addAnnotation(x, y);
  };

  const updateAnnotation = (id: string, patch: Partial<Annotation>) => {
    setAnnotations((current) => current.map((annotation) => (annotation.id === id ? { ...annotation, ...patch } : annotation)));
  };

  const exportPdf = () => {
    const blob = buildPdf(metadata, annotations);
    downloadBlob(`${metadata.title || 'annotated-document'}.pdf`, blob);
    setStatus('PDF with metadata and annotation list exported');
  };

  const exportMarkdown = () => {
    const lines = [
      `# ${metadata.title || 'Untitled PDF'}`,
      '',
      `- Author: ${metadata.author || 'Not set'}`,
      `- Subject: ${metadata.subject || 'Not set'}`,
      `- Keywords: ${metadata.keywords || 'Not set'}`,
      `- Source file: ${file?.name ?? 'Page sheet (no local PDF loaded)'}`,
      '',
      '## Annotations',
    ];
    for (const annotation of annotations) {
      lines.push(`- [${annotation.kind}] page ${annotation.page}, ${annotation.x.toFixed(0)}%, ${annotation.y.toFixed(0)}%: ${annotation.text}`);
    }
    downloadBlob(`${metadata.title || 'annotated-document'}.md`, new Blob([lines.join('\n')], { type: 'text/markdown' }));
    setStatus('Markdown annotation report exported');
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-1.5 border-b border-[var(--hi-border)] px-3 py-1.5 text-[11px]">
        <span className="font-semibold">PDF Studio</span>
        <span className="text-[var(--hi-text-muted)]">{file?.name ?? 'Page sheet'}</span>
        <span className="mx-1 h-4 w-px bg-[var(--hi-border)]" />
        {(['note', 'highlight', 'stamp', 'signature', 'callout'] as AnnotationKind[]).map((kind) => {
          const style = ANNOTATION_STYLES[kind];
          return (
            <button
              key={kind}
              type="button"
              onClick={() => setActiveKind(kind)}
              title={style.label}
              aria-pressed={activeKind === kind}
              className={`flex h-7 items-center gap-1 border px-1.5 text-[10px] ${
                activeKind === kind ? 'border-[var(--hi-navy-accent)] text-[var(--hi-navy-accent)]' : 'border-[var(--hi-border)]'
              }`}
            >
              {style.icon} {style.label}
            </button>
          );
        })}
        <button type="button" onClick={() => addAnnotation()} className={studioButton}>
          <Plus className="h-3 w-3" /> Place
        </button>
        <div className="ml-auto flex items-center gap-1">
          <button type="button" className={studioButton} onClick={() => fileInput.current?.click()}>
            <Upload className="h-3 w-3" /> Upload PDF
          </button>
          <input
            ref={fileInput}
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={(event) => {
              const next = event.target.files?.[0];
              event.target.value = '';
              if (next) upload(next);
            }}
          />
          <button
            type="button"
            className={`${studioButton} ${nativeView && file ? 'border-[var(--hi-navy-accent)] text-[var(--hi-navy-accent)]' : ''}`}
            disabled={!file}
            onClick={() => setNativeView((value) => !value)}
            title={file ? 'Toggle native PDF iframe' : 'Upload a local PDF first'}
          >
            <Eye className="h-3 w-3" /> Native PDF
          </button>
          <button type="button" className={studioButton} onClick={exportPdf}>
            <Download className="h-3 w-3" /> PDF
          </button>
          <button type="button" className={studioButton} onClick={exportMarkdown}>
            <Download className="h-3 w-3" /> Markdown
          </button>
        </div>
      </div>

      {error && <div role="alert" className="border-b border-red-300 bg-red-50 px-3 py-1 text-[11px] text-red-700">{error}</div>}

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <div className="flex w-9 shrink-0 flex-col items-center gap-1 border-r border-[var(--hi-border)] py-2">
          {pageAnnotations.length === 0 && (
            <button type="button" className="flex h-7 w-7 items-center justify-center text-[var(--hi-text-muted)]" onClick={() => addAnnotation()} title="Add annotation" aria-label="Add annotation">
              <Plus className="h-4 w-4" />
            </button>
          )}
          {pageAnnotations.map((annotation) => (
            <button
              key={annotation.id}
              type="button"
              onClick={() => setSelectedId(annotation.id)}
              aria-label={`Annotation ${annotation.kind}`}
              title={annotation.kind}
              className={`flex h-7 w-7 items-center justify-center border ${selectedId === annotation.id ? 'border-[var(--hi-navy-accent)]' : 'border-transparent'}`}
            >
              {ANNOTATION_STYLES[annotation.kind].icon}
            </button>
          ))}
        </div>

        <div className="min-w-0 flex-1 overflow-auto bg-[#e8edf5] p-6 dark:bg-[#081120]">
          {nativeView && fileUrl ? (
            <iframe title="Native PDF preview" src={`${fileUrl}#toolbar=0&navpanes=0`} className="h-full min-h-[420px] w-full border border-[#c9d5e6] bg-white" />
          ) : (
            <div
              className="mx-auto flex flex-col items-center"
              style={{ width: `${Math.max(55, Math.min(130, zoom))}%` }}
            >
              {file && (
                <div className="mb-2 flex items-center gap-1.5 text-[10px] text-[var(--hi-text-muted)]">
                  <FileText className="h-3.5 w-3.5" /> {file.name} · {(file.size / 1024).toFixed(0)} KB
                </div>
              )}
              <div
                ref={pageRef}
                onPointerDown={placeAnnotation}
                className="relative aspect-[595/842] w-full min-w-[280px] bg-white text-[#172033] shadow-[0_8px_30px_rgba(15,23,42,0.18)]"
                aria-label="PDF page sheet preview; click to place an annotation"
              >
                <div className="pointer-events-none absolute inset-0 flex flex-col p-[8%]">
                  <div className="text-[clamp(16px,3vw,30px)] font-bold leading-tight">{metadata.title || 'Untitled PDF'}</div>
                  <div className="mt-2 text-[clamp(8px,1vw,12px)] text-slate-500">
                    {[metadata.author, metadata.subject].filter(Boolean).join(' · ') || 'No author or subject set'}
                  </div>
                  <div className="mt-5 h-px bg-slate-200" />
                  {SAMPLE_PAGE_TEXT.map((paragraph, index) => (
                    <p key={index} className={`${index === 0 ? 'mt-2 text-[11px] font-semibold' : 'mt-3 text-[10px]'} leading-relaxed text-slate-600`}>
                      {paragraph}
                    </p>
                  ))}
                  <div className="mt-auto flex items-center justify-between text-[9px] text-slate-400">
                    <span>{file?.name ?? 'Hi Writer page sheet'}</span>
                    <span>Page {page}</span>
                  </div>
                </div>
                {pageAnnotations.map((annotation) => (
                  <div
                    key={annotation.id}
                    data-annotation
                    role="button"
                    tabIndex={0}
                    aria-label={`${annotation.kind} annotation: ${annotation.text}`}
                    onPointerDown={(event) => {
                      event.stopPropagation();
                      setSelectedId(annotation.id);
                      dragRef.current = {
                        id: annotation.id,
                        startX: event.clientX,
                        startY: event.clientY,
                        x: annotation.x,
                        y: annotation.y,
                      };
                      event.currentTarget.setPointerCapture(event.pointerId);
                    }}
                    onPointerMove={(event) => {
                      if (!dragRef.current || dragRef.current.id !== annotation.id || !pageRef.current) return;
                      const rect = pageRef.current.getBoundingClientRect();
                      updateAnnotation(annotation.id, {
                        x: Math.max(0, Math.min(88, dragRef.current.x + ((event.clientX - dragRef.current.startX) / rect.width) * 100)),
                        y: Math.max(0, Math.min(88, dragRef.current.y + ((event.clientY - dragRef.current.startY) / rect.height) * 100)),
                      });
                    }}
                    onPointerUp={() => { dragRef.current = null; }}
                    onKeyDown={(event) => {
                      if (event.key === 'Delete' || event.key === 'Backspace') {
                        setAnnotations((current) => current.filter((item) => item.id !== annotation.id));
                      }
                    }}
                    style={{
                      left: `${annotation.x}%`,
                      top: `${annotation.y}%`,
                      width: `${annotation.w}%`,
                      height: `${annotation.h}%`,
                      color: annotation.color,
                      borderColor: annotation.color,
                      backgroundColor: annotation.kind === 'highlight' ? `${annotation.color}66` : 'rgba(255,255,255,0.80)',
                      fontSize: `${Math.max(7, 10 * (annotation.scale / 100))}px`,
                    }}
                    className={`absolute cursor-move overflow-hidden border px-1 py-0.5 leading-tight shadow-sm ${
                      selectedId === annotation.id ? 'ring-2 ring-[#38bdf8]' : ''
                    } ${annotation.kind === 'signature' ? 'font-serif italic' : ''} ${annotation.kind === 'highlight' ? 'border-transparent' : ''}`}
                  >
                    {annotation.kind === 'stamp' ? annotation.text.toUpperCase() : annotation.text}
                  </div>
                ))}
              </div>
              <div className="mt-3 flex items-center gap-2 text-[10px]">
                <button type="button" className={studioButton} onClick={() => setZoom((value) => Math.max(55, value - 10))} aria-label="Zoom page out">−</button>
                <span className="w-9 text-center tabular-nums">{zoom}%</span>
                <button type="button" className={studioButton} onClick={() => setZoom((value) => Math.min(130, value + 10))} aria-label="Zoom page in">+</button>
                <span className="mx-2 text-[var(--hi-text-muted)]">Page</span>
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={page}
                  aria-label="Page number"
                  onChange={(event) => setPage(Math.max(1, Math.min(99, Number(event.target.value) || 1)))}
                  className={`${studioInput} w-12 text-center`}
                />
                <span className="text-[var(--hi-text-muted)]">{status}</span>
              </div>
            </div>
          )}
        </div>

        <aside className="w-64 shrink-0 overflow-y-auto border-l border-[var(--hi-border)] pb-16">
          <StudioSection title="Metadata">
            {(['title', 'author', 'subject', 'keywords'] as const).map((field) => (
              <StudioField key={field} label={field}>
                <input
                  value={metadata[field]}
                  onChange={(event) => setMetadata((current) => ({ ...current, [field]: event.target.value }))}
                  className={studioInput}
                />
              </StudioField>
            ))}
          </StudioSection>
          <StudioSection title="Annotation">
            {selected ? (
              <>
                <div className="text-[10px] font-semibold">{ANNOTATION_STYLES[selected.kind].label}</div>
                <label className="block">
                  <span className="mb-1 block text-[9.5px] text-[var(--hi-text-muted)]">Text</span>
                  <textarea
                    value={selected.text}
                    onChange={(event) => updateAnnotation(selected.id, { text: event.target.value })}
                    rows={3}
                    className={`${studioInput} h-auto py-1`}
                  />
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <label>
                    <span className="mb-1 block text-[9.5px] text-[var(--hi-text-muted)]">X %</span>
                    <input type="number" value={selected.x} onChange={(event) => updateAnnotation(selected.id, { x: Number(event.target.value) || 0 })} className={studioInput} />
                  </label>
                  <label>
                    <span className="mb-1 block text-[9.5px] text-[var(--hi-text-muted)]">Y %</span>
                    <input type="number" value={selected.y} onChange={(event) => updateAnnotation(selected.id, { y: Number(event.target.value) || 0 })} className={studioInput} />
                  </label>
                  <label>
                    <span className="mb-1 block text-[9.5px] text-[var(--hi-text-muted)]">Width %</span>
                    <input type="number" min={4} max={90} value={selected.w} onChange={(event) => updateAnnotation(selected.id, { w: Math.max(4, Number(event.target.value) || 4) })} className={studioInput} />
                  </label>
                  <label>
                    <span className="mb-1 block text-[9.5px] text-[var(--hi-text-muted)]">Height %</span>
                    <input type="number" min={2} max={60} value={selected.h} onChange={(event) => updateAnnotation(selected.id, { h: Math.max(2, Number(event.target.value) || 2) })} className={studioInput} />
                  </label>
                </div>
                <StudioField label="Callout scale %">
                  <input
                    type="range"
                    min={50}
                    max={200}
                    value={selected.scale}
                    onChange={(event) => updateAnnotation(selected.id, { scale: Number(event.target.value) })}
                    className="w-full accent-[var(--hi-navy-accent)]"
                  />
                </StudioField>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={selected.color}
                    onChange={(event) => updateAnnotation(selected.id, { color: event.target.value })}
                    aria-label="Annotation color"
                    className="h-7 w-8 border border-[var(--hi-border)] bg-transparent p-0"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setAnnotations((current) => current.filter((item) => item.id !== selected.id));
                      setSelectedId(null);
                    }}
                    className={`${studioButton} text-red-600`}
                  >
                    <Trash2 className="h-3 w-3" /> Delete
                  </button>
                </div>
              </>
            ) : (
              <p className="text-[10px] leading-relaxed text-[var(--hi-text-muted)]">
                Pick a tool above, then click the page sheet to place an annotation. Drag it to move. Nothing leaves the browser.
              </p>
            )}
          </StudioSection>
          <StudioSection title="Local file">
            {file ? (
              <div className="space-y-1 text-[10px] leading-relaxed text-[var(--hi-text-muted)]">
                <div className="truncate font-semibold text-[var(--hi-text)]">{file.name}</div>
                <div>{(file.size / (1024 * 1024)).toFixed(2)} MB · object URL is revoked when replaced or closed</div>
              </div>
            ) : (
              <p className="text-[10px] leading-relaxed text-[var(--hi-text-muted)]">
                No local PDF loaded. The page sheet remains useful for metadata and annotation planning. Uploads are capped at 20 MB.
              </p>
            )}
          </StudioSection>
        </aside>
      </div>
    </div>
  );
};

export default PdfStudioModule;
