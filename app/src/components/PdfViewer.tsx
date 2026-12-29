/**
 * PdfViewer — HI-owned PDF document reader.
 *
 * Uses the HI PDF document model (pdf-engine): page geometry, metadata,
 * outline, our own content-stream text layer, and in-document search.
 * Search supports case-sensitive and whole-word filters plus occurrence
 * navigation. Visual page rendering (paints, images and vector graphics) is the
 * next PDF milestone; this slice displays the text layer of each page.
 */
import { useEffect, useMemo, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { Icon } from './Icon';
import {
  findPdfMatches,
  readPdfDocument,
  searchPdfDocument,
  type PdfDocumentModel,
  type PdfSearchOptions,
} from '../lib/pdf-engine';
import type { PdfAnnotation, PdfInkPoint, PdfRect } from '../lib/pdf-annotate';
import {
  fillPdfFormFields,
  initialPdfFormValues,
  readPdfFormFields,
  type PdfFormField,
  type PdfFormValues,
} from '../lib/pdf-forms';

interface Props {
  base64: string;
  fileKey?: string;
  gotoPage?: number;
  onPageChange?: (page: number, total: number) => void;
  onTextSelect?: (page: number, start: number, end: number, quote: string) => void;
  onSavePdf?: (bytes: Uint8Array) => Promise<void> | void;
  annotations?: PdfAnnotation[];
  onAddHighlight?: (page: number, rect: PdfRect, note: string) => void;
  onAddInk?: (page: number, points: PdfInkPoint[], note: string) => void;
}

function highlighted(
  text: string,
  query: string,
  options: PdfSearchOptions,
  activeOffset?: number,
): ReactNode {
  const starts = findPdfMatches(text, query, options);
  if (starts.length === 0) return text;
  const needleLength = query.trim().length;
  const nodes: ReactNode[] = [];
  let cursor = 0;
  starts.forEach((start, index) => {
    if (start > cursor) {
      nodes.push(<span key={`text-${cursor}`}>{text.slice(cursor, start)}</span>);
    }
    nodes.push(
      <mark
        key={`match-${start}-${index}`}
        className={start === activeOffset ? 'is-active' : undefined}
      >
        {text.slice(start, start + needleLength)}
      </mark>,
    );
    cursor = start + needleLength;
  });
  if (cursor < text.length) {
    nodes.push(<span key={`text-${cursor}`}>{text.slice(cursor)}</span>);
  }
  return nodes;
}

export function PdfViewer({ base64, fileKey, gotoPage, onPageChange, onTextSelect, onSavePdf, annotations = [], onAddHighlight, onAddInk }: Props) {
  const [model, setModel] = useState<PdfDocumentModel | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [pageIndex, setPageIndex] = useState(0);
  const [query, setQuery] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [activeMatch, setActiveMatch] = useState(0);
  const [viewMode, setViewMode] = useState<'visual' | 'text'>('visual');
  const [fields, setFields] = useState<PdfFormField[]>([]);
  const [formValues, setFormValues] = useState<PdfFormValues>({});
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formMessage, setFormMessage] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [highlightMode, setHighlightMode] = useState(false);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [draftRect, setDraftRect] = useState<PdfRect | null>(null);
  const [pendingHighlight, setPendingHighlight] = useState<{ page: number; rect: PdfRect } | null>(null);
  const [highlightNote, setHighlightNote] = useState('');
  const [inkMode, setInkMode] = useState(false);
  const [inkStroke, setInkStroke] = useState<PdfInkPoint[] | null>(null);
  const [zoom, setZoom] = useState(1);

  const changeZoom = (value: number) => {
    const bounded = Math.min(4, Math.max(0.5, value));
    setZoom(Math.round(bounded * 100) / 100);
  };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setModel(null);
    setPageIndex(0);
    setFields([]);
    setFormValues({});
    setShowForm(false);
    setFormMessage(null);
    setFormError(null);
    Promise.all([readPdfDocument(base64), readPdfFormFields(base64).catch(() => [])])
      .then(([next, nextFields]) => {
        if (cancelled) return;
        setModel(next);
        setFields(nextFields);
        setFormValues(initialPdfFormValues(nextFields));
        setShowForm(nextFields.length > 0);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [base64, fileKey]);

  useEffect(() => {
    setHighlightMode(false);
    setDragStart(null);
    setDraftRect(null);
    setPendingHighlight(null);
    setHighlightNote('');
    setInkMode(false);
    setInkStroke(null);
  }, [pageIndex, base64, fileKey]);

  useEffect(() => {
    if (!model || !gotoPage) return;
    setPageIndex(Math.min(Math.max(gotoPage, 1), model.pageCount) - 1);
  }, [gotoPage, model]);

  const page = model?.pages[pageIndex] ?? null;

  useEffect(() => {
    if (model) onPageChange?.(pageIndex + 1, model.pageCount);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageIndex, model]);

  const hits = useMemo(
    () => searchPdfDocument(model?.pages ?? [], query, { caseSensitive, wholeWord }),
    [model, query, caseSensitive, wholeWord],
  );
  const matches = useMemo(
    () => hits.flatMap((hit) => hit.starts.map((start) => ({ page: hit.page, start }))),
    [hits],
  );
  const activeIndex = matches.length > 0 ? Math.min(activeMatch, matches.length - 1) : 0;
  const active = matches[activeIndex] ?? null;

  useEffect(() => {
    setActiveMatch(0);
  }, [query, caseSensitive, wholeWord, model]);

  useEffect(() => {
    if (!query.trim()) return;
    document.querySelector('.pdf-page-text mark.is-active')?.scrollIntoView({ block: 'center' });
  }, [activeIndex, pageIndex, viewMode, query, caseSensitive, wholeWord]);

  const setFormValue = (name: string, value: string | boolean | string[]) => {
    setFormValues((current) => ({ ...current, [name]: value }));
  };

  const saveForm = async () => {
    if (!onSavePdf || saving) return;
    setSaving(true);
    setFormError(null);
    setFormMessage(null);
    try {
      const bytes = await fillPdfFormFields(base64, formValues);
      await onSavePdf(bytes);
      setFormMessage('Filled form values were saved to the PDF.');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const pointInPage = (event: ReactPointerEvent<SVGSVGElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width)),
      y: Math.min(1, Math.max(0, (event.clientY - bounds.top) / bounds.height)),
    };
  };

  const startHighlightDrag = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (inkMode && onAddInk) {
      event.preventDefault();
      const point = pointInPage(event);
      event.currentTarget.setPointerCapture(event.pointerId);
      setInkStroke([point]);
      return;
    }
    if (!highlightMode || !onAddHighlight) return;
    event.preventDefault();
    const point = pointInPage(event);
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragStart(point);
    setDraftRect({ x: point.x, y: point.y, w: 0, h: 0 });
  };

  const moveHighlightDrag = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (inkStroke) {
      const point = pointInPage(event);
      setInkStroke((stroke) => {
        if (!stroke) return stroke;
        const last = stroke[stroke.length - 1];
        if (last && Math.abs(last.x - point.x) < 0.002 && Math.abs(last.y - point.y) < 0.002) return stroke;
        if (stroke.length >= 2000) return stroke;
        return [...stroke, point];
      });
      return;
    }
    if (!dragStart) return;
    const point = pointInPage(event);
    setDraftRect({
      x: Math.min(dragStart.x, point.x),
      y: Math.min(dragStart.y, point.y),
      w: Math.abs(point.x - dragStart.x),
      h: Math.abs(point.y - dragStart.y),
    });
  };

  const endHighlightDrag = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (inkStroke) {
      const point = pointInPage(event);
      const stroke = inkStroke;
      setInkStroke(null);
      const finished = [...stroke, point];
      if (finished.length < 2 || !onAddInk) return;
      onAddInk(page?.index ?? pageIndex + 1, finished, '');
      setInkMode(false);
      return;
    }
    if (!dragStart) return;
    const point = pointInPage(event);
    const rect: PdfRect = {
      x: Math.min(dragStart.x, point.x),
      y: Math.min(dragStart.y, point.y),
      w: Math.abs(point.x - dragStart.x),
      h: Math.abs(point.y - dragStart.y),
    };
    setDragStart(null);
    setDraftRect(null);
    if (rect.w < 0.01 || rect.h < 0.01) return;
    setPendingHighlight({ page: page?.index ?? pageIndex + 1, rect });
    setHighlightNote('');
    setHighlightMode(false);
  };

  const saveHighlight = () => {
    if (!pendingHighlight || !onAddHighlight) return;
    onAddHighlight(pendingHighlight.page, pendingHighlight.rect, highlightNote.trim());
    setPendingHighlight(null);
    setHighlightNote('');
  };

  const jumpToMatch = (target: number) => {
    if (matches.length === 0) return;
    const index = (target + matches.length) % matches.length;
    const match = matches[index];
    if (!match) return;
    setActiveMatch(index);
    if (viewMode !== 'text') setViewMode('text');
    if (match.page !== pageIndex + 1) setPageIndex(match.page - 1);
  };

  if (loading) {
    return (
      <div className="pdf-viewer">
        <div className="pdf-toolbar">
          <span className="pdf-page-indicator">Opening PDF…</span>
        </div>
        <div className="pdf-scroll">
          <div className="pdf-message">Reading the HI PDF document model…</div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="pdf-viewer">
        <div className="pdf-toolbar">
          <span className="pdf-page-indicator">PDF error</span>
        </div>
        <div className="pdf-scroll">
          <div className="pdf-message error">{error}</div>
        </div>
      </div>
    );
  }

  if (!model || !page) {
    return (
      <div className="pdf-viewer">
        <div className="pdf-scroll">
          <div className="pdf-message">This PDF has no pages.</div>
        </div>
      </div>
    );
  }

  const total = model.pageCount;

  return (
    <div className="pdf-viewer">
      <div className="pdf-toolbar">
        <div className="pdf-page-indicator">
          <button
            className="btn ghost small"
            onClick={() => setPageIndex((current) => Math.max(0, current - 1))}
            disabled={pageIndex === 0}
            aria-label="Previous page"
          >
            <Icon name="chevron-left" size={13} />
          </button>
          <span>Page</span>
          <select
            className="select small"
            value={pageIndex}
            onChange={(event) => setPageIndex(Number(event.target.value))}
            aria-label="Page"
          >
            {model.pages.map((item) => (
              <option key={item.index} value={item.index - 1}>
                {item.label}
              </option>
            ))}
          </select>
          <span>of {total}</span>
          <button
            className="btn ghost small"
            onClick={() => setPageIndex((current) => Math.min(total - 1, current + 1))}
            disabled={pageIndex >= total - 1}
            aria-label="Next page"
          >
            <Icon name="chevron-right" size={13} />
          </button>
        </div>
        <div className="pdf-view-toggle" role="group" aria-label="PDF view mode">
          <button
            className={`btn small ${viewMode === 'visual' ? 'primary' : 'ghost'}`}
            onClick={() => setViewMode('visual')}
          >
            Visual
          </button>
          <button
            className={`btn small ${viewMode === 'text' ? 'primary' : 'ghost'}`}
            onClick={() => {
              setViewMode('text');
              setHighlightMode(false);
              setInkMode(false);
            }}
          >
            Text
          </button>
        </div>
        <div className="pdf-zoom" role="group" aria-label="Zoom">
          <button
            className="btn ghost small"
            onClick={() => changeZoom(zoom - 0.25)}
            disabled={zoom <= 0.5}
            aria-label="Zoom out"
            title="Zoom out"
          >
            <Icon name="minus" size={13} />
          </button>
          <select
            className="select small"
            value={String(zoom)}
            onChange={(event) => changeZoom(Number(event.target.value))}
            aria-label="Zoom level"
          >
            {Array.from(new Set([0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4, zoom]))
              .sort((a, b) => a - b)
              .map((level) => (
                <option key={level} value={String(level)}>
                  {Math.round(level * 100)}%
                </option>
              ))}
          </select>
          <button
            className="btn ghost small"
            onClick={() => changeZoom(zoom + 0.25)}
            disabled={zoom >= 4}
            aria-label="Zoom in"
            title="Zoom in"
          >
            <Icon name="plus" size={13} />
          </button>
        </div>
        {onAddHighlight && (
          <button
            className={`btn small ${highlightMode ? 'primary' : 'ghost'}`}
            onClick={() => {
              if (viewMode !== 'visual') setViewMode('visual');
              setPendingHighlight(null);
              setInkMode(false);
              setHighlightMode((value) => !value);
            }}
            title="Drag on the page to highlight a region"
          >
            Highlight
          </button>
        )}
        {onAddInk && (
          <button
            className={`btn small ${inkMode ? 'primary' : 'ghost'}`}
            onClick={() => {
              if (viewMode !== 'visual') setViewMode('visual');
              setHighlightMode(false);
              setPendingHighlight(null);
              setInkMode((value) => !value);
            }}
            title="Draw a freehand ink stroke on the page"
          >
            Ink
          </button>
        )}
        <div className="pdf-search">
          <Icon name="search" size={13} />
          <input
            className="input"
            placeholder="Search text in document"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Search text in document"
          />
          <button
            className={`btn small ${caseSensitive ? 'primary' : 'ghost'}`}
            onClick={() => setCaseSensitive((value) => !value)}
            aria-pressed={caseSensitive}
            title="Match case"
          >
            Aa
          </button>
          <button
            className={`btn small ${wholeWord ? 'primary' : 'ghost'}`}
            onClick={() => setWholeWord((value) => !value)}
            aria-pressed={wholeWord}
            title="Match whole word"
          >
            Whole word
          </button>
        </div>
        {fields.length > 0 && (
          <button
            className={`btn small ${showForm ? 'primary' : 'ghost'}`}
            onClick={() => setShowForm((value) => !value)}
          >
            Form fields ({fields.length})
          </button>
        )}
        <span
          className="pdf-engine-badge"
          title="HI-owned PDF parser, text layer and basic visual page rendering."
        >
          HI PDF · text layer + basic render
        </span>
      </div>
      {pendingHighlight && (
        <div className="pdf-highlight-banner">
          <span>Highlight on page {pendingHighlight.page}</span>
          <input
            className="input small"
            placeholder="Optional note"
            value={highlightNote}
            onChange={(event) => setHighlightNote(event.target.value)}
            aria-label="Highlight note"
          />
          <button className="btn primary small" onClick={saveHighlight}>
            Add highlight
          </button>
          <button
            className="btn ghost small"
            onClick={() => {
              setPendingHighlight(null);
              setHighlightNote('');
            }}
          >
            Cancel
          </button>
        </div>
      )}
      {query.trim() && (
        <div className="pdf-search-results">
          {matches.length > 0 && (
            <>
              <button
                className="btn ghost small"
                onClick={() => jumpToMatch(activeIndex - 1)}
                aria-label="Previous match"
                title="Previous match"
              >
                <Icon name="chevron-left" size={13} />
              </button>
              <span className="muted small-text">
                {activeIndex + 1} of {matches.length}
              </span>
              <button
                className="btn ghost small"
                onClick={() => jumpToMatch(activeIndex + 1)}
                aria-label="Next match"
                title="Next match"
              >
                <Icon name="chevron-right" size={13} />
              </button>
            </>
          )}
          {hits.length === 0 && (
            <span className="muted small-text">No matches for “{query.trim()}”.</span>
          )}
          {hits.map((hit) => (
            <button
              key={hit.page}
              className="pdf-hit"
              onClick={() => {
                const first = matches.findIndex((match) => match.page === hit.page);
                if (first >= 0) jumpToMatch(first);
              }}
              title={hit.snippets.join(' … ')}
            >
              Page {model.pages[hit.page - 1]?.label ?? hit.page} · {hit.count}{' '}
              {hit.count === 1 ? 'match' : 'matches'}
            </button>
          ))}
        </div>
      )}
      <div className="pdf-reader-body">
        {model.outline.length > 0 && (
          <aside className="pdf-outline" aria-label="Outline">
            <div className="pane-heading compact">
              <h3>Outline</h3>
            </div>
            {model.outline.map((entry, index) => (
              <button
                key={`${index}-${entry.title}`}
                className="pdf-outline-item"
                style={{ paddingLeft: 10 + entry.depth * 12 }}
                disabled={entry.page === null}
                onClick={() => {
                  if (entry.page !== null) setPageIndex(entry.page);
                }}
              >
                {entry.title}
              </button>
            ))}
          </aside>
        )}
        <div className="pdf-scroll">
          <article className="pdf-text-page">
            <div className="pdf-page-meta">
              <strong>Page {page.label}</strong>
              <span className="muted small-text">
                {Math.round(page.width)} × {Math.round(page.height)} pt
                {page.rotation ? ` · rotated ${page.rotation}°` : ''}
              </span>
              {page.hasText && (
                <span className="muted small-text">
                  {page.text.length.toLocaleString()} characters extracted
                </span>
              )}
            </div>
            {viewMode === 'visual' ? (
              page.graphics.shapes.length || page.graphics.texts.length ? (
                <svg
                  className={`pdf-page-svg${highlightMode || inkMode ? ' is-annotating' : ''}`}
                  style={{ width: `${zoom * 100}%` }}
                  viewBox={`0 0 ${page.width} ${page.height}`}
                  role="img"
                  aria-label={`Page ${page.index} visual rendering`}
                  onPointerDown={startHighlightDrag}
                  onPointerMove={moveHighlightDrag}
                  onPointerUp={endHighlightDrag}
                >
                  <rect x={0} y={0} width={page.width} height={page.height} fill="#ffffff" />
                  <g transform={`translate(0 ${page.height}) scale(1 -1)`}>
                    {page.graphics.shapes.map((shape, index) => (
                      <path
                        key={index}
                        d={shape.d}
                        fill={shape.fill ?? 'none'}
                        fillRule={shape.fillRule}
                        stroke={shape.stroke ?? 'none'}
                        strokeWidth={shape.lineWidth}
                      />
                    ))}
                  </g>
                  {page.graphics.texts.map((item, index) => (
                    <text
                      key={index}
                      x={item.x}
                      y={page.height - item.y}
                      fontSize={item.size}
                      fontFamily="Helvetica, Arial, sans-serif"
                      fill={item.fill}
                    >
                      {item.text}
                    </text>
                  ))}
                  {annotations
                    .filter(
                      (annotation) =>
                        annotation.kind === 'highlight' &&
                        annotation.page === page.index &&
                        annotation.rect,
                    )
                    .map((annotation) => {
                      const rect = annotation.rect as PdfRect;
                      const color = annotation.color ?? '#ffe066';
                      return (
                        <rect
                          key={annotation.id}
                          x={rect.x * page.width}
                          y={rect.y * page.height}
                          width={rect.w * page.width}
                          height={rect.h * page.height}
                          fill={color}
                          fillOpacity={0.35}
                          stroke={color}
                          strokeOpacity={0.8}
                          strokeWidth={0.8}
                        />
                      );
                    })}
                  {annotations
                    .filter(
                      (annotation) =>
                        annotation.kind === 'ink' &&
                        annotation.page === page.index &&
                        (annotation.points?.length ?? 0) > 1,
                    )
                    .map((annotation) => (
                      <polyline
                        key={annotation.id}
                        points={(annotation.points ?? [])
                          .map((point) => `${point.x * page.width},${point.y * page.height}`)
                          .join(' ')}
                        fill="none"
                        stroke={annotation.color ?? '#d43a3a'}
                        strokeWidth={annotation.width ?? 2}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    ))}
                  {inkStroke && (
                    <polyline
                      points={inkStroke
                        .map((point) => `${point.x * page.width},${point.y * page.height}`)
                        .join(' ')}
                      fill="none"
                      stroke="#d43a3a"
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeDasharray="6 4"
                    />
                  )}
                  {draftRect && (
                    <rect
                      x={draftRect.x * page.width}
                      y={draftRect.y * page.height}
                      width={draftRect.w * page.width}
                      height={draftRect.h * page.height}
                      fill="#ffe066"
                      fillOpacity={0.25}
                      stroke="#b58b00"
                      strokeWidth={0.8}
                      strokeDasharray="4 3"
                    />
                  )}
                </svg>
              ) : (
                <div className="pdf-message">
                  This page has no renderable vector shapes or positioned text yet. Use Text view
                  to see its extracted text layer.
                </div>
              )
            ) : page.hasText ? (
              <div
                className="pdf-page-text"
                style={{ fontSize: `${zoom}em` }}
                onMouseUp={(event) => {
                  const selection = window.getSelection();
                  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return;
                  const range = selection.getRangeAt(0);
                  const container = event.currentTarget;
                  if (!container.contains(range.startContainer) || !container.contains(range.endContainer)) return;
                  const before = document.createRange();
                  before.selectNodeContents(container);
                  before.setEnd(range.startContainer, range.startOffset);
                  const start = before.toString().length;
                  const quote = range.toString();
                  if (quote.trim()) onTextSelect?.(page.index + 1, start, start + quote.length, quote);
                }}
              >
                {highlighted(
                  page.text,
                  query,
                  { caseSensitive, wholeWord },
                  active?.page === page.index ? active.start : undefined,
                )}
              </div>
            ) : (
              <div className="pdf-message">
                This page has no extractable text layer. Scanned pages and embedded-font
                encodings without a ToUnicode map are not readable yet.
              </div>
            )}
          </article>
        </div>
        {showForm && fields.length > 0 && (
          <aside className="pdf-form-panel" aria-label="PDF form fields">
            <div className="pane-heading compact">
              <h3>Form fields</h3>
              <span className="muted small-text">{fields.length}</span>
            </div>
            <div className="pdf-form-scroll">
              {fields.map((field) => {
                const value = formValues[field.name];
                return (
                  <div className="pdf-form-field" key={field.name}>
                    <div className="pdf-form-head">
                      <span className="pdf-form-label">{field.name}</span>
                      <span className="muted small-text">
                        {field.kind}
                        {field.required ? ' · required' : ''}
                      </span>
                    </div>
                    {field.kind === 'text' &&
                      (field.multiline ? (
                        <textarea
                          rows={3}
                          aria-label={field.name}
                          disabled={field.readOnly}
                          value={typeof value === 'string' ? value : ''}
                          onChange={(event) => setFormValue(field.name, event.target.value)}
                        />
                      ) : (
                        <input
                          type="text"
                          aria-label={field.name}
                          disabled={field.readOnly}
                          value={typeof value === 'string' ? value : ''}
                          onChange={(event) => setFormValue(field.name, event.target.value)}
                        />
                      ))}
                    {field.kind === 'checkbox' && (
                      <label className="pdf-form-inline">
                        <input
                          type="checkbox"
                          disabled={field.readOnly}
                          checked={Boolean(value)}
                          onChange={(event) => setFormValue(field.name, event.target.checked)}
                        />
                        Checked
                      </label>
                    )}
                    {field.kind === 'radio' && (
                      <div className="pdf-form-options">
                        {(field.options ?? []).map((option) => (
                          <label key={option} className="pdf-form-inline">
                            <input
                              type="radio"
                              name={`pdf-field-${field.name}`}
                              disabled={field.readOnly}
                              checked={value === option}
                              onChange={() => setFormValue(field.name, option)}
                            />
                            {option}
                          </label>
                        ))}
                      </div>
                    )}
                    {(field.kind === 'dropdown' || field.kind === 'optionlist') && (
                      <select
                        aria-label={field.name}
                        disabled={field.readOnly}
                        value={Array.isArray(value) ? value[0] ?? '' : ''}
                        onChange={(event) => setFormValue(field.name, [event.target.value])}
                      >
                        <option value="">(none)</option>
                        {(field.options ?? []).map((option) => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        ))}
                      </select>
                    )}
                    {field.kind !== 'text' &&
                      field.kind !== 'checkbox' &&
                      field.kind !== 'radio' &&
                      field.kind !== 'dropdown' &&
                      field.kind !== 'optionlist' && (
                        <span className="muted small-text">Not editable in this slice.</span>
                      )}
                  </div>
                );
              })}
            </div>
            {formError && <div className="pdf-form-message error">{formError}</div>}
            {formMessage && <div className="pdf-form-message">{formMessage}</div>}
            {onSavePdf ? (
              <div className="pdf-form-actions">
                <button className="btn primary small" onClick={saveForm} disabled={saving}>
                  {saving ? 'Saving…' : 'Save filled PDF'}
                </button>
              </div>
            ) : (
              <div className="pdf-form-actions muted small-text">
                Opened read-only; open from a workspace to save field values.
              </div>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
