import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { FileExplorer } from '../components/FileExplorer';
import { PdfViewer } from '../components/PdfViewer';
import { HistoryMenu } from '../components/HistoryMenu';
import { EmptyState } from '../components/Common';
import { PaneResizer, usePersistedSize } from '../components/Workbench';
import { Icon } from '../components/Icon';
import { ModulePlaceholder, WorkspaceModuleBar, resolveModule, useWorkspaceModule } from '../components/WorkspaceFrame';
import { WORKSPACE_MODULES, moduleIdForTool } from '../lib/workspaceModules';
import { backend, fileExt, isTauri } from '../lib/backend';
import { workspaceStore } from '../lib/platform';
import { useApp } from '../lib/context';
import { renderMarkdown } from '../lib/markdown';
import {
  EMPTY_REFERENCE,
  formatCitation,
  parseBibtex,
  toBibtex,
  type Reference,
} from '../lib/bibtex';
import { parseCslJson, parseRis, toCslJson, toRis } from '../lib/references';
import {
  EMPTY_LIBRARY_META,
  addCollection,
  addSavedSearch,
  allTags,
  deleteCollection,
  deleteSavedSearch,
  filterReferences,
  normaliseLibraryMeta,
  setReferenceTags,
  toggleCollectionReference,
  type LibraryMeta,
} from '../lib/library-meta';
import { parseReferenceFile } from '../lib/reference-formats';
import { buildCitationGraph, layoutCitationGraph } from '../lib/citation-graph';
import {
  applyCitations,
  getCslStyle,
  importCslStyle,
  listCslStyles,
  referenceToCslItem,
  renderBibliography,
  type CslStyle,
} from '../lib/csl';
import {
  EMPTY_REVIEW_STATE,
  addEvidenceColumn,
  addEvidenceRow,
  addReadingQueueItem,
  bulkMarkRead,
  deleteEvidenceColumn,
  deleteEvidenceRow,
  evidenceCsv,
  filterQueue,
  normaliseReviewState,
  queueCounts,
  removeReadingQueueItem,
  setEvidenceCell,
  setReadingNote,
  setReadingPriority,
  setReadingStatus,
  type EvidenceColumnType,
  type ReadingPriority,
  type ReadingStatus,
  type ReviewState,
} from '../lib/research-review';
import { findDuplicateGroups, mergeDuplicateGroup } from '../lib/reference-duplicates';
import { resolveIdentifier } from '../lib/reference-resolve';
import { anchorFromText, reanchor, type AnnotationAnchor } from '../lib/annotation-anchor';
import { parseXfdf, toXfdf } from '../lib/xfdf';
import { readPdfDocument } from '../lib/pdf-engine';
import type { FileEntry } from '../lib/types';

type ResearchTool = 'references' | 'pdf' | 'writing' | 'review';

/** Research modules that currently have a working HI interface. */
const WORKING_RESEARCH_TOOLS: ResearchTool[] = ['references', 'pdf', 'writing', 'review'];

interface Annotation {
  id: string;
  file: string;
  page: number;
  note: string;
  created: number;
  anchor?: AnnotationAnchor;
}

const REFERENCES_FILE = 'references.json';
const LIBRARY_META_FILE = 'library-meta.json';
const ANNOTATIONS_FILE = 'annotations.json';

function mergeRefs(existing: Reference[], incoming: Reference[]): Reference[] {
  const map = new Map(existing.map((ref) => [ref.key, ref]));
  for (const ref of incoming) {
    let key = ref.key;
    if (map.has(key) && map.get(key)?.title !== ref.title) {
      let i = 2;
      while (map.has(`${key}${i}`)) i += 1;
      key = `${key}${i}`;
    }
    map.set(key, { ...ref, key });
  }
  return Array.from(map.values());
}

function uniqueName(files: FileEntry[], base: string, ext: string): string {
  const names = new Set(files.map((f) => f.path));
  if (!names.has(`${base}.${ext}`)) return `${base}.${ext}`;
  for (let i = 2; i < 1000; i += 1) {
    if (!names.has(`${base}-${i}.${ext}`)) return `${base}-${i}.${ext}`;
  }
  return `${base}-${Date.now()}.${ext}`;
}

export default function Research() {
  const [sidebarWidth, setSidebarWidth, resetSidebarWidth] = usePersistedSize('research.sidebar', 268, 200, 460);
  const { filesByWorkspace, openRequest, consumeOpenRequest, openFile } = useApp();
  const [moduleId, setModuleId] = useWorkspaceModule('research', 'references');
  const activeModule = resolveModule('research', moduleId);
  const tool: ResearchTool | null = WORKING_RESEARCH_TOOLS.includes(moduleId as ResearchTool)
    ? (moduleId as ResearchTool)
    : null;
  const setTool = (id: ResearchTool) => setModuleId(id);
  const [pdfPath, setPdfPath] = useState<string | null>(null);
  const [writePath, setWritePath] = useState<string | null>(null);

  const files = filesByWorkspace.research || [];
  const pdfs = useMemo(() => files.filter((f) => !f.isDir && fileExt(f.path) === 'pdf'), [files]);
  const writables = useMemo(
    () => files.filter((f) => !f.isDir && ['md', 'qmd', 'txt'].includes(fileExt(f.path))),
    [files],
  );

  useEffect(() => {
    if (openRequest && openRequest.workspace === 'research') {
      const path = openRequest.path;
      if (path) {
        const ext = fileExt(path);
        if (ext === 'pdf' || openRequest.tool === 'pdf') {
          setPdfPath(path);
          setTool('pdf');
        } else if (['bib', 'json'].includes(ext) || openRequest.tool === 'references') {
          setTool('references');
        } else {
          setWritePath(path);
          setTool('writing');
        }
      } else if (openRequest.tool && moduleIdForTool('research', openRequest.tool)) {
        setModuleId(openRequest.tool);
      }
      consumeOpenRequest();
    }
  }, [openRequest, consumeOpenRequest]);

  return (
    <div className="workspace">
      <div className="ws-sidebar" style={{ width: sidebarWidth }}>
        <FileExplorer
          workspace="research"
          onOpen={(path, forcedTool) => {
            const ext = fileExt(path);
            if (forcedTool === 'pdf' || ext === 'pdf') {
              setPdfPath(path);
              setTool('pdf');
            } else if (['bib', 'json'].includes(ext)) {
              setTool('references');
            } else {
              setWritePath(path);
              setTool('writing');
            }
          }}
          activePath={tool === 'pdf' ? pdfPath : tool === 'writing' ? writePath : null}
        />
        <div className="ws-sidebar-note">
          <div className="eyebrow">Research workflow</div>
          <p>Import BibTeX, read PDFs, pin page notes, then write with citations in one place.</p>
          <button className="btn ghost small" onClick={() => openFile('research', undefined, 'references')}>
            Open reference library <Icon name="chevron-right" size={12} />
          </button>
        </div>
      </div>
      <PaneResizer
        label="Resize file panel"
        value={sidebarWidth}
        min={200}
        max={460}
        onChange={setSidebarWidth}
        onReset={resetSidebarWidth}
      />
      <div className="ws-main">
        <WorkspaceModuleBar
          workspace="research"
          modules={WORKSPACE_MODULES.research}
          active={moduleId}
          onSelect={setModuleId}
          meta={
            <span className="tool-tabs-info">
              {files.length} files · {pdfs.length} PDFs · {writables.length} documents
            </span>
          }
        />
        <div className="tool-surface">
          {tool === 'references' && <ReferencesTool workspace="research" />}
          {tool === 'pdf' && (
            <PdfLibraryTool
              workspace="research"
              pdfs={pdfs}
              path={pdfPath}
              onPick={setPdfPath}
            />
          )}
          {tool === 'writing' && (
            <WritingTool
              workspace="research"
              files={files}
              writables={writables}
              path={writePath}
              onPick={setWritePath}
            />
          )}
          {tool === 'review' && <ReviewTool workspace="research" />}
          {!tool && <ModulePlaceholder workspace="research" module={activeModule} />}
        </div>
      </div>
    </div>
  );
}

