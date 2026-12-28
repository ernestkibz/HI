/**
 * PdfViewer — HI-owned PDF document reader.
 *
 * Uses the HI PDF document model (pdf-engine): page geometry, metadata,
 * outline, our own content-stream text layer, and in-document search.
 * Visual page rendering (paints, images and vector graphics) is the next PDF
 * milestone; this slice displays the text layer of each page.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Icon } from './Icon';
import { readPdfDocument, searchPdfDocument, type PdfDocumentModel } from '../lib/pdf-engine';

interface Props {
  base64: string;
  fileKey?: string;
  gotoPage?: number;
  onPageChange?: (page: number, total: number) => void;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function highlighted(text: string, query: string): ReactNode {
  const needle = query.trim();
  if (!needle) return text;
  const parts = text.split(new RegExp(`(${escapeRegExp(needle)})`, 'gi'));
  const lower = needle.toLowerCase();
  return parts.map((part, index) =>
    part.toLowerCase() === lower ? (
      <mark key={index}>{part}</mark>
    ) : (
      <span key={index}>{part}</span>
    ),
  );
}

export function PdfViewer({ base64, fileKey, gotoPage, onPageChange }: Props) {
  const [model, setModel] = useState<PdfDocumentModel | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [pageIndex, setPageIndex] = useState(0);
  const [query, setQuery] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setModel(null);
    setPageIndex(0);
    readPdfDocument(base64)
      .then((next) => {
        if (!cancelled) setModel(next);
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
    if (!model || !gotoPage) return;
    setPageIndex(Math.min(Math.max(gotoPage, 1), model.pageCount) - 1);
  }, [gotoPage, model]);

  const page = model?.pages[pageIndex] ?? null;

  useEffect(() => {
    if (model) onPageChange?.(pageIndex + 1, model.pageCount);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageIndex, model]);

  const hits = useMemo(() => searchPdfDocument(model?.pages ?? [], query), [model, query]);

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
                {item.index}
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
        <div className="pdf-search">
          <Icon name="search" size={13} />
          <input
            className="input"
            placeholder="Search text in document"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Search text in document"
          />
        </div>
        <span
          className="pdf-engine-badge"
          title="HI-owned PDF parser and text layer. Visual page rendering is the next PDF milestone."
        >
          HI PDF · text layer
        </span>
      </div>
      {query.trim() && (
        <div className="pdf-search-results">
          {hits.length === 0 && (
            <span className="muted small-text">No matches for “{query.trim()}”.</span>
          )}
          {hits.map((hit) => (
            <button
              key={hit.page}
              className="pdf-hit"
              onClick={() => setPageIndex(hit.page - 1)}
              title={hit.snippets.join(' … ')}
            >
              Page {hit.page} · {hit.count} {hit.count === 1 ? 'match' : 'matches'}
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
              <strong>Page {page.index}</strong>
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
            {page.hasText ? (
              <div className="pdf-page-text">{highlighted(page.text, query)}</div>
            ) : (
              <div className="pdf-message">
                This page has no extractable text layer. Scanned pages and embedded-font
                encodings without a ToUnicode map are not readable yet.
              </div>
            )}
          </article>
        </div>
      </div>
    </div>
  );
}
