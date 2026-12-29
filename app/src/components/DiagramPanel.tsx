import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, PointerEvent as ReactPointerEvent } from 'react';
import { useApp } from '../lib/context';
import { workspaceStore } from '../lib/platform';
import { base64ToBytes, bytesToBase64, fileBaseName, fileExt } from '../lib/backend';
import {
  DIAGRAM_SHAPES,
  cloneDiagram,
  createDiagramDocument,
  createDiagramPdf,
  createEdge,
  createNode,
  createPage,
  defaultNodeSize,
  diagramPageBounds,
  edgeGeometry,
  exportDiagramSvg,
  importDrawioXml,
  importMermaidFlowchart,
  parseDiagramJson,
  serializeDiagram,
  shapePath,
} from '../lib/office-diagrams';
import type {
  DiagramArrow,
  DiagramDocument,
  DiagramEdge,
  DiagramNode,
  DiagramNodeKind,
  DiagramRouting,
} from '../lib/office-diagrams';
import type { FileEntry } from '../lib/types';
import { EmptyState } from './Common';
import { HistoryMenu } from './HistoryMenu';
import { Icon } from './Icon';

const GRID = 10;
const MAX_HISTORY = 60;

function uniqueName(files: FileEntry[], base: string, ext: string): string {
  const names = new Set(files.map((f) => f.path));
  const safeBase = (base.trim() || 'Diagram').replace(/[\\/:*?"<>|]+/g, '-');
  if (!names.has(`${safeBase}.${ext}`)) return `${safeBase}.${ext}`;
  for (let i = 2; i < 1000; i += 1) {
    if (!names.has(`${safeBase}-${i}.${ext}`)) return `${safeBase}-${i}.${ext}`;
  }
  return `${safeBase}-${Date.now()}.${ext}`;
}

function baseName(path: string | null, fallback = 'Diagram'): string {
  if (!path) return fallback;
  const name = fileBaseName(path);
  const dot = name.lastIndexOf('.');
  return (dot > 0 ? name.slice(0, dot) : name).replace(/[\\/:*?"<>|]+/g, '-').trim() || fallback;
}

function snap(value: number, enabled: boolean): number {
  return enabled ? Math.round(value / GRID) * GRID : Math.round(value);
}

async function rasterizeSvg(
  svg: string,
  width: number,
  height: number,
  scale: number,
  type: 'image/png' | 'image/jpeg',
): Promise<Uint8Array> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('Could not rasterise the diagram SVG.'));
      element.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas rendering is not available.');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL(type, 0.92);
    return base64ToBytes(dataUrl.slice(dataUrl.indexOf(',') + 1));
  } finally {
    URL.revokeObjectURL(url);
  }
}

interface DragState {
  id: string;
  pointerId: number;
  startX: number;
  startY: number;
  dx: number;
  dy: number;
}

interface PanState {
  pointerId: number;
  startX: number;
  startY: number;
  scrollLeft: number;
  scrollTop: number;
}

interface Selection {
  kind: 'node' | 'edge';
  id: string;
}

export function DiagramPanel({
  workspace,
  files,
  path,
  onPick,
}: {
  workspace: string;
  files: FileEntry[];
  path: string | null;
  onPick: (path: string | null) => void;
}) {
  const { notify, refreshWorkspaceFiles, addRecent } = useApp();
  const [doc, setDoc] = useState<DiagramDocument | null>(null);
  const docRef = useRef<DiagramDocument | null>(null);
  const [savePath, setSavePath] = useState<string | null>(null);
  const [pageIndex, setPageIndex] = useState(0);
  const pageIndexRef = useRef(0);
  const [dirty, setDirty] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [tool, setTool] = useState<'select' | 'connect' | 'pan'>('select');
  const [connectFrom, setConnectFrom] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [grid, setGrid] = useState(true);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [exportDpi, setExportDpi] = useState(144);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [pan, setPan] = useState<PanState | null>(null);
  const [historyInfo, setHistoryInfo] = useState({ index: 0, length: 0 });
  const historyRef = useRef<DiagramDocument[]>([]);
  const historyIndexRef = useRef(-1);
  const pendingEdit = useRef(false);
  const revisionRef = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [textImportOpen, setTextImportOpen] = useState(false);
  const [textImportValue, setTextImportValue] = useState(
    'flowchart TD\n  A[Start] --> B{Decision}\n  B -->|Yes| C[Done]',
  );
  const [autosavedAt, setAutosavedAt] = useState<Date | null>(null);

  const syncHistoryInfo = useCallback(() => {
    setHistoryInfo({
      index: historyIndexRef.current,
      length: historyRef.current.length,
    });
  }, []);

  const pushHistory = useCallback(
    (next: DiagramDocument) => {
      const base = historyRef.current.slice(0, historyIndexRef.current + 1);
      const recorded = [...base, cloneDiagram(next)].slice(-MAX_HISTORY);
      historyRef.current = recorded;
      historyIndexRef.current = recorded.length - 1;
      syncHistoryInfo();
    },
    [syncHistoryInfo],
  );

  const resetHistory = useCallback(
    (next: DiagramDocument) => {
      historyRef.current = [cloneDiagram(next)];
      historyIndexRef.current = 0;
      syncHistoryInfo();
    },
    [syncHistoryInfo],
  );

  const updateDoc = useCallback(
    (updater: (current: DiagramDocument) => DiagramDocument, record = true) => {
      const current = docRef.current;
      if (!current) return;
      const next = updater(current);
      const safePage = Math.min(pageIndexRef.current, next.pages.length - 1);
      const withPage = { ...next, activePage: safePage };
      docRef.current = withPage;
      setDoc(withPage);
      revisionRef.current += 1;
      setDirty(true);
      if (record) pushHistory(withPage);
    },
    [pushHistory],
  );

  const commitField = useCallback(() => {
    if (!pendingEdit.current) return;
    pendingEdit.current = false;
    if (docRef.current) pushHistory(docRef.current);
  }, [pushHistory]);

  const confirmDiscard = () =>
    !dirty || window.confirm('This diagram has unsaved changes. Discard them?');

  useEffect(() => {
    let cancelled = false;
    if (!path) {
      setDoc(null);
      docRef.current = null;
      setSavePath(null);
      setPageIndex(0);
      pageIndexRef.current = 0;
      setSelection(null);
      setDirty(false);
      setLoading(false);
      return;
    }
    const load = async () => {
      setLoading(true);
      try {
        const ext = fileExt(path);
        let next: DiagramDocument;
        if (ext === 'hidiagram') {
          next = parseDiagramJson(await workspaceStore.readText(workspace, path));
        } else if (ext === 'drawio' || ext === 'xml') {
          next = importDrawioXml(await workspaceStore.readText(workspace, path));
        } else {
          throw new Error('This file is not a HI diagram, Draw.io or Mermaid file.');
        }
        if (cancelled) return;
        setDoc(next);
        docRef.current = next;
        setSavePath(ext === 'hidiagram' ? path : null);
        setPageIndex(next.activePage);
        pageIndexRef.current = next.activePage;
        setSelection(null);
        setConnectFrom(null);
        setTool('select');
        setZoom(1);
        setDirty(ext !== 'hidiagram');
        setAutosavedAt(null);
        revisionRef.current = 0;
        resetHistory(next);
        if (ext !== 'hidiagram') {
          notify('info', 'Diagram imported', 'Save as .hidiagram to keep HI editing data.');
        }
      } catch (err) {
        if (cancelled) return;
        setDoc(null);
        docRef.current = null;
        setSavePath(null);
        setDirty(false);
        revisionRef.current = 0;
        historyRef.current = [];
        historyIndexRef.current = -1;
        syncHistoryInfo();
        notify('error', 'Could not open diagram', err instanceof Error ? err.message : String(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [workspace, path, refreshTick, notify, resetHistory, syncHistoryInfo]);

  useEffect(() => {
    if (!dirty || !savePath || !docRef.current) return;
    const timer = window.setInterval(() => {
      const current = docRef.current;
      if (!current) return;
      const revision = revisionRef.current;
      void workspaceStore
        .writeText(workspace, savePath, serializeDiagram(current), true)
        .then(() => {
          if (revisionRef.current === revision) {
            setDirty(false);
            setAutosavedAt(new Date());
          }
        })
        .catch((err) => {
          notify('error', 'Autosave failed', err instanceof Error ? err.message : String(err));
        });
    }, 30000);
    return () => window.clearInterval(timer);
  }, [dirty, savePath, workspace, notify]);

  const page = doc ? doc.pages[Math.min(pageIndex, doc.pages.length - 1)] : null;
  const previewPage = useMemo(() => {
    if (!page || !drag) return page;
    return {
      ...page,
      nodes: page.nodes.map((node) =>
        node.id === drag.id
          ? {
              ...node,
              x: node.x + (snapEnabled ? snap(drag.dx, true) : Math.round(drag.dx)),
              y: node.y + (snapEnabled ? snap(drag.dy, true) : Math.round(drag.dy)),
            }
          : node,
      ),
    };
  }, [page, drag, snapEnabled]);

  const bounds = useMemo(
    () => (doc ? diagramPageBounds(doc, Math.min(pageIndex, doc.pages.length - 1), true) : null),
    [doc, pageIndex],
  );

  const selectedNode =
    selection?.kind === 'node' ? page?.nodes.find((node) => node.id === selection.id) ?? null : null;
  const selectedEdge =
    selection?.kind === 'edge' ? page?.edges.find((edge) => edge.id === selection.id) ?? null : null;

  const applyDocumentPatch = useCallback(
    (change: (draft: DiagramDocument) => DiagramDocument, record = true) => {
      updateDoc(change, record);
    },
    [updateDoc],
  );

  const updateField = useCallback(
    (change: (draft: DiagramDocument) => DiagramDocument) => {
      pendingEdit.current = true;
      updateDoc(change, false);
    },
    [updateDoc],
  );

  const selectPage = (index: number) => {
    const current = docRef.current;
    if (!current) return;
    const nextIndex = Math.max(0, Math.min(index, current.pages.length - 1));
    const next = { ...current, activePage: nextIndex };
    docRef.current = next;
    setDoc(next);
    pageIndexRef.current = nextIndex;
    setPageIndex(nextIndex);
    setSelection(null);
    setConnectFrom(null);
  };

  const addPage = () => {
    const current = docRef.current;
    if (!current) return;
    const newPage = createPage(`Page ${current.pages.length + 1}`);
    const pages = [...current.pages, newPage];
    const next = { ...current, pages, activePage: pages.length - 1 };
    docRef.current = next;
    setDoc(next);
    pageIndexRef.current = pages.length - 1;
    setPageIndex(pages.length - 1);
    setSelection(null);
    revisionRef.current += 1;
    setDirty(true);
    pushHistory(next);
  };

  const removePage = () => {
    const current = docRef.current;
    if (!current || current.pages.length <= 1) return;
    const index = pageIndexRef.current;
    const nextIndex = Math.max(0, Math.min(index, current.pages.length - 2));
    const pages = current.pages.filter((_, pagePosition) => pagePosition !== index);
    const next = { ...current, pages, activePage: nextIndex };
    docRef.current = next;
    setDoc(next);
    pageIndexRef.current = nextIndex;
    setPageIndex(nextIndex);
    setSelection(null);
    revisionRef.current += 1;
    setDirty(true);
    pushHistory(next);
  };

  const undo = useCallback(() => {
    if (historyIndexRef.current <= 0) return;
    const snapshot = cloneDiagram(historyRef.current[historyIndexRef.current - 1]);
    const currentPage = Math.min(pageIndexRef.current, snapshot.pages.length - 1);
    const next = { ...snapshot, activePage: currentPage };
    historyIndexRef.current -= 1;
    syncHistoryInfo();
    docRef.current = next;
    setDoc(next);
    revisionRef.current += 1;
    setDirty(true);
    setSelection(null);
    setConnectFrom(null);
    pageIndexRef.current = currentPage;
    setPageIndex(currentPage);
  }, [syncHistoryInfo]);

  const redo = useCallback(() => {
    if (historyIndexRef.current >= historyRef.current.length - 1) return;
    const snapshot = cloneDiagram(historyRef.current[historyIndexRef.current + 1]);
    const currentPage = Math.min(pageIndexRef.current, snapshot.pages.length - 1);
    const next = { ...snapshot, activePage: currentPage };
    historyIndexRef.current += 1;
    syncHistoryInfo();
    docRef.current = next;
    setDoc(next);
    revisionRef.current += 1;
    setDirty(true);
    setSelection(null);
    setConnectFrom(null);
    pageIndexRef.current = currentPage;
    setPageIndex(currentPage);
  }, [syncHistoryInfo]);

  const createNew = async () => {
    if (busy || !confirmDiscard()) return;
    setBusy(true);
    try {
      const next = createDiagramDocument('Untitled diagram');
      const target = uniqueName(files, 'Diagram', 'hidiagram');
      await workspaceStore.writeText(workspace, target, serializeDiagram(next), false);
      docRef.current = next;
      setDoc(next);
      setSavePath(target);
      setPageIndex(0);
      pageIndexRef.current = 0;
      setSelection(null);
      setDirty(false);
      resetHistory(next);
      await refreshWorkspaceFiles(workspace);
      onPick(target);
      addRecent(workspace as never, target);
      notify('success', 'Diagram created', target);
    } catch (err) {
      notify('error', 'Could not create diagram', err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!doc || busy) return;
    setBusy(true);
    try {
      const current = docRef.current;
      if (!current) return;
      const existing = savePath && fileExt(savePath) === 'hidiagram' ? savePath : null;
      const target =
        existing || uniqueName(files, baseName(path, baseName(savePath, current.title)), 'hidiagram');
      await workspaceStore.writeText(
        workspace,
        target,
        serializeDiagram({ ...current, activePage: pageIndex }),
        Boolean(existing && target === path),
      );
      setSavePath(target);
      setDirty(false);
      setAutosavedAt(null);
      await refreshWorkspaceFiles(workspace);
      if (target !== path) onPick(target);
      addRecent(workspace as never, target);
      notify('success', 'Diagram saved', target);
    } catch (err) {
      notify('error', 'Could not save diagram', err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const exportDiagram = async (kind: 'svg' | 'png' | 'jpg' | 'pdf') => {
    if (!docRef.current || busy) return;
    setBusy(true);
    try {
      const current = { ...docRef.current, activePage: pageIndexRef.current };
      const base = baseName(savePath || path, baseName(null, current.title));
      const svg = exportDiagramSvg(current, pageIndexRef.current);
      if (kind === 'svg') {
        const target = uniqueName(files, base, 'svg');
        await workspaceStore.writeText(workspace, target, svg, false);
        await refreshWorkspaceFiles(workspace);
        notify('success', 'SVG exported', target);
        return;
      }
      const view = diagramPageBounds(current, pageIndexRef.current);
      const scale = Math.max(0.5, Math.min(4, exportDpi / 96));
      if (kind === 'pdf') {
        const png = await rasterizeSvg(svg, view.width, view.height, scale, 'image/png');
        const pdf = await createDiagramPdf(png, view.width, view.height, current.title);
        const target = uniqueName(files, base, 'pdf');
        await workspaceStore.writeBinary(workspace, target, bytesToBase64(pdf), false);
        await refreshWorkspaceFiles(workspace);
        notify('success', 'PDF exported', target);
        return;
      }
      const mime = kind === 'png' ? 'image/png' : 'image/jpeg';
      const bytes = await rasterizeSvg(svg, view.width, view.height, scale, mime);
      const target = uniqueName(files, base, kind);
      await workspaceStore.writeBinary(workspace, target, bytesToBase64(bytes), false);
      await refreshWorkspaceFiles(workspace);
      notify('success', `${kind.toUpperCase()} exported`, target);
    } catch (err) {
      notify('error', 'Could not export diagram', err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const importFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || busy || !confirmDiscard()) return;
    setBusy(true);
    try {
      const ext = fileExt(file.name);
      let next: DiagramDocument;
      if (ext === 'hidiagram') {
        next = parseDiagramJson(await file.text());
      } else if (ext === 'drawio' || ext === 'xml') {
        next = importDrawioXml(await file.text());
      } else {
        throw new Error('Choose a .hidiagram, .drawio or .xml diagram.');
      }
      const sourceBase = file.name.replace(/\.(hidiagram|drawio|xml)$/i, '') || 'Imported diagram';
      const target = uniqueName(files, sourceBase, 'hidiagram');
      next.title = next.title || sourceBase;
      await workspaceStore.writeText(workspace, target, serializeDiagram(next), false);
      docRef.current = next;
      setDoc(next);
      setSavePath(target);
      setPageIndex(next.activePage);
      pageIndexRef.current = next.activePage;
      setSelection(null);
      setDirty(false);
      resetHistory(next);
      await refreshWorkspaceFiles(workspace);
      onPick(target);
      addRecent(workspace as never, target);
      notify('success', 'Diagram imported', target);
    } catch (err) {
      notify('error', 'Could not import diagram', err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const addFromText = () => {
    const imported = importMermaidFlowchart(textImportValue);
    const importedPage = imported.pages[0];
    if (!importedPage || importedPage.nodes.length === 0) {
      notify('error', 'Nothing to import', 'No Mermaid nodes were found.');
      return;
    }
    updateDoc((current) => {
      const index = pageIndexRef.current;
      return {
        ...current,
        pages: current.pages.map((currentPage, position) => {
          if (position !== index) return currentPage;
          const maxX = currentPage.nodes.reduce((right, node) => Math.max(right, node.x + node.width), 40);
          const offsetX = currentPage.nodes.length > 0 ? maxX + 80 : 60;
          const idMap = new Map<string, string>();
          const nodes = importedPage.nodes.map((node) => {
            const id = `${node.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
            idMap.set(node.id, id);
            return { ...node, id, x: node.x + offsetX, y: node.y + 80 };
          });
          const edges = importedPage.edges.map((edge) => ({
            ...edge,
            id: `${edge.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            from: idMap.get(edge.from) || edge.from,
            to: idMap.get(edge.to) || edge.to,
          }));
          return { ...currentPage, nodes: [...currentPage.nodes, ...nodes], edges: [...currentPage.edges, ...edges] };
        }),
      };
    });
    setTextImportOpen(false);
    notify('success', 'Mermaid inserted', `${importedPage.nodes.length} nodes added.`);
  };

  const deleteSelected = useCallback(() => {
    if (!selection) return;
    updateDoc((current) => ({
      ...current,
      pages: current.pages.map((currentPage, position) => {
        if (position !== pageIndexRef.current) return currentPage;
        if (selection.kind === 'node') {
          return {
            ...currentPage,
            nodes: currentPage.nodes.filter((node) => node.id !== selection.id),
            edges: currentPage.edges.filter((edge) => edge.from !== selection.id && edge.to !== selection.id),
          };
        }
        return { ...currentPage, edges: currentPage.edges.filter((edge) => edge.id !== selection.id) };
      }),
    }));
    setSelection(null);
  }, [selection, updateDoc]);

  const updateSelectedNode = useCallback(
    (patch: Partial<DiagramNode>, record = true) => {
      if (selection?.kind !== 'node') return;
      const change = (current: DiagramDocument): DiagramDocument => ({
        ...current,
        pages: current.pages.map((currentPage, position) =>
          position === pageIndexRef.current
            ? {
                ...currentPage,
                nodes: currentPage.nodes.map((node) =>
                  node.id === selection.id ? { ...node, ...patch } : node,
                ),
              }
            : currentPage,
        ),
      });
      if (record) applyDocumentPatch(change);
      else updateField(change);
    },
    [selection, applyDocumentPatch, updateField],
  );

  const updateSelectedEdge = useCallback(
    (patch: Partial<DiagramEdge>, record = true) => {
      if (selection?.kind !== 'edge') return;
      const change = (current: DiagramDocument): DiagramDocument => ({
        ...current,
        pages: current.pages.map((currentPage, position) =>
          position === pageIndexRef.current
            ? {
                ...currentPage,
                edges: currentPage.edges.map((edge) =>
                  edge.id === selection.id ? { ...edge, ...patch } : edge,
                ),
              }
            : currentPage,
        ),
      });
      if (record) applyDocumentPatch(change);
      else updateField(change);
    },
    [selection, applyDocumentPatch, updateField],
  );

  const addShape = (kind: DiagramNodeKind) => {
    if (!docRef.current) return;
    const view = docRef.current && page ? diagramPageBounds(docRef.current, pageIndexRef.current, true) : null;
    const size = defaultNodeSize(kind);
    const existing = page?.nodes || [];
    const margin = 30;
    const overlaps = (x: number, y: number) =>
      existing.some(
        (node) =>
          x < node.x + node.width + margin &&
          node.x < x + size.width + margin &&
          y < node.y + node.height + margin &&
          node.y < y + size.height + margin,
      );
    const originX = view ? view.viewX + 120 : 80;
    const originY = view ? view.viewY + 100 : 80;
    let x = originX;
    let y = originY;
    for (let attempt = 0; attempt < 120; attempt += 1) {
      const candidateX = originX + (attempt % 3) * 220;
      const candidateY = originY + Math.floor(attempt / 3) * 140;
      if (!overlaps(candidateX, candidateY)) {
        x = candidateX;
        y = candidateY;
        break;
      }
    }
    const node = createNode(kind, x, y, kind === 'text' ? 'Text' : 'Label');
    updateDoc((current) => ({
      ...current,
      pages: current.pages.map((currentPage, position) =>
        position === pageIndexRef.current
          ? { ...currentPage, nodes: [...currentPage.nodes, node] }
          : currentPage,
      ),
    }));
    setSelection({ kind: 'node', id: node.id });
    setTool('select');
  };

  const handleConnectNode = (nodeId: string) => {
    if (!connectFrom) {
      setConnectFrom(nodeId);
      setSelection({ kind: 'node', id: nodeId });
      return;
    }
    if (connectFrom === nodeId) {
      setConnectFrom(null);
      return;
    }
    const edge = createEdge(connectFrom, nodeId);
    updateDoc((current) => ({
      ...current,
      pages: current.pages.map((currentPage, position) =>
        position === pageIndexRef.current
          ? { ...currentPage, edges: [...currentPage.edges, edge] }
          : currentPage,
      ),
    }));
    setSelection({ kind: 'edge', id: edge.id });
    setConnectFrom(null);
  };

  const startMove = (event: ReactPointerEvent<SVGGElement>, node: DiagramNode) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    if (tool === 'connect') {
      handleConnectNode(node.id);
      return;
    }
    if (tool !== 'select') return;
    setSelection({ kind: 'node', id: node.id });
    svgRef.current?.setPointerCapture?.(event.pointerId);
    setDrag({
      id: node.id,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      dx: 0,
      dy: 0,
    });
  };

  const onCanvasPointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (event.button !== 0) return;
    if (tool === 'pan') {
      const element = scrollRef.current;
      if (!element) return;
      svgRef.current?.setPointerCapture?.(event.pointerId);
      setPan({
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        scrollLeft: element.scrollLeft,
        scrollTop: element.scrollTop,
      });
      return;
    }
    if (tool === 'connect') {
      setConnectFrom(null);
      return;
    }
    setSelection(null);
  };

  const onCanvasPointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (drag && event.pointerId === drag.pointerId) {
      setDrag({
        ...drag,
        dx: (event.clientX - drag.startX) / zoom,
        dy: (event.clientY - drag.startY) / zoom,
      });
      return;
    }
    if (pan && event.pointerId === pan.pointerId && scrollRef.current) {
      scrollRef.current.scrollLeft = pan.scrollLeft - (event.clientX - pan.startX);
      scrollRef.current.scrollTop = pan.scrollTop - (event.clientY - pan.startY);
    }
  };

  const onCanvasPointerUp = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (drag && event.pointerId === drag.pointerId) {
      const current = docRef.current;
      if (current) {
        const dx = snapEnabled ? snap(drag.dx, true) : Math.round(drag.dx);
        const dy = snapEnabled ? snap(drag.dy, true) : Math.round(drag.dy);
        if (dx !== 0 || dy !== 0) {
          updateDoc((draft) => ({
            ...draft,
            pages: draft.pages.map((currentPage, position) =>
              position === pageIndexRef.current
                ? {
                    ...currentPage,
                    nodes: currentPage.nodes.map((node) =>
                      node.id === drag.id ? { ...node, x: node.x + dx, y: node.y + dy } : node,
                    ),
                  }
                : currentPage,
            ),
          }));
        }
      }
      if (svgRef.current?.hasPointerCapture?.(drag.pointerId)) {
        svgRef.current.releasePointerCapture(drag.pointerId);
      }
      setDrag(null);
    }
    if (pan && event.pointerId === pan.pointerId) {
      if (svgRef.current?.hasPointerCapture?.(pan.pointerId)) {
        svgRef.current.releasePointerCapture(pan.pointerId);
      }
      setPan(null);
    }
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      if (event.key === 'Delete' || event.key === 'Backspace') {
        if (selection) {
          event.preventDefault();
          deleteSelected();
        }
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        redo();
        return;
      }
      if (event.key === 'Escape') {
        setConnectFrom(null);
        setSelection(null);
        setTool('select');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selection, deleteSelected, undo, redo]);

  const fitToView = () => {
    const element = scrollRef.current;
    if (!element || !bounds) return;
    const scale = Math.min(element.clientWidth / bounds.width, element.clientHeight / bounds.height);
    setZoom(Math.max(0.25, Math.min(1.5, scale)));
  };

  const diagramFiles = files.filter((file) => ['hidiagram', 'drawio', 'xml'].includes(fileExt(file.path)));
  const historyIndex = historyInfo.index;
  const canUndo = historyIndex > 0;
  const canRedo = historyIndex < historyInfo.length - 1;

  if (!path && !doc) {
    return (
      <div className="start-surface">
        <header className="start-head">
          <div>
            <div className="eyebrow">Office · Diagrams</div>
            <h2>Diagrams</h2>
            <p className="muted small-text">
              Build flowcharts, BPMN, UML and network diagrams with HI's own editable .hidiagram
              format. Import Draw.io XML or Mermaid flowcharts; no embedded draw.io web editor is
              used.
            </p>
          </div>
        </header>
        <div className="start-grid">
          <section className="start-card">
            <div className="eyebrow">New or import</div>
            <div className="document-create-actions">
              <button className="btn primary" onClick={() => void createNew()} disabled={busy}>
                <Icon name="plus" size={14} /> New diagram
              </button>
              <button className="btn ghost" onClick={() => fileInput.current?.click()} disabled={busy}>
                <Icon name="upload" size={14} /> Import diagram
              </button>
            </div>
            <input
              ref={fileInput}
              className="hidden-input"
              type="file"
              accept=".hidiagram,.drawio,.xml"
              onChange={(event) => void importFile(event)}
            />
          </section>
          <section className="start-card">
            <div className="eyebrow">Diagrams in this workspace</div>
            {diagramFiles.length === 0 ? (
              <p className="muted small-text">No diagrams yet — create or import one.</p>
            ) : (
              <div className="start-list">
                {diagramFiles.map((file) => (
                  <button key={file.path} className="start-row" onClick={() => onPick(file.path)}>
                    <Icon name="diagram" size={14} />
                    <span className="start-row-name">{file.name}</span>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="diagram-tool">
        <div className="diagram-loading">Opening diagram…</div>
      </div>
    );
  }

  if (!doc || !page || !bounds) {
    return (
      <EmptyState icon="diagram" title="Diagram unavailable" text="The selected file could not be opened as a diagram.">
        <button className="btn" onClick={() => fileInput.current?.click()}>
          <Icon name="upload" size={14} /> Import diagram
        </button>
        <input
          ref={fileInput}
          className="hidden-input"
          type="file"
          accept=".hidiagram,.drawio,.xml"
          onChange={(event) => void importFile(event)}
        />
      </EmptyState>
    );
  }

  const view = diagramPageBounds(doc, pageIndex, true);
  const activePagePreview = previewPage || page;

  return (
    <div className="diagram-tool diagram-editor">
      <div className="diagram-toolbar">
        <div className="diagram-file-area">
          <Icon name="diagram" size={16} />
          <strong className="diagram-title">{doc.title || 'Diagram'}</strong>
          {diagramFiles.length > 1 && (
            <select
              className="select small"
              aria-label="Diagram file"
              value={path || ''}
              onChange={(event) => onPick(event.target.value)}
            >
              {diagramFiles.map((file) => (
                <option key={file.path} value={file.path}>
                  {file.name}
                </option>
              ))}
            </select>
          )}
          <span className="diagram-status">
            {savePath || path || 'Not saved'}
            {dirty ? ' · unsaved changes' : ''}
            {autosavedAt ? ` · autosaved ${autosavedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}
          </span>
        </div>
        <div className="toolbar-group diagram-actions">
          <button className="btn ghost small" onClick={() => void createNew()} disabled={busy}>
            <Icon name="plus" size={14} /> New
          </button>
          <button className="btn ghost small" onClick={() => fileInput.current?.click()} disabled={busy}>
            <Icon name="upload" size={14} /> Import
          </button>
          <input
            ref={fileInput}
            className="hidden-input"
            type="file"
            accept=".hidiagram,.drawio,.xml"
            onChange={(event) => void importFile(event)}
          />
          <button className="btn primary small" onClick={() => void save()} disabled={busy}>
            <Icon name="save" size={14} /> Save
          </button>
          {savePath && (
            <HistoryMenu
              workspace={workspace}
              path={savePath}
              onRestored={() => setRefreshTick((tick) => tick + 1)}
            />
          )}
        </div>
      </div>

      <div className="diagram-toolbar diagram-toolbar-secondary">
        <div className="toolbar-group">
          <button
            className={`btn small ${tool === 'select' ? 'active' : ''}`}
            onClick={() => setTool('select')}
            title="Select and move shapes"
          >
            Select
          </button>
          <button
            className={`btn small ${tool === 'pan' ? 'active' : ''}`}
            onClick={() => setTool('pan')}
            title="Drag the canvas to pan"
          >
            Pan
          </button>
          <button
            className={`btn small ${tool === 'connect' ? 'active' : ''}`}
            onClick={() => setTool('connect')}
            title="Click a source then a target to connect"
          >
            Connect
          </button>
          <button className="btn ghost small" onClick={undo} disabled={!canUndo} title="Undo (Ctrl+Z)">
            Undo
          </button>
          <button className="btn ghost small" onClick={redo} disabled={!canRedo} title="Redo (Ctrl+Shift+Z)">
            Redo
          </button>
          <button className="btn ghost small" onClick={deleteSelected} disabled={!selection}>
            <Icon name="trash" size={14} /> Delete
          </button>
        </div>
        <div className="toolbar-group">
          <button className="btn ghost small" onClick={() => setZoom((value) => Math.max(0.25, value - 0.1))} title="Zoom out">
            −
          </button>
          <button className="btn ghost small" onClick={fitToView} title="Fit to view">
            {Math.round(zoom * 100)}%
          </button>
          <button className="btn ghost small" onClick={() => setZoom((value) => Math.min(2, value + 0.1))} title="Zoom in">
            +
          </button>
          <label className="diagram-check">
            <input type="checkbox" checked={grid} onChange={(event) => setGrid(event.target.checked)} /> Grid
          </label>
          <label className="diagram-check">
            <input type="checkbox" checked={snapEnabled} onChange={(event) => setSnapEnabled(event.target.checked)} /> Snap
          </label>
          <label className="diagram-export-label">
            DPI
            <select
              className="select small"
              value={exportDpi}
              onChange={(event) => setExportDpi(Number(event.target.value))}
            >
              <option value={96}>96</option>
              <option value={144}>144</option>
              <option value={192}>192</option>
              <option value={288}>288</option>
            </select>
          </label>
          <button className="btn ghost small" onClick={() => setTextImportOpen(true)}>
            From text
          </button>
          <button className="btn ghost small" onClick={() => void exportDiagram('svg')} disabled={busy}>
            Export SVG
          </button>
          <button className="btn ghost small" onClick={() => void exportDiagram('png')} disabled={busy}>
            Export PNG
          </button>
          <button className="btn ghost small" onClick={() => void exportDiagram('jpg')} disabled={busy}>
            Export JPEG
          </button>
          <button className="btn ghost small" onClick={() => void exportDiagram('pdf')} disabled={busy}>
            Export PDF
          </button>
        </div>
      </div>

      <div className="diagram-pages">
        <button className="btn ghost small" onClick={addPage}>
          <Icon name="plus" size={13} /> Page
        </button>
        {doc.pages.map((currentPage, index) => (
          <button
            key={currentPage.id}
            className={`diagram-page-tab ${index === pageIndex ? 'active' : ''}`}
            onClick={() => selectPage(index)}
            onDoubleClick={() => {
              const name = window.prompt('Rename page', currentPage.name);
              if (name && name.trim()) {
                updateDoc((current) => ({
                  ...current,
                  pages: current.pages.map((candidate, position) =>
                    position === index ? { ...candidate, name: name.trim() } : candidate,
                  ),
                }));
              }
            }}
            title="Double-click to rename"
          >
            {currentPage.name}
          </button>
        ))}
        <button className="btn ghost small" onClick={removePage} disabled={doc.pages.length <= 1}>
          Delete page
        </button>
      </div>

      <div className="diagram-workspace">
        <aside className="diagram-palette">
          <div className="diagram-panel-title">Shapes</div>
          <div className="diagram-palette-list">
            {DIAGRAM_SHAPES.map((shape) => (
              <button
                key={shape.id}
                className="diagram-shape-button"
                onClick={() => addShape(shape.kind)}
                title={`${shape.category}: ${shape.name}`}
              >
                <svg width={30} height={22} viewBox="0 0 30 22" aria-hidden="true">
                  {shape.kind === 'text' ? (
                    <text x="15" y="17" textAnchor="middle" fontSize="14" fill="currentColor">
                      T
                    </text>
                  ) : (
                    <path
                      d={shapePath(shape.kind, 28, 20)}
                      transform="translate(1 1)"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                    />
                  )}
                </svg>
                <span>{shape.name}</span>
              </button>
            ))}
          </div>
        </aside>

        <div className="diagram-canvas-column">
          <div
            className={`diagram-canvas-scroll ${tool === 'pan' ? 'panning' : ''}`}
            ref={scrollRef}
          >
            <svg
              ref={svgRef}
              className="diagram-canvas"
              width={view.width * zoom}
              height={view.height * zoom}
              viewBox={`${view.viewX} ${view.viewY} ${view.width} ${view.height}`}
              role="img"
              aria-label={doc.title || 'Diagram canvas'}
              onPointerDown={onCanvasPointerDown}
              onPointerMove={onCanvasPointerMove}
              onPointerUp={onCanvasPointerUp}
              onPointerCancel={onCanvasPointerUp}
            >
              <defs>
                <pattern
                  id="hi-diagram-grid"
                  width={GRID * 2}
                  height={GRID * 2}
                  patternUnits="userSpaceOnUse"
                  patternTransform={`translate(${view.viewX} ${view.viewY})`}
                >
                  <path d={`M ${GRID} 0 L 0 0 0 ${GRID}`} fill="none" stroke="#e2e8f0" strokeWidth="1" />
                </pattern>
                <marker id="hi-arrow-open" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse" markerUnits="strokeWidth">
                  <path d="M 1 1 L 9 5 L 1 9" fill="none" stroke="#475569" strokeWidth="1.5" />
                </marker>
                <marker id="hi-arrow-filled" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse" markerUnits="strokeWidth">
                  <path d="M 0 0 L 10 5 L 0 10 Z" fill="#475569" />
                </marker>
                <marker id="hi-arrow-diamond" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse" markerUnits="strokeWidth">
                  <path d="M 0 5 L 5 0 L 10 5 L 5 10 Z" fill="#475569" />
                </marker>
                <marker id="hi-arrow-circle" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse" markerUnits="strokeWidth">
                  <circle cx="5" cy="5" r="4" fill="#475569" />
                </marker>
              </defs>
              <rect
                x={view.viewX}
                y={view.viewY}
                width={view.width}
                height={view.height}
                fill="#ffffff"
              />
              {grid && (
                <rect
                  x={view.viewX}
                  y={view.viewY}
                  width={view.width}
                  height={view.height}
                  fill="url(#hi-diagram-grid)"
                  pointerEvents="none"
                />
              )}
              {activePagePreview.edges.map((edge) => {
                const geometry = edgeGeometry(edge, activePagePreview.nodes);
                if (!geometry) return null;
                const selected = selection?.kind === 'edge' && selection.id === edge.id;
                return (
                  <g
                    key={edge.id}
                    className={`diagram-edge ${selected ? 'selected' : ''}`}
                    onPointerDown={(event) => {
                      if (tool === 'select' && event.button === 0) {
                        event.stopPropagation();
                        setSelection({ kind: 'edge', id: edge.id });
                      }
                    }}
                  >
                    <path d={geometry.d} fill="none" stroke="transparent" strokeWidth="14" />
                    <path
                      d={geometry.d}
                      fill="none"
                      stroke={selected ? '#2563eb' : '#64748b'}
                      strokeWidth={selected ? 3 : 2}
                      strokeLinejoin="round"
                      markerStart={edge.startArrow === 'none' ? undefined : `url(#hi-arrow-${edge.startArrow})`}
                      markerEnd={edge.endArrow === 'none' ? undefined : `url(#hi-arrow-${edge.endArrow})`}
                    />
                    {edge.label && (
                      <text
                        x={geometry.label.x}
                        y={geometry.label.y - 6}
                        textAnchor="middle"
                        fontSize="12"
                        fill="#475569"
                        pointerEvents="none"
                      >
                        {edge.label}
                      </text>
                    )}
                  </g>
                );
              })}
              {activePagePreview.nodes.map((node) => {
                const selected = selection?.kind === 'node' && selection.id === node.id;
                const lines = node.label.split(/\r?\n/).slice(0, 80);
                const lineHeight = node.fontSize * 1.25;
                const firstY =
                  node.kind === 'actor'
                    ? node.height - 8 - (lines.length - 1) * lineHeight
                    : node.height / 2 - ((lines.length - 1) * lineHeight) / 2;
                return (
                  <g
                    key={node.id}
                    className={`diagram-node ${selected ? 'selected' : ''} ${
                      connectFrom === node.id ? 'connect-source' : ''
                    }`}
                    transform={`translate(${node.x} ${node.y})`}
                    onPointerDown={(event) => startMove(event, node)}
                  >
                    {node.kind !== 'text' && (
                      <path
                        d={shapePath(node.kind, node.width, node.height)}
                        fill={node.fill}
                        stroke={node.stroke}
                        strokeWidth="2"
                        strokeLinejoin="round"
                      />
                    )}
                    {selected && (
                      <rect
                        x={-5}
                        y={-5}
                        width={node.width + 10}
                        height={node.height + 10}
                        rx="4"
                        fill="none"
                        stroke="#2563eb"
                        strokeWidth="1.5"
                        strokeDasharray="5 4"
                        pointerEvents="none"
                      />
                    )}
                    {connectFrom === node.id && (
                      <circle cx={node.width - 8} cy={8} r="5" fill="#16a34a" pointerEvents="none" />
                    )}
                    {lines.map((line, lineIndex) => (
                      <text
                        key={lineIndex}
                        x={node.width / 2}
                        y={firstY + lineIndex * lineHeight}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fontSize={node.fontSize}
                        fill={node.textColor}
                        pointerEvents="none"
                      >
                        {line}
                      </text>
                    ))}
                  </g>
                );
              })}
            </svg>
          </div>
          {tool === 'connect' && (
            <div className="diagram-hint">
              Connect: click a source shape{connectFrom ? ', then a target' : ' to begin'}.
            </div>
          )}
        </div>

        <aside
          className="diagram-inspector"
          onFocusCapture={() => {
            pendingEdit.current = false;
          }}
          onBlurCapture={commitField}
        >
          <div className="diagram-panel-title">Inspector</div>
          {selectedNode && (
            <div className="diagram-inspector-form">
              <label>
                Label
                <textarea
                  rows={2}
                  value={selectedNode.label}
                  onChange={(event) => updateSelectedNode({ label: event.target.value }, false)}
                />
              </label>
              <label>
                Shape
                <select
                  value={selectedNode.kind}
                  onChange={(event) => updateSelectedNode({ kind: event.target.value as DiagramNodeKind })}
                >
                  {DIAGRAM_SHAPES.map((shape) => (
                    <option key={shape.id} value={shape.kind}>
                      {shape.category} · {shape.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="diagram-field-row">
                <label>
                  X
                  <input
                    type="number"
                    value={selectedNode.x}
                    onChange={(event) =>
                      Number.isFinite(Number(event.target.value)) &&
                      updateSelectedNode({ x: Math.round(Number(event.target.value)) }, false)
                    }
                  />
                </label>
                <label>
                  Y
                  <input
                    type="number"
                    value={selectedNode.y}
                    onChange={(event) =>
                      Number.isFinite(Number(event.target.value)) &&
                      updateSelectedNode({ y: Math.round(Number(event.target.value)) }, false)
                    }
                  />
                </label>
              </div>
              <div className="diagram-field-row">
                <label>
                  W
                  <input
                    type="number"
                    value={selectedNode.width}
                    onChange={(event) => {
                      const value = Number(event.target.value);
                      if (Number.isFinite(value)) updateSelectedNode({ width: Math.max(16, Math.round(value)) }, false);
                    }}
                  />
                </label>
                <label>
                  H
                  <input
                    type="number"
                    value={selectedNode.height}
                    onChange={(event) => {
                      const value = Number(event.target.value);
                      if (Number.isFinite(value)) updateSelectedNode({ height: Math.max(16, Math.round(value)) }, false);
                    }}
                  />
                </label>
                <label>
                  Font
                  <input
                    type="number"
                    value={selectedNode.fontSize}
                    onChange={(event) => {
                      const value = Number(event.target.value);
                      if (Number.isFinite(value)) updateSelectedNode({ fontSize: Math.max(8, Math.min(96, Math.round(value))) }, false);
                    }}
                  />
                </label>
              </div>
              <div className="diagram-field-row">
                <label>
                  Fill
                  <input
                    type="color"
                    value={/^#[0-9a-f]{6}$/i.test(selectedNode.fill) ? selectedNode.fill : '#ffffff'}
                    onChange={(event) => updateSelectedNode({ fill: event.target.value })}
                  />
                </label>
                <label>
                  Stroke
                  <input
                    type="color"
                    value={/^#[0-9a-f]{6}$/i.test(selectedNode.stroke) ? selectedNode.stroke : '#ffffff'}
                    onChange={(event) => updateSelectedNode({ stroke: event.target.value })}
                  />
                </label>
                <label>
                  Text
                  <input
                    type="color"
                    value={/^#[0-9a-f]{6}$/i.test(selectedNode.textColor) ? selectedNode.textColor : '#000000'}
                    onChange={(event) => updateSelectedNode({ textColor: event.target.value })}
                  />
                </label>
              </div>
              <button className="btn ghost small" onClick={() => updateSelectedNode({ fill: 'none' })}>
                Remove fill
              </button>
            </div>
          )}
          {selectedEdge && (
            <div className="diagram-inspector-form">
              <label>
                Label
                <input
                  value={selectedEdge.label}
                  onChange={(event) => updateSelectedEdge({ label: event.target.value }, false)}
                />
              </label>
              <label>
                Routing
                <select
                  value={selectedEdge.routing}
                  onChange={(event) => updateSelectedEdge({ routing: event.target.value as DiagramRouting })}
                >
                  <option value="orthogonal">Orthogonal</option>
                  <option value="straight">Straight</option>
                  <option value="curved">Curved</option>
                </select>
              </label>
              <label>
                Start arrow
                <select
                  value={selectedEdge.startArrow}
                  onChange={(event) => updateSelectedEdge({ startArrow: event.target.value as DiagramArrow })}
                >
                  {['none', 'open', 'filled', 'diamond', 'circle'].map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                End arrow
                <select
                  value={selectedEdge.endArrow}
                  onChange={(event) => updateSelectedEdge({ endArrow: event.target.value as DiagramArrow })}
                >
                  {['none', 'open', 'filled', 'diamond', 'circle'].map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </label>
              <button className="btn ghost small" onClick={deleteSelected}>
                Delete connector
              </button>
            </div>
          )}
          {!selectedNode && !selectedEdge && (
            <div className="diagram-inspector-form">
              <p className="diagram-helper">
                Select a shape or connector to edit it. Use <strong>Connect</strong> and click two shapes
                to add a connector. Drag shapes with <strong>Select</strong>; drag the canvas with{' '}
                <strong>Pan</strong>.
              </p>
              <label>
                Diagram title
                <input
                  value={doc.title}
                  onChange={(event) =>
                    updateField((current) => ({ ...current, title: event.target.value }))
                  }
                />
              </label>
            </div>
          )}
          <div className="diagram-inspector-footer">
            <span>{page.nodes.length} shapes · {page.edges.length} connectors</span>
          </div>
        </aside>
      </div>

      {textImportOpen && (
        <div className="diagram-modal-backdrop" role="presentation" onClick={() => setTextImportOpen(false)}>
          <div className="diagram-modal" role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()}>
            <h3>Insert Mermaid flowchart</h3>
            <p>HI parses the flowchart subset: nodes, labels, edges and edge labels.</p>
            <textarea
              rows={10}
              value={textImportValue}
              onChange={(event) => setTextImportValue(event.target.value)}
              aria-label="Mermaid flowchart source"
            />
            <div className="toolbar-group">
              <button className="btn primary small" onClick={addFromText}>
                Insert
              </button>
              <button className="btn ghost small" onClick={() => setTextImportOpen(false)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
