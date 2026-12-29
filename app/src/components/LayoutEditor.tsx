import { useMemo, useState } from 'react';
import fontUrl from '../assets/fonts/DejaVuSans.ttf?url';
import iccUrl from '../assets/profiles/sRGB.icc?url';
import { useApp } from '../lib/context';
import { workspaceStore } from '../lib/platform';
import {
  demoLayout,
  flowText,
  layoutPreviewSvg,
  makePage,
  makeTextFrame,
  preflightLayout,
  type LayoutDocument,
} from '../lib/layout';
import { exportLayoutPdf } from '../lib/layout-pdf';

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}

async function loadAssetBytes(url: string): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load layout asset: ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

export function LayoutEditor() {
  const { filesByWorkspace, refreshWorkspaceFiles, notify } = useApp();
  const [document, setDocument] = useState<LayoutDocument>(() => demoLayout());
  const [pageIndex, setPageIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [pdfx, setPdfx] = useState(true);
  const [fileBase, setFileBase] = useState('a3-feature');
  const [openLayout, setOpenLayout] = useState('');

  const page = document.pages[Math.min(pageIndex, document.pages.length - 1)];
  const flow = useMemo(() => flowText(document), [document]);
  const checks = useMemo(() => preflightLayout(document, true), [document]);
  const preview = useMemo(
    () => layoutPreviewSvg(document, Math.min(pageIndex, document.pages.length - 1)),
    [document, pageIndex],
  );
  const layoutFiles = useMemo(
    () => (filesByWorkspace.design || []).filter((file) => !file.isDir && file.path.endsWith('.hilayout.json')),
    [filesByWorkspace.design],
  );

  const updatePage = (index: number, change: (page: LayoutDocument['pages'][number]) => LayoutDocument['pages'][number]) => {
    setDocument((current) => ({
      ...current,
      pages: current.pages.map((entry, position) => (position === index ? change(entry) : entry)),
    }));
  };

  const addPage = () => {
    const added = makePage('A3', 'landscape', `Page ${document.pages.length + 1}`);
    setDocument((current) => ({ ...current, pages: [...current.pages, added] }));
    setPageIndex(document.pages.length);
  };

  const removePage = () => {
    if (document.pages.length <= 1) return;
    setDocument((current) => ({ ...current, pages: current.pages.filter((_, index) => index !== pageIndex) }));
    setPageIndex((current) => Math.max(0, current - 1));
  };

  const movePage = (direction: -1 | 1) => {
    const target = pageIndex + direction;
    if (target < 0 || target >= document.pages.length) return;
    setDocument((current) => {
      const pages = current.pages.slice();
      [pages[pageIndex], pages[target]] = [pages[target], pages[pageIndex]];
      return { ...current, pages };
    });
    setPageIndex(target);
  };

  const addFrame = () => {
    const column = page.frames.length % 2;
    const frame = makeTextFrame(column === 0 ? 48 : 642, 120, 500, 150, true);
    updatePage(pageIndex, (current) => ({ ...current, frames: [...current.frames, frame] }));
  };

  const exportPdf = async () => {
    setBusy(true);
    try {
      const [fontBytes, iccBytes] = await Promise.all([loadAssetBytes(fontUrl), loadAssetBytes(iccUrl)]);
      const bytes = await exportLayoutPdf(document, { fontBytes, iccBytes, pdfx });
      const base = fileBase.trim().replace(/[^a-zA-Z0-9-_]+/g, '-') || 'layout';
      const target = `layout/${base}.pdf`;
      await workspaceStore.writeBinary('design', target, bytesToBase64(bytes));
      await refreshWorkspaceFiles('design');
      notify('success', 'Layout PDF exported', target);
    } catch (error) {
      notify('error', 'Could not export layout PDF', String(error));
    } finally {
      setBusy(false);
    }
  };

  const saveLayout = async () => {
    setBusy(true);
    try {
      const base = fileBase.trim().replace(/[^a-zA-Z0-9-_]+/g, '-') || 'layout';
      const target = `layout/${base}.hilayout.json`;
      await workspaceStore.writeText('design', target, JSON.stringify(document, null, 2));
      await refreshWorkspaceFiles('design');
      notify('success', 'Layout document saved', target);
    } catch (error) {
      notify('error', 'Could not save layout', String(error));
    } finally {
      setBusy(false);
    }
  };

  const loadLayout = async () => {
    if (!openLayout) return;
    setBusy(true);
    try {
      const parsed = JSON.parse(await workspaceStore.readText('design', openLayout)) as LayoutDocument;
      if (!Array.isArray(parsed.pages) || typeof parsed.story !== 'string') throw new Error('Not an HI layout document');
      setDocument(parsed);
      setPageIndex(0);
      notify('success', 'Layout document loaded');
    } catch (error) {
      notify('error', 'Could not load layout', String(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="layout-editor">
      <div className="layout-toolbar">
        <button onClick={addPage}>Add page</button>
        <button onClick={() => movePage(-1)} disabled={pageIndex === 0}>Move page left</button>
        <button onClick={() => movePage(1)} disabled={pageIndex >= document.pages.length - 1}>Move page right</button>
        <button onClick={removePage} disabled={document.pages.length <= 1}>Delete page</button>
        <button onClick={addFrame}>Add linked text frame</button>
        <label className="layout-inline">
          <input type="checkbox" checked={document.master.showPageNumber} onChange={(event) =>
            setDocument((current) => ({ ...current, master: { ...current.master, showPageNumber: event.target.checked } }))
          } />
          Page numbers
        </label>
      </div>

      <div className="layout-grid">
        <aside className="layout-pages">
          <div className="eyebrow">Pages</div>
          {document.pages.map((entry, index) => (
            <button
              key={entry.id}
              className={index === pageIndex ? 'layout-thumb selected' : 'layout-thumb'}
              onClick={() => setPageIndex(index)}
              title={entry.title}
            >
              <div dangerouslySetInnerHTML={{ __html: layoutPreviewSvg(document, index) }} />
              <span>{index + 1}. {entry.title}</span>
            </button>
          ))}
        </aside>

        <div className="layout-stage">
          <div className="layout-page-frame" dangerouslySetInnerHTML={{ __html: preview }} />
          <div className="muted small-text">
            {page.width.toFixed(2)} × {page.height.toFixed(2)} pt · {page.frames.length} text frame(s) ·{' '}
            {flow.lines.filter((line) => line.pageIndex === pageIndex).length} placed lines
          </div>
          <div className="eyebrow">Linked text frames</div>
          <div className="layout-frame-list">
            {page.frames.length === 0 && <p className="muted small-text">No frames on this page.</p>}
            {page.frames.map((frame, index) => (
              <label key={frame.id}>
                <input
                  type="checkbox"
                  checked={frame.linked}
                  onChange={(event) =>
                    updatePage(pageIndex, (current) => ({
                      ...current,
                      frames: current.frames.map((entry, position) =>
                        position === index ? { ...entry, linked: event.target.checked } : entry,
                      ),
                    }))
                  }
                />
                Frame {index + 1} · {Math.round(frame.width)}×{Math.round(frame.height)}
              </label>
            ))}
          </div>
          <div className="eyebrow">Story</div>
          <textarea
            className="layout-story"
            value={document.story}
            onChange={(event) =>
              setDocument((current) => ({ ...current, story: event.target.value }))
            }
          />
        </div>

        <aside className="layout-sidebar">
          <div className="eyebrow">Master page</div>
          <label>
            Brand / logo text
            <input
              value={document.master.brand}
              onChange={(event) =>
                setDocument((current) => ({ ...current, master: { ...current.master, brand: event.target.value } }))
              }
            />
          </label>
          <label>
            Accent colour
            <input
              type="color"
              value={document.master.accent}
              onChange={(event) =>
                setDocument((current) => ({ ...current, master: { ...current.master, accent: event.target.value } }))
              }
            />
          </label>

          <div className="eyebrow">Preflight</div>
          <ul className="layout-checks">
            {checks.map((check) => (
              <li key={check.id} className={`check-${check.status}`}>
                <strong>{check.label}: {check.status}</strong>
                <span>{check.detail}</span>
              </li>
            ))}
          </ul>

          <div className="eyebrow">Export</div>
          <label>
            File name
            <input value={fileBase} onChange={(event) => setFileBase(event.target.value)} />
          </label>
          <label className="layout-inline">
            <input type="checkbox" checked={pdfx} onChange={(event) => setPdfx(event.target.checked)} />
            PDF/X-3 metadata + OutputIntent
          </label>
          <button onClick={() => void exportPdf()} disabled={busy}>Export PDF to Design</button>
          <button onClick={() => void saveLayout()} disabled={busy}>Save layout JSON</button>
          <label>
            Existing layout
            <select value={openLayout} onChange={(event) => setOpenLayout(event.target.value)}>
              <option value="">Choose a layout</option>
              {layoutFiles.map((file) => (
                <option key={file.path} value={file.path}>{file.path}</option>
              ))}
            </select>
          </label>
          <button onClick={() => void loadLayout()} disabled={busy || !openLayout}>Load layout</button>
          <p className="muted small-text">
            PDF export embeds DejaVu Sans and, in PDF/X mode, writes the sRGB ICC OutputIntent,
            TrimBox and PDF/X-3 metadata. pdf-lib does not certify conformance; verify with an
            external preflight tool for production print.
          </p>
        </aside>
      </div>
    </div>
  );
}
