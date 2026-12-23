import { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { base64ToBytes } from '../lib/backend';
import { Icon } from './Icon';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface Props {
  base64: string;
  fileKey?: string;
  gotoPage?: number;
  onPageChange?: (page: number, total: number) => void;
}

export function PdfViewer({ base64, fileKey, gotoPage, onPageChange }: Props) {
  /* eslint-disable @typescript-eslint/no-explicit-any */
  const [doc, setDoc] = useState<any>(null);
  const [numPages, setNumPages] = useState(0);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(1.15);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    let task: ReturnType<typeof pdfjsLib.getDocument> | null = null;
    setLoading(true);
    setError('');
    setDoc(null);
    setNumPages(0);
    try {
      const bytes = base64ToBytes(base64);
      task = pdfjsLib.getDocument({ data: bytes });
      task.promise
        .then((pdf) => {
          if (cancelled) return;
          setDoc(pdf);
          setNumPages(pdf.numPages);
          setPage(1);
        })
        .catch((err: unknown) => {
          if (!cancelled) setError(err instanceof Error ? err.message : String(err));
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    } catch (err) {
      setError(String(err));
      setLoading(false);
    }
    return () => {
      cancelled = true;
      try {
        task?.destroy();
      } catch {
        /* ignore cancellation errors */
      }
    };
  }, [base64, fileKey]);

  useEffect(() => {
    if (gotoPage && doc) {
      const next = Math.min(Math.max(1, gotoPage), numPages || 1);
      setPage(next);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gotoPage, doc]);

  useEffect(() => {
    if (doc && numPages > 0) onPageChange?.(page, numPages);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, numPages, doc]);

  useEffect(() => {
    if (!doc) return;
    let cancelled = false;
    let renderTask: any = null;
    doc
      .getPage(page)
      .then((pdfPage: any) => {
        if (cancelled) return;
        const canvas = canvasRef.current;
        if (!canvas) return;
        const viewport = pdfPage.getViewport({ scale: zoom });
        const ratio = window.devicePixelRatio || 1;
        canvas.width = Math.floor(viewport.width * ratio);
        canvas.height = Math.floor(viewport.height * ratio);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        renderTask = pdfPage.render({
          canvas,
          canvasContext: ctx,
          viewport,
          transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : undefined,
        });
        renderTask.promise.catch((err: any) => {
          if (err?.name !== 'RenderingCancelledException' && !cancelled) {
            setError(err?.message || String(err));
          }
        });
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(String(err));
      });
    return () => {
      cancelled = true;
      try {
        renderTask?.cancel?.();
      } catch {
        /* ignore cancellation errors */
      }
    };
  }, [doc, page, zoom]);

  return (
    <div className="pdf-viewer">
      <div className="pdf-toolbar">
        <div className="toolbar-group">
          <button
            className="btn ghost small"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={!doc || page <= 1}
            title="Previous page"
          >
            ‹
          </button>
          <span className="pdf-page-indicator">
            Page <input
              className="page-input"
              value={page}
              onChange={(event) => {
                const value = Number(event.target.value.replace(/\D/g, ''));
                if (value >= 1 && value <= numPages) setPage(value);
              }}
              aria-label="Page number"
            />{' '}
            of {numPages || '—'}
          </span>
          <button
            className="btn ghost small"
            onClick={() => setPage((p) => Math.min(numPages, p + 1))}
            disabled={!doc || page >= numPages}
            title="Next page"
          >
            ›
          </button>
        </div>
        <div className="toolbar-group">
          <button className="btn ghost small" onClick={() => setZoom((z) => Math.max(0.4, +(z - 0.15).toFixed(2)))} title="Zoom out">
            −
          </button>
          <span className="pdf-zoom">{Math.round(zoom * 100)}%</span>
          <button className="btn ghost small" onClick={() => setZoom((z) => Math.min(4, +(z + 0.15).toFixed(2)))} title="Zoom in">
            +
          </button>
          <button className="btn ghost small" onClick={() => setZoom(1.15)} title="Reset zoom">
            Reset
          </button>
        </div>
        <span className="pdf-engine-badge" title="Rendered with PDF.js">
          PDF.js
        </span>
      </div>
      <div className="pdf-scroll" ref={scrollRef}>
        {loading && <div className="pdf-message">Loading PDF…</div>}
        {error && (
          <div className="pdf-message error">
            <Icon name="pdf" size={20} />
            <span>{error}</span>
          </div>
        )}
        <canvas ref={canvasRef} className="pdf-canvas" style={{ display: error || loading ? 'none' : 'block' }} />
      </div>
    </div>
  );
}