/* ----------------------------- References ---------------------------- */

function ReferencesTool({ workspace }: { workspace: string }) {
  const { notify, refreshWorkspaceFiles } = useApp();
  const [listWidth, setListWidth, resetListWidth] = usePersistedSize('research.references', 330, 240, 620);
  const [refs, setRefs] = useState<Reference[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [style, setStyle] = useState<'apa' | 'vancouver' | 'author-year'>('apa');
  const [editing, setEditing] = useState<Reference | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [meta, setMeta] = useState<LibraryMeta>(EMPTY_LIBRARY_META);
  const [collectionFilter, setCollectionFilter] = useState('');
  const [tagFilter, setTagFilter] = useState('');
  const [searchName, setSearchName] = useState('');
  const [tagDraft, setTagDraft] = useState('');
  const [collectionDraft, setCollectionDraft] = useState('');
  const [showDuplicates, setShowDuplicates] = useState(false);
  const [identifierDraft, setIdentifierDraft] = useState('');
  const [resolving, setResolving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const text = await workspaceStore.readText(workspace, REFERENCES_FILE);
      const parsed = JSON.parse(text);
      setRefs(Array.isArray(parsed) ? parsed : []);
    } catch {
      // No library file yet: collect entries from .bib files in the workspace.
      try {
        const files = await workspaceStore.list(workspace);
        const sources = files.filter((f) => !f.isDir && ['bib', 'ris', 'enw', 'nbib'].includes(fileExt(f.path)));
        let merged: Reference[] = [];
        for (const source of sources) {
          try {
            const text = await workspaceStore.readText(workspace, source.path);
            merged = mergeRefs(merged, parseReferenceFile(source.path, text));
          } catch {
            /* skip unreadable reference file */
          }
        }
        setRefs(merged);
      } catch {
        setRefs([]);
      }
    }
    try {
      const text = await workspaceStore.readText(workspace, LIBRARY_META_FILE);
      setMeta(normaliseLibraryMeta(JSON.parse(text)));
    } catch {
      setMeta(EMPTY_LIBRARY_META);
    }
    setLoaded(true);
  }, [workspace]);

  useEffect(() => {
    load();
  }, [load]);

  const persist = async (next: Reference[]) => {
    setRefs(next);
    try {
      await workspaceStore.writeText(workspace, REFERENCES_FILE, JSON.stringify(next, null, 2), true);
      await refreshWorkspaceFiles(workspace);
    } catch (err) {
      notify('error', 'Could not save reference library', String(err));
    }
  };

  const persistMeta = async (next: LibraryMeta) => {
    setMeta(next);
    try {
      await workspaceStore.writeText(workspace, LIBRARY_META_FILE, JSON.stringify(next, null, 2), true);
      await refreshWorkspaceFiles(workspace);
    } catch (err) {
      notify('error', 'Could not save library organisation', String(err));
    }
  };

  const importReferences = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const incoming = parseReferenceFile(file.name, text);
      if (!incoming.length) {
        notify('info', 'Nothing imported', 'No supported reference entries were found in that file.');
        return;
      }
      const merged = mergeRefs(refs, incoming);
      await persist(merged);
      notify('success', 'References imported', `${incoming.length} entries added from ${file.name}`);
    } catch (err) {
      notify('error', 'Import failed', String(err));
    }
  };

  const exportReferences = async (filename: string, content: string, mime: string) => {
    if (isTauri) {
      const dest = await backend.saveDialog(filename);
      if (!dest) return;
      await workspaceStore.writeText(workspace, `exports/${filename}`, content, false);
      await workspaceStore.exportFile(workspace, `exports/${filename}`, dest);
      await refreshWorkspaceFiles(workspace);
      notify('success', 'Bibliography exported', dest);
    } else {
      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.click();
      URL.revokeObjectURL(url);
      notify('success', 'Bibliography exported', filename);
    }
  };

  const copyCitation = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      notify('success', 'Citation copied', text.slice(0, 80));
    } catch {
      notify('info', 'Citation', text);
    }
  };

  const saveReference = async () => {
    if (!editing) return;
    if (!editing.title.trim()) {
      notify('error', 'Title is required', 'Add a title before saving.');
      return;
    }
    const key = (editing.key || `ref${Date.now()}`).replace(/\s+/g, '');
    const entry = { ...editing, key };
    const exists = refs.some((r) => r.key === selectedKey && !isNew);
    const next = exists ? refs.map((r) => (r.key === selectedKey ? entry : r)) : mergeRefs(refs, [entry]);
    await persist(next);
    setSelectedKey(key);
    setEditing(null);
    setIsNew(false);
    notify('success', exists ? 'Reference updated' : 'Reference added', entry.title);
  };

  const deleteReference = async () => {
    if (!selectedKey) return;
    if (!window.confirm(`Delete reference "${selectedKey}" from the library?`)) return;
    const next = refs.filter((r) => r.key !== selectedKey);
    await persist(next);
    setSelectedKey(null);
    notify('success', 'Reference deleted', selectedKey);
  };

  const filtered = useMemo(
    () => filterReferences(refs, meta, { query, tag: tagFilter, collectionId: collectionFilter || null }),
    [refs, meta, query, tagFilter, collectionFilter],
  );
  const tagOptions = useMemo(() => allTags(meta), [meta]);
  const selectedTags = selectedKey ? meta.tags[selectedKey] ?? [] : [];

  const saveCurrentSearch = async () => {
    const name = searchName.trim() || query.trim() || tagFilter || meta.collections.find((c) => c.id === collectionFilter)?.name || '';
    if (!name) {
      notify('info', 'Nothing to save', 'Type a search or choose a tag or collection first.');
      return;
    }
    await persistMeta(addSavedSearch(meta, name, { query, tag: tagFilter, collectionId: collectionFilter || null }));
    setSearchName('');
    notify('success', 'Search saved', name);
  };

  const addByIdentifier = async () => {
    const input = identifierDraft.trim();
    if (!input) return;
    setResolving(true);
    try {
      const getText = async (url: string): Promise<string> => {
        const response = await backend.httpRequest('GET', url, [{ name: 'Accept', value: '*/*' }]);
        if (response.status < 200 || response.status >= 300) {
          throw new Error(`Lookup failed with HTTP ${response.status}`);
        }
        return response.body;
      };
      const { reference, source } = await resolveIdentifier(input, getText);
      const merged = mergeRefs(refs, [reference]);
      await persist(merged);
      const saved = merged.find((item) => item.key === reference.key) ?? reference;
      setSelectedKey(saved.key);
      setIdentifierDraft('');
      notify('success', 'Reference added', `${reference.title} (${source === 'doi' ? 'Crossref' : 'arXiv'})`);
    } catch (err) {
      notify('error', 'Identifier lookup failed', String(err));
    } finally {
      setResolving(false);
    }
  };

  const applySavedSearch = (id: string) => {
    const search = meta.savedSearches.find((item) => item.id === id);
    if (!search) return;
    setQuery(search.query);
    setTagFilter(search.tag);
    setCollectionFilter(search.collectionId ?? '');
  };

  const addTag = async () => {
    if (!selectedKey) return;
    const words = tagDraft.split(',').map((item) => item.trim()).filter(Boolean);
    if (!words.length) return;
    await persistMeta(setReferenceTags(meta, selectedKey, [...selectedTags, ...words]));
    setTagDraft('');
  };

  const addCollectionDraft = async () => {
    if (!collectionDraft.trim()) return;
    const next = addCollection(meta, collectionDraft);
    await persistMeta(next);
    setCollectionDraft('');
  };

  const selected = refs.find((r) => r.key === selectedKey) || null;
  const duplicateGroups = useMemo(() => findDuplicateGroups(refs), [refs]);

  const mergeDuplicate = async (primaryKey: string, duplicateKey: string) => {
    const { refs: next, merged } = mergeDuplicateGroup(refs, primaryKey, [duplicateKey]);
    if (!merged) return;
    await persist(next);
    const tags = [...(meta.tags[primaryKey] ?? []), ...(meta.tags[duplicateKey] ?? [])];
    let nextMeta = meta;
    if (tags.length) nextMeta = setReferenceTags(nextMeta, primaryKey, tags);
    if (meta.tags[duplicateKey]) nextMeta = setReferenceTags(nextMeta, duplicateKey, []);
    nextMeta = {
      ...nextMeta,
      collections: nextMeta.collections.map((collection) =>
        collection.keys.includes(duplicateKey)
          ? {
              ...collection,
              keys: collection.keys.includes(primaryKey)
                ? collection.keys.filter((key) => key !== duplicateKey)
                : collection.keys.map((key) => (key === duplicateKey ? primaryKey : key)),
            }
          : collection,
      ),
    };
    await persistMeta(nextMeta);
    if (selectedKey === duplicateKey) setSelectedKey(primaryKey);
    notify('success', 'References merged', `${duplicateKey} → ${primaryKey}`);
  };

  const onListKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!filtered.length) return;
    const currentIndex = filtered.findIndex((ref) => ref.key === selectedKey);
    let next = currentIndex;
    if (event.key === 'ArrowDown') next = Math.min(filtered.length - 1, currentIndex + 1);
    else if (event.key === 'ArrowUp') next = Math.max(0, currentIndex <= 0 ? 0 : currentIndex - 1);
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = filtered.length - 1;
    else return;
    event.preventDefault();
    setSelectedKey(filtered[next].key);
  };

  if (!loaded) return <div className="pane-message">Opening reference library…</div>;

  return (
    <div className="references-tool">
      <div className="split-list">
        <div className="list-pane" style={{ width: listWidth }}>
          <div className="pane-toolbar">
            <div className="search-field">
              <Icon name="search" size={14} />
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search references" />
            </div>
          </div>
          <div className="pane-toolbar library-filters">
            <select
              aria-label="Filter by collection"
              value={collectionFilter}
              onChange={(event) => setCollectionFilter(event.target.value)}
            >
              <option value="">All references</option>
              {meta.collections.map((collection) => (
                <option key={collection.id} value={collection.id}>
                  {collection.name} ({collection.keys.length})
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by tag"
              value={tagFilter}
              onChange={(event) => setTagFilter(event.target.value)}
            >
              <option value="">All tags</option>
              {tagOptions.map((tag) => (
                <option key={tag} value={tag}>{tag}</option>
              ))}
            </select>
            <input
              value={searchName}
              onChange={(event) => setSearchName(event.target.value)}
              placeholder="Name this search"
              aria-label="Saved search name"
            />
            <button className="btn ghost small" onClick={() => void saveCurrentSearch()}>
              <Icon name="book" size={13} /> Save search
            </button>
          </div>
          {meta.savedSearches.length > 0 && (
            <div className="saved-searches">
              {meta.savedSearches.map((search) => (
                <span key={search.id} className="chip">
                  <button
                    className="chip-label"
                    title={`${search.query || 'all'}${search.tag ? ` · ${search.tag}` : ''}`}
                    onClick={() => applySavedSearch(search.id)}
                  >
                    {search.name}
                  </button>
                  <button
                    className="chip-remove"
                    aria-label={`Delete saved search ${search.name}`}
                    onClick={() => void persistMeta(deleteSavedSearch(meta, search.id))}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
          <div className="pane-actions">
            <button
              className="btn primary small"
              onClick={() => {
                setEditing({ ...EMPTY_REFERENCE, key: `ref${refs.length + 1}` });
                setIsNew(true);
              }}
            >
              <Icon name="plus" size={13} /> Add reference
            </button>
            <button className="btn ghost small" onClick={() => fileInputRef.current?.click()}>
              <Icon name="upload" size={13} /> Import references
            </button>
            <button className="btn ghost small" disabled={!refs.length} onClick={() => void exportReferences('references.bib', toBibtex(refs), 'text/plain')}>
              <Icon name="download" size={13} /> BibTeX
            </button>
            <button className="btn ghost small" disabled={!refs.length} onClick={() => void exportReferences('references.ris', toRis(refs), 'application/x-research-info-systems')}>
              <Icon name="download" size={13} /> RIS
            </button>
            <button className="btn ghost small" disabled={!refs.length} onClick={() => void exportReferences('references.csl.json', toCslJson(refs), 'application/json')}>
              <Icon name="download" size={13} /> CSL JSON
            </button>
            <button
              className="btn ghost small"
              disabled={!duplicateGroups.length}
              onClick={() => setShowDuplicates((value) => !value)}
            >
              Duplicates ({duplicateGroups.length})
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".bib,.bibtex,.ris,.json,.enw,.nbib,.medline,.xml,text/plain,application/xml"
              hidden
              onChange={importReferences}
            />
          </div>
          <div className="inline-form identifier-form">
            <input
              value={identifierDraft}
              onChange={(event) => setIdentifierDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  void addByIdentifier();
                }
              }}
              placeholder="Add by DOI or arXiv id"
              aria-label="DOI or arXiv identifier"
            />
            <button
              className="btn ghost small"
              disabled={!identifierDraft.trim() || resolving}
              onClick={() => void addByIdentifier()}
            >
              {resolving ? 'Looking up…' : 'Add by identifier'}
            </button>
          </div>
          {showDuplicates && duplicateGroups.length > 0 && (
            <div className="duplicate-panel">
              <div className="eyebrow">Possible duplicates</div>
              {duplicateGroups.map((group) => (
                <div key={group.id} className="duplicate-group">
                  <div className="duplicate-primary">
                    {refs.find((ref) => ref.key === group.primary)?.title || group.primary}
                    <span className="muted small-text"> · {group.primary}</span>
                  </div>
                  {group.duplicates.map((duplicate) => (
                    <div key={duplicate.key} className="duplicate-row">
                      <span>
                        {refs.find((ref) => ref.key === duplicate.key)?.title || duplicate.key}
                        <span className="muted small-text">
                          {' '}· {duplicate.key} · {duplicate.reason === 'doi' ? 'same DOI' : `${Math.round(duplicate.similarity * 100)}% title`}
                        </span>
                      </span>
                      <button
                        className="btn ghost small"
                        onClick={() => void mergeDuplicate(group.primary, duplicate.key)}
                      >
                        Merge into {group.primary}
                      </button>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
          <div
            className="list-scroll"
            role="listbox"
            aria-label="References"
            tabIndex={0}
            onKeyDown={onListKeyDown}
          >
            {filtered.length === 0 && (
              <div className="list-empty">
                {refs.length === 0 ? 'No references yet. Import a .bib file or add a reference.' : 'No references match this search.'}
              </div>
            )}
            {filtered.map((ref) => (
              <button
                key={ref.key}
                className={`list-item ${selectedKey === ref.key ? 'active' : ''}`}
                role="option"
                aria-selected={selectedKey === ref.key}
                onClick={() => setSelectedKey(ref.key)}
              >
                <span className="list-item-title">{ref.title || 'Untitled reference'}</span>
                <span className="list-item-meta">
                  {ref.authors.split(' and ')[0] || 'Unknown author'}
                  {ref.year ? ` · ${ref.year}` : ''} · {ref.type}
                  {(meta.tags[ref.key] ?? []).length > 0 ? ` · ${(meta.tags[ref.key] ?? []).join(', ')}` : ''}
                </span>
              </button>
            ))}
          </div>
          <div className="list-foot">{refs.length} references · saved in {REFERENCES_FILE}</div>
        </div>

        <PaneResizer
          label="Resize reference list"
          value={listWidth}
          min={240}
          max={620}
          onChange={setListWidth}
          onReset={resetListWidth}
        />

        <div className="detail-pane">
          {editing ? (
            <div className="ref-form">
              <div className="pane-heading">
                <h3>{isNew ? 'Add reference' : 'Edit reference'}</h3>
                <div className="toolbar-group">
                  <button className="btn ghost small" onClick={() => { setEditing(null); setIsNew(false); }}>
                    Cancel
                  </button>
                  <button className="btn primary small" onClick={saveReference}>
                    Save reference
                  </button>
                </div>
              </div>
              <div className="form-grid">
                {([
                  ['key', 'Citation key'],
                  ['type', 'Type (article, book, inproceedings…)'],
                  ['title', 'Title'],
                  ['authors', 'Authors (separate with "and")'],
                  ['year', 'Year'],
                  ['journal', 'Journal, book or publisher'],
                  ['volume', 'Volume'],
                  ['pages', 'Pages'],
                  ['doi', 'DOI'],
                  ['url', 'URL'],
                ] as [keyof Reference, string][]).map(([field, label]) => (
                  <label key={field} className={field === 'title' || field === 'authors' ? 'span-2' : ''}>
                    <span>{label}</span>
                    <input
                      value={editing[field]}
                      onChange={(event) => setEditing({ ...editing, [field]: event.target.value })}
                    />
                  </label>
                ))}
                <label className="span-2">
                  <span>Abstract</span>
                  <textarea
                    rows={4}
                    value={editing.abstract}
                    onChange={(event) => setEditing({ ...editing, abstract: event.target.value })}
                  />
                </label>
              </div>
            </div>
          ) : selected ? (
            <div className="ref-detail">
              <div className="pane-heading">
                <div>
                  <div className="eyebrow">{selected.type} · {selected.key}</div>
                  <h2 className="serif">{selected.title || 'Untitled reference'}</h2>
                  <p className="muted">{selected.authors || 'Unknown authors'}{selected.year ? ` · ${selected.year}` : ''}</p>
                </div>
                <div className="toolbar-group">
                  <button
                    className="btn ghost small"
                    onClick={() => {
                      setEditing({ ...selected });
                      setIsNew(false);
                    }}
                  >
                    <Icon name="edit" size={13} /> Edit
                  </button>
                  <button className="btn ghost small danger" onClick={deleteReference}>
                    <Icon name="trash" size={13} /> Delete
                  </button>
                </div>
              </div>
              <div className="library-org">
                <div className="eyebrow">Tags</div>
                <div className="chip-row">
                  {selectedTags.length === 0 && <span className="muted small-text">No tags yet.</span>}
                  {selectedTags.map((tag) => (
                    <span key={tag} className="chip">
                      <span className="chip-label">{tag}</span>
                      <button
                        className="chip-remove"
                        aria-label={`Remove tag ${tag}`}
                        onClick={() => void persistMeta(setReferenceTags(meta, selected.key, selectedTags.filter((item) => item !== tag)))}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
                <div className="inline-form">
                  <input
                    value={tagDraft}
                    onChange={(event) => setTagDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        void addTag();
                      }
                    }}
                    placeholder="Add tags, comma separated"
                    aria-label="Add tags"
                  />
                  <button className="btn ghost small" disabled={!tagDraft.trim()} onClick={() => void addTag()}>
                    Add tag
                  </button>
                </div>
                <div className="eyebrow">Collections</div>
                <div className="chip-row">
                  {meta.collections.length === 0 && <span className="muted small-text">No collections yet.</span>}
                  {meta.collections.map((collection) => {
                    const included = collection.keys.includes(selected.key);
                    return (
                      <button
                        key={collection.id}
                        className={`chip ${included ? 'active' : ''}`}
                        aria-pressed={included}
                        onClick={() => void persistMeta(toggleCollectionReference(meta, collection.id, selected.key))}
                      >
                        {included ? '✓ ' : '+ '}{collection.name}
                      </button>
                    );
                  })}
                </div>
                <div className="inline-form">
                  <input
                    value={collectionDraft}
                    onChange={(event) => setCollectionDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        void addCollectionDraft();
                      }
                    }}
                    placeholder="New collection"
                    aria-label="New collection name"
                  />
                  <button className="btn ghost small" disabled={!collectionDraft.trim()} onClick={() => void addCollectionDraft()}>
                    Create collection
                  </button>
                </div>
              </div>
              <dl className="meta-list">
                {selected.journal && (<><dt>Published in</dt><dd>{selected.journal}</dd></>)}
                {selected.volume && (<><dt>Volume</dt><dd>{selected.volume}</dd></>)}
                {selected.pages && (<><dt>Pages</dt><dd>{selected.pages}</dd></>)}
                {selected.doi && (<><dt>DOI</dt><dd>{selected.doi}</dd></>)}
                {selected.url && (<><dt>URL</dt><dd>{selected.url}</dd></>)}
              </dl>
              {selected.abstract && (
                <div className="abstract-box">
                  <div className="eyebrow">Abstract</div>
                  <p>{selected.abstract}</p>
                </div>
              )}
              <div className="citation-panel">
                <div className="pane-heading compact">
                  <h3>Citation</h3>
                  <div className="segmented">
                    {(['apa', 'vancouver', 'author-year'] as const).map((item) => (
                      <button key={item} className={style === item ? 'active' : ''} onClick={() => setStyle(item)}>
                        {item === 'apa' ? 'APA' : item === 'vancouver' ? 'Vancouver' : 'In text'}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="citation-text">{formatCitation(selected, style)}</div>
                <button className="btn small" onClick={() => copyCitation(formatCitation(selected, style))}>
                  Copy citation
                </button>
              </div>
            </div>
          ) : (
            <EmptyState
              icon="book"
              title="Your reference library"
              text="Select a reference to see its citation formats, or import BibTeX, RIS or CSL JSON with the Import button. BibTeX and RIS files already in this workspace are read automatically."
            />
          )}
        </div>
      </div>
    </div>
  );
}

/* --------------------------- PDF & annotations ------------------------ */

function PdfLibraryTool({
  workspace,
  pdfs,
  path,
  onPick,
}: {
  workspace: string;
  pdfs: FileEntry[];
  path: string | null;
  onPick: (path: string | null) => void;
}) {
  const { notify, refreshWorkspaceFiles } = useApp();
  const [base64, setBase64] = useState('');
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [gotoPage, setGotoPage] = useState<number | undefined>(undefined);
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(false);
  const [anchor, setAnchor] = useState<AnnotationAnchor | null>(null);
  const [pageTexts, setPageTexts] = useState<string[]>([]);
  const xfdfInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!path && pdfs.length) onPick(pdfs[0].path);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdfs, path]);

  useEffect(() => {
    (async () => {
      try {
        const text = await workspaceStore.readText(workspace, ANNOTATIONS_FILE);
        const parsed = JSON.parse(text);
        if (Array.isArray(parsed)) setAnnotations(parsed);
      } catch {
        setAnnotations([]);
      }
    })();
  }, [workspace]);

  useEffect(() => {
    if (!path) {
      setBase64('');
      return;
    }
    let cancelled = false;
    setLoading(true);
    setGotoPage(undefined);
    setAnchor(null);
    setPageTexts([]);
    backend
      .readWorkspaceBinary(workspace, path)
      .then((data) => !cancelled && setBase64(data))
      .catch((err) => !cancelled && notify('error', 'Could not open PDF', String(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [workspace, path, notify]);

  useEffect(() => {
    if (!base64) return;
    let cancelled = false;
    readPdfDocument(base64)
      .then((model) => !cancelled && setPageTexts(model.pages.map((page) => page.text)))
      .catch(() => !cancelled && setPageTexts([]));
    return () => {
      cancelled = true;
    };
  }, [base64]);

  const resolutions = useMemo(() => new Map(
    annotations
      .filter((item) => item.anchor && item.file === path)
      .map((item) => [item.id, reanchor(item.anchor as AnnotationAnchor, pageTexts)]),
  ), [annotations, pageTexts, path]);

  const persistAnnotations = async (next: Annotation[]) => {
    setAnnotations(next);
    try {
      await workspaceStore.writeText(workspace, ANNOTATIONS_FILE, JSON.stringify(next, null, 2), true);
      await refreshWorkspaceFiles(workspace);
    } catch (err) {
      notify('error', 'Could not save annotations', String(err));
    }
  };

  const addAnnotation = async () => {
    if (!path || !note.trim()) return;
    const entry: Annotation = {
      id: `a${Date.now()}`,
      file: path,
      page: currentPage,
      note: note.trim(),
      created: Date.now(),
      ...(anchor ? { anchor } : {}),
    };
    await persistAnnotations([entry, ...annotations]);
    setNote('');
    setAnchor(null);
    window.getSelection()?.removeAllRanges();
    notify('success', 'Page note saved', `${path} · page ${currentPage}`);
  };

  const removeAnnotation = async (id: string) => {
    await persistAnnotations(annotations.filter((item) => item.id !== id));
  };

  const importXfdf = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target.files?.[0];
    event.target.value = '';
    if (!input || !path) return;
    try {
      const incoming = parseXfdf(await input.text(), path);
      if (!incoming.length) {
        notify('info', 'Nothing imported', 'No XFDF notes were found in that file.');
        return;
      }
      const ids = new Set(annotations.map((item) => item.id));
      const merged = [...incoming.map((item) => {
        if (!ids.has(item.id)) return item;
        let id = `${item.id}-${Date.now()}`;
        while (ids.has(id)) id = `${id}-1`;
        return { ...item, id };
      }), ...annotations];
      await persistAnnotations(merged);
      notify('success', 'XFDF notes imported', `${incoming.length} notes added to ${path}`);
    } catch (err) {
      notify('error', 'XFDF import failed', String(err));
    }
  };

  const exportXfdf = async () => {
    const content = toXfdf(annotations);
    if (isTauri) {
      const dest = await backend.saveDialog('annotations.xfdf');
      if (!dest) return;
      await workspaceStore.writeText(workspace, 'exports/annotations.xfdf', content, false);
      await workspaceStore.exportFile(workspace, 'exports/annotations.xfdf', dest);
      await refreshWorkspaceFiles(workspace);
      notify('success', 'Annotations exported', dest);
    } else {
      const blob = new Blob([content], { type: 'application/vnd.adobe.xfdf' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'annotations.xfdf';
      link.click();
      URL.revokeObjectURL(url);
      notify('success', 'Annotations exported', 'annotations.xfdf');
    }
  };

  const openAnnotation = (item: Annotation) => {
    if (item.file !== path) onPick(item.file);
    setGotoPage(resolutions.get(item.id)?.page ?? item.page);
  };

  return (
    <div className="pdf-library">
      <div className="pdf-reader-pane">
        {!path && (
          <div className="start-surface">
            <header className="start-head">
              <div>
                <div className="eyebrow">Research · PDF reader</div>
                <h2>{pdfs.length === 0 ? 'No PDFs in this workspace' : 'Select a PDF'}</h2>
                <p className="muted small-text">
                  {pdfs.length === 0
                    ? 'Import a PDF with the upload button in the library list. Annotations stay in this workspace.'
                    : 'Pick a PDF from the library to read it, highlight passages and keep annotations in this workspace.'}
                </p>
              </div>
            </header>
            {pdfs.length > 0 && (
              <div className="start-grid">
                <section className="start-card">
                  <div className="eyebrow">Open from this workspace</div>
                  <div className="start-list">
                    {pdfs.slice(0, 12).map((file) => (
                      <button key={file.path} className="start-row" onClick={() => onPick(file.path)}>
                        <Icon name="pdf" size={14} />
                        <span className="start-row-name">{file.name}</span>
                      </button>
                    ))}
                  </div>
                </section>
              </div>
            )}
          </div>
        )}
        {path && (
          <>
            <div className="doc-title pdf-title">
              <Icon name="pdf" size={15} />
              <strong>{path}</strong>
              {pdfs.length > 1 && (
                <select className="select small" value={path} onChange={(event) => onPick(event.target.value)}>
                  {pdfs.map((file) => (
                    <option key={file.path} value={file.path}>
                      {file.name}
                    </option>
                  ))}
                </select>
              )}
              <span className="muted small-text">Page {currentPage}</span>
            </div>
            {loading && <div className="pane-message">Loading PDF…</div>}
            {!loading && base64 && (
              <PdfViewer
                base64={base64}
                fileKey={path}
                gotoPage={gotoPage}
                onPageChange={(page) => setCurrentPage(page)}
                onTextSelect={(page, start, end, quote) => {
                  const source = pageTexts[page - 1] ?? quote;
                  const next = anchorFromText(source, page, start, end);
                  if (next) setAnchor(next);
                }}
              />
            )}
          </>
        )}
      </div>
      <div className="annotation-pane">
        <div className="pane-heading compact">
          <h3>Annotations</h3>
          <span className="muted small-text">{annotations.length}</span>
          <button className="btn ghost small" disabled={!path} onClick={() => xfdfInputRef.current?.click()}>
            Import XFDF
          </button>
          <button className="btn ghost small" disabled={!annotations.length} onClick={() => void exportXfdf()}>
            Export XFDF
          </button>
          <input ref={xfdfInputRef} type="file" accept=".xfdf,application/xml,text/xml" hidden onChange={importXfdf} />
        </div>
        {path && (
          <div className="annotation-form">
            <div className="annotation-target">Page {currentPage} · {path.split('/').pop()}</div>
            <div className="annotation-target">
              {anchor
                ? `Quote on page ${anchor.page}: “${anchor.quote.slice(0, 120)}${anchor.quote.length > 120 ? '…' : ''}”`
                : 'Select text in Text view to anchor this note to a quotation.'}
            </div>
            <textarea
              rows={3}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Write a note about this page…"
            />
            <button className="btn primary small" onClick={addAnnotation} disabled={!note.trim()}>
              Pin note to page {currentPage}
            </button>
          </div>
        )}
        <div className="annotation-list">
          {annotations.length === 0 && <div className="list-empty">No annotations yet. Notes are pinned to the page you are viewing.</div>}
          {annotations.map((item) => (
            <div key={item.id} className={`annotation-card ${item.file === path ? '' : 'other-file'}`}>
              <button className="annotation-body" onClick={() => openAnnotation(item)} title="Go to this page">
                <span className="annotation-meta">
                  {item.file.split('/').pop()} · page {item.page}
                </span>
                <span className="annotation-note">{item.note}</span>
                {item.anchor && item.file === path && (
                  <span className="annotation-meta">
                    “{item.anchor.quote.slice(0, 80)}{item.anchor.quote.length > 80 ? '…' : ''}”
                    {resolutions.get(item.id)?.status === 'orphan'
                      ? ' · quote no longer found'
                      : resolutions.get(item.id) && resolutions.get(item.id)?.page !== item.page
                        ? ` · moved to page ${resolutions.get(item.id)?.page}`
                        : ''}
                  </span>
                )}
              </button>
              <button className="icon-btn tiny" onClick={() => removeAnnotation(item.id)} title="Delete annotation">
                <Icon name="trash" size={12} />
              </button>
            </div>
          ))}
        </div>
        <div className="list-foot">Saved in {ANNOTATIONS_FILE}</div>
      </div>
    </div>
  );
}

/* ------------------------------- Writing ------------------------------ */

function escapeHtmlText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function WritingTool({
  workspace,
  files,
  writables,
  path,
  onPick,
}: {
  workspace: string;
  files: FileEntry[];
  writables: FileEntry[];
  path: string | null;
  onPick: (path: string | null) => void;
}) {
  const { notify, refreshWorkspaceFiles, addRecent } = useApp();
  const [content, setContent] = useState('');
  const [saved, setSaved] = useState('');
  const [refs, setRefs] = useState<Reference[]>([]);
  const [citeKey, setCiteKey] = useState('');
  const [cslStyleId, setCslStyleId] = useState('hi-apa-7');
  const [cslStyles, setCslStyles] = useState(listCslStyles());
  const cslInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const dirty = content !== saved;
  const cslStyle: CslStyle = getCslStyle(cslStyleId) ?? getCslStyle('hi-apa-7')!;
  const cslItems = useMemo(() => refs.map(referenceToCslItem), [refs]);
  const cited = useMemo(() => applyCitations(cslStyle, cslItems, content), [cslStyle, cslItems, content]);
  const bibliography = useMemo(
    () =>
      cited.cited.length
        ? renderBibliography(
            cslStyle,
            cslItems.filter((item) => cited.cited.includes(item.id)),
          )
        : [],
    [cslStyle, cslItems, cited],
  );
  const previewHtml = useMemo(() => {
    const bibHtml = bibliography.length
      ? `<h3>References</h3><ol class="csl-bibliography">${bibliography
          .map((entry) => `<li>${escapeHtmlText(entry.text)}</li>`)
          .join('')}</ol>`
      : '';
    return `${renderMarkdown(cited.text)}${bibHtml}`;
  }, [cited.text, bibliography]);

  const load = useCallback(async () => {
    if (!path) return;
    try {
      const text = await workspaceStore.readText(workspace, path);
      setContent(text);
      setSaved(text);
    } catch (err) {
      notify('error', 'Could not open note', String(err));
    }
  }, [workspace, path, notify]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    (async () => {
      try {
        const parsed = JSON.parse(await workspaceStore.readText(workspace, REFERENCES_FILE));
        if (Array.isArray(parsed)) setRefs(parsed);
      } catch {
        const found = writables.length >= 0 ? (await workspaceStore.list(workspace)).filter((f) => !f.isDir && fileExt(f.path) === 'bib') : [];
        let merged: Reference[] = [];
        for (const bib of found) {
          try {
            merged = mergeRefs(merged, parseBibtex(await workspaceStore.readText(workspace, bib.path)));
          } catch {
            /* ignore */
          }
        }
        setRefs(merged);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspace]);

  const save = async () => {
    if (!path || !dirty) return;
    try {
      await workspaceStore.writeText(workspace, path, content, true);
      setSaved(content);
      addRecent(workspace as never, path);
      notify('success', 'Draft saved', path);
    } catch (err) {
      notify('error', 'Save failed', String(err));
    }
  };

  const create = async () => {
    const name = uniqueName(files, 'note', 'md');
    try {
      await workspaceStore.writeText(workspace, name, '# New research note\n\n', false);
      await refreshWorkspaceFiles(workspace);
      onPick(name);
    } catch (err) {
      notify('error', 'Could not create note', String(err));
    }
  };

  const insertCitation = () => {
    const ref = refs.find((item) => item.key === citeKey);
    if (!ref) return;
    const marker = `[@${ref.key}]`;
    const el = textareaRef.current;
    if (!el) {
      setContent((current) => `${current}${marker}`);
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const next = `${content.slice(0, start)}${marker}${content.slice(end)}`;
    setContent(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + marker.length, start + marker.length);
    });
  };

  const importCslFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const style = importCslStyle(await file.text(), file.name.replace(/\.csl$/i, ''));
      setCslStyles(listCslStyles());
      setCslStyleId(style.id);
      notify('success', 'CSL style added', style.title);
    } catch (err) {
      notify('error', 'Could not read CSL style', String(err));
    }
  };

  const insertBibliography = () => {
    if (!bibliography.length) return;
    const text = bibliography.map((entry, index) => `${index + 1}. ${entry.text}`).join('\n');
    const next = `${content.replace(/\s*$/, '')}\n\n## References\n\n${text}\n`;
    setContent(next);
  };

  const exportHtml = async () => {
    if (!path) return;
    const title = (path.split('/').pop() || 'document').replace(/\.[^.]+$/, '');
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><style>body{font-family:Georgia,serif;max-width:760px;margin:48px auto;line-height:1.6;color:#24211c;padding:0 20px}code{background:#f4efe4;padding:2px 5px;border-radius:4px}blockquote{border-left:3px solid #c9b48e;margin-left:0;padding-left:16px;color:#6b6355}</style></head><body>${previewHtml}</body></html>`;
    try {
      if (isTauri) {
        const rel = `exports/${title}.html`;
        await workspaceStore.writeText(workspace, rel, html, false);
        const dest = await backend.saveDialog(`${title}.html`);
        if (dest) {
          await workspaceStore.exportFile(workspace, rel, dest);
          await refreshWorkspaceFiles(workspace);
          notify('success', 'HTML exported', dest);
        }
      } else {
        const blob = new Blob([html], { type: 'text/html' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `${title}.html`;
        link.click();
        URL.revokeObjectURL(url);
        notify('success', 'HTML exported', `${title}.html`);
      }
    } catch (err) {
      notify('error', 'Export failed', String(err));
    }
  };

  if (!path) {
    return (
      <div className="start-surface">
        <header className="start-head">
          <div>
            <div className="eyebrow">Research · Writing</div>
            <h2>Start writing</h2>
            <p className="muted small-text">Create a Markdown note or reopen one from this workspace.</p>
          </div>
        </header>
        <div className="start-grid">
          <section className="start-card">
            <div className="eyebrow">New note</div>
            <p className="muted small-text">Write in Markdown, cite from your library and export to HTML.</p>
            <div className="document-create-actions">
              <button className="btn primary" onClick={create}>
                <Icon name="plus" size={14} /> New note
              </button>
            </div>
          </section>
          <section className="start-card">
            <div className="eyebrow">Notes in this workspace</div>
            {writables.length === 0 ? (
              <p className="muted small-text">No notes yet — create one.</p>
            ) : (
              <div className="start-list">
                {writables.map((file) => (
                  <button key={file.path} className="start-row" onClick={() => onPick(file.path)}>
                    <Icon name="file" size={14} />
                    <span className="start-row-name">{file.name}</span>
                    <span className="start-row-meta">{fileExt(file.path).toUpperCase()}</span>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    );
  }

  return (
    <div className="writing-tool">
      <div className="editor-toolbar">
        <div className="doc-title">
          <Icon name="edit" size={15} />
          <strong>{path}</strong>
          {dirty && <span className="dirty-dot" title="Unsaved changes" />}
        </div>
        <div className="toolbar-group">
          <select className="select small" value={citeKey} onChange={(event) => setCiteKey(event.target.value)} title="Choose a reference to cite">
            <option value="">Cite reference…</option>
            {refs.map((ref) => (
              <option key={ref.key} value={ref.key}>
                {ref.key} — {ref.title.slice(0, 40)}
              </option>
            ))}
          </select>
          <button className="btn ghost small" onClick={insertCitation} disabled={!citeKey}>
            Insert citation
          </button>
          <select
            className="select small"
            value={cslStyleId}
            onChange={(event) => setCslStyleId(event.target.value)}
            title="Citation style (CSL)"
          >
            {cslStyles.map((style) => (
              <option key={style.id} value={style.id}>
                {style.title}
              </option>
            ))}
          </select>
          <button className="btn ghost small" onClick={() => cslInputRef.current?.click()}>
            Import CSL
          </button>
          <input ref={cslInputRef} type="file" accept=".csl,application/xml,text/xml" hidden onChange={importCslFile} />
          <button className="btn ghost small" onClick={insertBibliography} disabled={!bibliography.length}>
            Insert bibliography
          </button>
          <HistoryMenu workspace={workspace} path={path} onRestored={load} />
          <button className="btn ghost small" onClick={exportHtml}>
            <Icon name="download" size={13} /> Export HTML
          </button>
          <button className="btn primary small" onClick={save} disabled={!dirty}>
            <Icon name="save" size={14} /> Save
          </button>
        </div>
      </div>
      <div className="writing-body">
        <textarea
          ref={textareaRef}
          className="doc-textarea"
          spellCheck={false}
          value={content}
          onChange={(event) => setContent(event.target.value)}
          onKeyDown={(event) => {
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
              event.preventDefault();
              save();
            }
          }}
          placeholder="Write your paper or note in Markdown…"
        />
        <article className="doc-preview markdown-body" dangerouslySetInnerHTML={{ __html: previewHtml }} />
      </div>
      <div className="editor-status">
        <span>{content.trim() ? content.trim().split(/\s+/).length : 0} words</span>
        <span>{refs.length} references available for citation</span>
        <span>CSL 1.0.2 · {cslStyle.title}</span>
      </div>
      <div className="engine-unavailable compact">
        <strong>Document renderer — not yet available</strong>
        <p>The HI-owned renderer (RS-8) is planned for Sprint S15. The Quarto CLI render integration was a prohibited reference-project dependency and has been removed in Sprint S0.</p>
      </div>
    </div>
  );
}

/* --------------------------- Literature review ------------------------ */

const REVIEW_FILE = 'review.json';

function ReviewTool({ workspace }: { workspace: string }) {
  const { notify, refreshWorkspaceFiles } = useApp();
  const [state, setState] = useState<ReviewState>(EMPTY_REVIEW_STATE);
  const [refs, setRefs] = useState<Reference[]>([]);
  const [meta, setMeta] = useState<LibraryMeta>(EMPTY_LIBRARY_META);
  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState<'queue' | 'evidence' | 'graph'>('queue');
  const [newColumn, setNewColumn] = useState('');
  const [newColumnType, setNewColumnType] = useState<EvidenceColumnType>('text');
  const [queuePick, setQueuePick] = useState('');
  const [queuePriority, setQueuePriority] = useState<ReadingPriority>('medium');
  const [statusFilter, setStatusFilter] = useState<ReadingStatus | 'all'>('all');
  const [sortBy, setSortBy] = useState<'priority' | 'added'>('priority');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const text = await workspaceStore.readText(workspace, REVIEW_FILE);
        if (!cancelled) setState(normaliseReviewState(JSON.parse(text)));
      } catch {
        if (!cancelled) setState(EMPTY_REVIEW_STATE);
      }
      try {
        const text = await workspaceStore.readText(workspace, REFERENCES_FILE);
        const parsed = JSON.parse(text);
        if (!cancelled) setRefs(Array.isArray(parsed) ? parsed : []);
      } catch {
        if (!cancelled) setRefs([]);
      }
      try {
        const text = await workspaceStore.readText(workspace, LIBRARY_META_FILE);
        if (!cancelled) setMeta(normaliseLibraryMeta(JSON.parse(text)));
      } catch {
        if (!cancelled) setMeta(EMPTY_LIBRARY_META);
      }
      if (!cancelled) setLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [workspace]);

  const persist = async (next: ReviewState) => {
    setState(next);
    try {
      await workspaceStore.writeText(workspace, REVIEW_FILE, JSON.stringify(next, null, 2), true);
      await refreshWorkspaceFiles(workspace);
    } catch (err) {
      notify('error', 'Could not save review state', String(err));
    }
  };
  const update = (next: ReviewState) => void persist(next);

  const refTitle = (key: string) => refs.find((ref) => ref.key === key)?.title || key;
  const visibleQueue = filterQueue(state.queue, { status: statusFilter, sort: sortBy });
  const counts = queueCounts(state.queue);

  const exportEvidenceCsv = async () => {
    const content = evidenceCsv(state.evidence);
    if (isTauri) {
      const dest = await backend.saveDialog('evidence.csv');
      if (!dest) return;
      await workspaceStore.writeText(workspace, 'exports/evidence.csv', content, false);
      await workspaceStore.exportFile(workspace, 'exports/evidence.csv', dest);
      await refreshWorkspaceFiles(workspace);
      notify('success', 'Evidence table exported', dest);
    } else {
      const blob = new Blob([content], { type: 'text/csv' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'evidence.csv';
      link.click();
      URL.revokeObjectURL(url);
      notify('success', 'Evidence table exported', 'evidence.csv');
    }
  };

  if (!loaded) return <div className="pane-message">Opening literature review…</div>;

  return (
    <div className="review-tool">
      <div className="pane-heading">
        <div>
          <div className="eyebrow">Literature review</div>
          <h2 className="serif">Evidence and reading queue</h2>
        </div>
        <div className="segmented">
          <button className={tab === 'queue' ? 'active' : ''} onClick={() => setTab('queue')}>
            Reading queue ({state.queue.length})
          </button>
          <button className={tab === 'evidence' ? 'active' : ''} onClick={() => setTab('evidence')}>
            Evidence table ({state.evidence.rows.length})
          </button>
          <button className={tab === 'graph' ? 'active' : ''} onClick={() => setTab('graph')}>
            Citation graph
          </button>
        </div>
      </div>

      {tab === 'graph' && (
        <CitationGraphView
          refs={refs}
          meta={meta}
          onAddToQueue={(key) => update(addReadingQueueItem(state, key, 'medium'))}
        />
      )}

      {tab === 'queue' && (
        <div className="review-queue">
          <div className="inline-form">
            <select
              aria-label="Reference to queue"
              value={queuePick}
              onChange={(event) => setQueuePick(event.target.value)}
            >
              <option value="">Choose a reference…</option>
              {refs
                .filter((ref) => !state.queue.some((item) => item.key === ref.key))
                .map((ref) => (
                  <option key={ref.key} value={ref.key}>
                    {ref.key} — {ref.title.slice(0, 50)}
                  </option>
                ))}
            </select>
            <select
              aria-label="Priority"
              value={queuePriority}
              onChange={(event) => setQueuePriority(event.target.value as ReadingPriority)}
            >
              <option value="high">High priority</option>
              <option value="medium">Medium priority</option>
              <option value="low">Low priority</option>
            </select>
            <button
              className="btn primary small"
              disabled={!queuePick}
              onClick={() => {
                update(addReadingQueueItem(state, queuePick, queuePriority));
                setQueuePick('');
              }}
            >
              Add to queue
            </button>
          </div>
          <div className="inline-form review-filters">
            <select
              aria-label="Status filter"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as ReadingStatus | 'all')}
            >
              <option value="all">All statuses</option>
              <option value="unread">Unread ({counts.unread})</option>
              <option value="reading">Reading ({counts.reading})</option>
              <option value="read">Read ({counts.read})</option>
              <option value="skipped">Skipped ({counts.skipped})</option>
            </select>
            <select
              aria-label="Sort order"
              value={sortBy}
              onChange={(event) => setSortBy(event.target.value as 'priority' | 'added')}
            >
              <option value="priority">Sort by priority</option>
              <option value="added">Sort by date added</option>
            </select>
            <button
              className="btn ghost small"
              disabled={!visibleQueue.length}
              onClick={() => update(bulkMarkRead(state, visibleQueue.map((item) => item.key)))}
            >
              Mark visible as read
            </button>
          </div>
          {visibleQueue.length === 0 && (
            <div className="list-empty">
              {state.queue.length === 0
                ? 'No references queued. Pick a reference from your library to start reading.'
                : 'No queue items match this filter.'}
            </div>
          )}
          <div className="queue-list">
            {visibleQueue.map((item) => (
              <div key={item.key} className="queue-item">
                <div className="queue-title">
                  <span className="queue-key">{item.key}</span>
                  <span>{refTitle(item.key)}</span>
                </div>
                <div className="queue-controls">
                  <select
                    aria-label={`Priority for ${item.key}`}
                    value={item.priority}
                    onChange={(event) => update(setReadingPriority(state, item.key, event.target.value as ReadingPriority))}
                  >
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                  <select
                    aria-label={`Status for ${item.key}`}
                    value={item.status}
                    onChange={(event) => update(setReadingStatus(state, item.key, event.target.value as ReadingStatus))}
                  >
                    <option value="unread">Unread</option>
                    <option value="reading">Reading</option>
                    <option value="read">Read</option>
                    <option value="skipped">Skipped</option>
                  </select>
                  <input
                    aria-label={`Note for ${item.key}`}
                    value={item.note}
                    placeholder="Reading note"
                    onChange={(event) => update(setReadingNote(state, item.key, event.target.value))}
                  />
                  <button
                    className="icon-btn tiny"
                    onClick={() => update(removeReadingQueueItem(state, item.key))}
                    title="Remove from queue"
                  >
                    <Icon name="trash" size={12} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'evidence' && (
        <div className="review-evidence">
          <div className="inline-form">
            <input
              value={newColumn}
              onChange={(event) => setNewColumn(event.target.value)}
              placeholder="New column name"
              aria-label="New evidence column name"
            />
            <select
              aria-label="Column type"
              value={newColumnType}
              onChange={(event) => setNewColumnType(event.target.value as EvidenceColumnType)}
            >
              <option value="text">Text</option>
              <option value="yesno">Yes / no</option>
              <option value="rating">Rating</option>
              <option value="notes">Notes</option>
              <option value="reference">Reference link</option>
            </select>
            <button
              className="btn ghost small"
              disabled={!newColumn.trim()}
              onClick={() => {
                update(addEvidenceColumn(state, newColumn, newColumnType));
                setNewColumn('');
              }}
            >
              Add column
            </button>
            <button
              className="btn ghost small"
              disabled={!state.evidence.columns.length}
              onClick={() => update(addEvidenceRow(state))}
            >
              Add row
            </button>
            <button
              className="btn ghost small"
              disabled={!state.evidence.rows.length}
              onClick={() => void exportEvidenceCsv()}
            >
              Export CSV
            </button>
          </div>
          {state.evidence.columns.length === 0 ? (
            <div className="list-empty">Add a column to start an evidence table (for example Study, Sample size, Effect, Quality).</div>
          ) : (
            <div className="evidence-grid" style={{ gridTemplateColumns: `repeat(${state.evidence.columns.length}, minmax(120px, 1fr)) auto` }}>
              {state.evidence.columns.map((column) => (
                <div key={`head-${column.id}`} className="evidence-head">
                  <span>{column.name}</span>
                  <span className="muted small-text">{column.type}</span>
                  <button
                    className="icon-btn tiny"
                    title={`Delete column ${column.name}`}
                    onClick={() => update(deleteEvidenceColumn(state, column.id))}
                  >
                    <Icon name="close" size={11} />
                  </button>
                </div>
              ))}
              <div className="evidence-head" />
              {state.evidence.rows.map((row) => (
                <ReviewRow key={row.id} state={state} rowId={row.id} onChange={update} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function CitationGraphView({
  refs,
  meta,
  onAddToQueue,
}: {
  refs: Reference[];
  meta: LibraryMeta;
  onAddToQueue: (key: string) => void;
}) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [selected, setSelected] = useState<string | null>(null);
  const drag = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const graph = useMemo(() => buildCitationGraph(refs, meta), [refs, meta]);
  const nodes = useMemo(() => layoutCitationGraph(graph, 640, 380), [graph]);
  const byKey = useMemo(() => new Map(nodes.map((node) => [node.key, node])), [nodes]);
  const selectedNode = selected ? byKey.get(selected) : undefined;

  if (!refs.length) {
    return (
      <div className="pane-message">
        The citation graph needs references. Import or add references in the Library first.
      </div>
    );
  }

  return (
    <div className="citation-graph">
      <div className="inline-form">
        <button className="btn ghost small" onClick={() => setZoom((value) => Math.min(3, value * 1.2))}>
          Zoom in
        </button>
        <button className="btn ghost small" onClick={() => setZoom((value) => Math.max(0.4, value / 1.2))}>
          Zoom out
        </button>
        <button
          className="btn ghost small"
          onClick={() => {
            setZoom(1);
            setPan({ x: 0, y: 0 });
          }}
        >
          Reset view
        </button>
        <span className="muted small-text">
          {graph.nodes.length} references · {graph.edges.length} links (direct: {graph.edges.filter((e) => e.kind === 'cites').length},
          co-citation: {graph.edges.filter((e) => e.kind === 'co-citation').length})
        </span>
      </div>
      <div className="citation-graph-body">
        <svg
          className="citation-graph-svg"
          viewBox="0 0 640 380"
          role="img"
          aria-label="Citation graph"
          onWheel={(event) => {
            event.preventDefault();
            setZoom((value) => Math.min(3, Math.max(0.4, value * (event.deltaY < 0 ? 1.1 : 0.9))));
          }}
          onMouseDown={(event) => {
            drag.current = { x: event.clientX, y: event.clientY, panX: pan.x, panY: pan.y };
          }}
          onMouseMove={(event) => {
            if (!drag.current) return;
            setPan({
              x: drag.current.panX + (event.clientX - drag.current.x),
              y: drag.current.panY + (event.clientY - drag.current.y),
            });
          }}
          onMouseUp={() => {
            drag.current = null;
          }}
          onMouseLeave={() => {
            drag.current = null;
          }}
        >
          <g transform={`translate(${pan.x} ${pan.y}) scale(${zoom})`}>
            {graph.edges.map((edge) => {
              const source = byKey.get(edge.source);
              const target = byKey.get(edge.target);
              if (!source || !target) return null;
              return (
                <line
                  key={`${edge.kind}-${edge.source}-${edge.target}`}
                  x1={source.x}
                  y1={source.y}
                  x2={target.x}
                  y2={target.y}
                  className={edge.kind === 'cites' ? 'graph-edge direct' : 'graph-edge'}
                />
              );
            })}
            {nodes.map((node) => (
              <g key={node.key} transform={`translate(${node.x} ${node.y})`}>
                <circle
                  r={selected === node.key ? 10 : 8}
                  className={`graph-node ${selected === node.key ? 'selected' : ''}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    setSelected(node.key);
                  }}
                >
                  <title>{node.title}</title>
                </circle>
                <text x={12} y={4} className="graph-label">
                  {node.title ? node.title.slice(0, 24) : node.key}
                </text>
              </g>
            ))}
          </g>
        </svg>
        <div className="citation-graph-side">
          {selectedNode ? (
            <>
              <div className="eyebrow">{selectedNode.key}</div>
              <h3 className="serif">{selectedNode.title || 'Untitled reference'}</h3>
              <div className="muted small-text">
                {selectedNode.collections.length
                  ? `Collections: ${selectedNode.collections.join(', ')}`
                  : 'Not in a collection'}
              </div>
              <button className="btn ghost small" onClick={() => onAddToQueue(selectedNode.key)}>
                Add to reading queue
              </button>
            </>
          ) : (
            <div className="muted small-text">
              Click a node to select a reference. Drag to pan and scroll to zoom. Direct citation edges come from
              BibTeX crossrefs; dashed edges link references that share a collection.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ReviewRow({
  state,
  rowId,
  onChange,
}: {
  state: ReviewState;
  rowId: string;
  onChange: (next: ReviewState) => void;
}) {
  return (
    <>
      {state.evidence.columns.map((column) => {
        const value = state.evidence.rows.find((row) => row.id === rowId)?.values[column.id] ?? '';
        return (
          <div key={`${rowId}-${column.id}`} className="evidence-cell">
            {column.type === 'yesno' ? (
              <select
                aria-label={`${column.name} for ${rowId}`}
                value={value}
                onChange={(event) => onChange(setEvidenceCell(state, rowId, column.id, event.target.value))}
              >
                <option value=""></option>
                <option value="Yes">Yes</option>
                <option value="No">No</option>
              </select>
            ) : (
              <input
                aria-label={`${column.name} for ${rowId}`}
                value={value}
                onChange={(event) => onChange(setEvidenceCell(state, rowId, column.id, event.target.value))}
              />
            )}
          </div>
        );
      })}
      <button className="icon-btn tiny" title="Delete row" onClick={() => onChange(deleteEvidenceRow(state, rowId))}>
        <Icon name="trash" size={12} />
      </button>
    </>
  );
}
