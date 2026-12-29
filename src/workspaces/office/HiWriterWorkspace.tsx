import React, { useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  BookOpen,
  Check,
  ChevronDown,
  Clipboard,
  Columns,
  Copy,
  FileDown,
  FileText,
  Highlighter,
  IndentDecrease,
  IndentIncrease,
  Italic,
  List,
  ListOrdered,
  MessageSquare,
  MessageSquarePlus,
  Minus,
  Plus,
  Printer,
  Quote,
  Redo2,
  Scissors,
  Search,
  SeparatorHorizontal,
  Strikethrough,
  Subscript,
  Superscript,
  Table2,
  Underline,
  Undo2,
  X,
  Link2,
  CheckCheck,
  Hash,
  Sparkles,
} from 'lucide-react';
import { predictWriterContinuation } from '../../utils/dynamicSketchEngine';
import { WorkspaceGhostBanner } from '../../components/WorkspaceGhostBanner';

type RibbonTab = 'home' | 'insert' | 'layout' | 'references' | 'review' | 'view';
type StyleId = 'normal' | 'title' | 'subtitle' | 'h1' | 'h2' | 'h3' | 'quote';
type PageMargin = 'normal' | 'narrow' | 'wide';
type PaperSize = 'A4' | 'Letter';

interface DocBlock {
  id: string;
  style: StyleId;
  text: string;
  align: 'left' | 'center' | 'right' | 'justify';
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  sub?: boolean;
  sup?: boolean;
  color?: string;
  highlight?: string;
  indent?: number;
  list?: 'none' | 'bullet' | 'number';
  pageBreakBefore?: boolean;
  table?: string[][];
}

interface CommentItem {
  id: string;
  author: string;
  initials: string;
  timestamp: string;
  blockId: string;
  text: string;
  resolved: boolean;
}

const INITIAL_BLOCKS: DocBlock[] = [
  {
    id: 'b1',
    style: 'title',
    text: 'Facility Operations & Engineering Standard',
    align: 'left',
  },
  {
    id: 'b2',
    style: 'subtitle',
    text: 'Document Ref: HI-SOP-2026-014  |  Revision 4.2  |  Effective: January 2027',
    align: 'left',
  },
  {
    id: 'b3',
    style: 'h1',
    text: '1. Purpose and Operational Scope',
    align: 'left',
  },
  {
    id: 'b4',
    style: 'normal',
    text: 'This standard establishes mandatory operating tolerances, shift handover protocols, inspection cadences, and incident escalation paths across all Human Intelligence technical facilities. Compliance applies to structural engineering teams, architectural BIM leads, clinical IT coordinators, and software platform engineers.',
    align: 'justify',
  },
  {
    id: 'b5',
    style: 'h2',
    text: '1.1 Safety and Service Availability Thresholds',
    align: 'left',
  },
  {
    id: 'b6',
    style: 'normal',
    text: 'Continuous monitoring stations must maintain a minimum 99.95% telemetry availability across redundant fiber loops and uninterruptible power distribution units. Planned maintenance windows require formal sign-off at least 72 hours prior to execution.',
    align: 'left',
  },
  {
    id: 'b7',
    style: 'quote',
    text: 'All critical facility valves, breaker switchgear, and structural monitoring nodes shall retain immutable calibration records for a minimum retention window of seven (7) calendar years.',
    align: 'left',
  },
  {
    id: 'b8',
    style: 'h1',
    text: '2. Quarterly Inspection Matrix',
    align: 'left',
  },
  {
    id: 'b9',
    style: 'normal',
    text: 'The schedule below defines inspection owners, acceptance tolerances, and verification artifacts required prior to quarterly audit close-out.',
    align: 'left',
  },
  {
    id: 'b10',
    style: 'normal',
    text: '',
    align: 'left',
    table: [
      ['Subsystem', 'Inspection Lead', 'Cadence', 'Acceptance Tolerance', 'Status'],
      ['Primary Switchgear', 'R. Patel, PE', 'Monthly', '±1.5% V nominal, < 65°C', 'Verified'],
      ['HVAC Pressure Loops', 'M. Okafor', 'Bi-weekly', '±12 Pa differential', 'Verified'],
      ['Portal Frame Sensors', 'D. Kowalski', 'Quarterly', '< 0.8 mm drift @ 20°C', 'In Review'],
      ['Backup Diesel Gen-Set', 'E. Kibz', 'Weekly', '< 12 s transfer-to-load', 'Verified'],
    ],
  },
  {
    id: 'b11',
    style: 'h1',
    text: '3. Shift Handover Checklist',
    align: 'left',
    pageBreakBefore: true,
  },
  {
    id: 'b12',
    style: 'normal',
    text: 'Verify all open maintenance permits, lock-out/tag-out registers, and active work orders before signing shift transfer logs.',
    align: 'left',
    list: 'number',
  },
  {
    id: 'b13',
    style: 'normal',
    text: 'Reconcile alarm history buffers across SCADA gateways and document any transient voltage dips exceeding 4% of nominal.',
    align: 'left',
    list: 'number',
  },
  {
    id: 'b14',
    style: 'normal',
    text: 'Confirm backup power fuel reserve exceeds 72 hours of rated continuous load and log generator jacket-water heater temperature.',
    align: 'left',
    list: 'number',
  },
  {
    id: 'b15',
    style: 'h2',
    text: '3.1 Document Approval Sign-Off',
    align: 'left',
  },
  {
    id: 'b16',
    style: 'normal',
    text: 'Prepared by: E. Kibz, Operations Architecture  •  Reviewed by: R. Patel, Principal Structural Engineer  •  Approved by: S. Lindqvist, Director of Operations',
    align: 'left',
  },
];

const INITIAL_COMMENTS: CommentItem[] = [
  {
    id: 'c1',
    author: 'R. Patel',
    initials: 'RP',
    timestamp: 'Today, 09:42',
    blockId: 'b10',
    text: 'Portal frame sensor calibration is awaiting strain gauge verification on bay B-04 before shifting from In Review to Verified.',
    resolved: false,
  },
  {
    id: 'c2',
    author: 'S. Lindqvist',
    initials: 'SL',
    timestamp: 'Yesterday, 16:15',
    blockId: 'b6',
    text: 'Confirm 72-hour maintenance notice matches the updated clinical SLA appendix.',
    resolved: true,
  },
];

const STYLE_GALLERY: { id: StyleId; label: string; sampleClass: string }[] = [
  { id: 'normal', label: 'Normal', sampleClass: 'text-[11px] text-slate-800 dark:text-slate-100' },
  { id: 'title', label: 'Title', sampleClass: 'text-[13px] font-bold text-slate-900 dark:text-white tracking-tight' },
  { id: 'subtitle', label: 'Subtitle', sampleClass: 'text-[10px] italic text-slate-500' },
  { id: 'h1', label: 'Heading 1', sampleClass: 'text-[12px] font-semibold text-[#185abd] dark:text-blue-400' },
  { id: 'h2', label: 'Heading 2', sampleClass: 'text-[11px] font-semibold text-[#2f5496] dark:text-blue-300' },
  { id: 'h3', label: 'Heading 3', sampleClass: 'text-[10.5px] font-semibold text-slate-700 dark:text-slate-200' },
  { id: 'quote', label: 'Quote', sampleClass: 'text-[10.5px] italic text-slate-600 border-l-2 border-[#185abd] pl-1.5' },
];

const FONT_FAMILIES = ['Calibri', 'DM Sans', 'Plus Jakarta Sans', 'Georgia', 'Times New Roman', 'JetBrains Mono'];
const FONT_SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28];
const TEXT_COLORS = ['#0f172a', '#185abd', '#15803d', '#b91c1c', '#7e22ce', '#c2410c', '#475569'];
const HIGHLIGHT_COLORS = ['transparent', '#fef08a', '#bbf7d0', '#bfdbfe', '#fecaca', '#e9d5ff'];

export const HiWriterWorkspace: React.FC = () => {
  const [blocks, setBlocks] = useState<DocBlock[]>(INITIAL_BLOCKS);
  const [history, setHistory] = useState<DocBlock[][]>([]);
  const [redoStack, setRedoStack] = useState<DocBlock[][]>([]);
  const [activeBlockId, setActiveBlockId] = useState<string>('b4');
  const [activeTab, setActiveTab] = useState<RibbonTab>('home');
  const [docName, setDocName] = useState('Facility_Operations_SOP.docx');
  const [fontFamily, setFontFamily] = useState('DM Sans');
  const [fontSize, setFontSize] = useState(11);
  const [lineSpacing, setLineSpacing] = useState<'1.15' | '1.5' | '2.0'>('1.5');
  const [margin, setMargin] = useState<PageMargin>('normal');
  const [paperSize, setPaperSize] = useState<PaperSize>('A4');
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [zoom, setZoom] = useState(100);
  const [showRuler, setShowRuler] = useState(true);
  const [showNavPane, setShowNavPane] = useState(true);
  const [showComments, setShowComments] = useState(false);
  const [trackChanges, setTrackChanges] = useState(false);
  const [comments, setComments] = useState<CommentItem[]>(INITIAL_COMMENTS);
  const [newComment, setNewComment] = useState('');
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const [clipboardText, setClipboardText] = useState('');
  const [showColorMenu, setShowColorMenu] = useState(false);
  const [showHighlightMenu, setShowHighlightMenu] = useState(false);
  const [showLineNumbers, setShowLineNumbers] = useState(false);
  const [twoColumns, setTwoColumns] = useState(false);
  const [showEditorPane, setShowEditorPane] = useState(false);
  const [writerMode, setWriterMode] = useState<'document' | 'pdf' | 'esign' | 'records'>('document');
  const [pdfRedactions, setPdfRedactions] = useState([
    { id: 'rd1', region: 'Vendor Banking Ref (Page 1)', redacted: false },
    { id: 'rd2', region: 'Direct Emergency Phone (Page 2)', redacted: true },
  ]);
  const [pdfPageAngles, setPdfPageAngles] = useState<number[]>([0, 0, 0]);
  const [ocrStatus, setOcrStatus] = useState('99.1% confidence · 300 DPI');
  const [esignRecipients, setEsignRecipients] = useState<Array<{ id: string; name: string; role: string; status: 'SIGNED' | 'AWAITING' | 'QUEUED' }>>([
    { id: 'sg1', name: 'E. Kibz', role: 'Author', status: 'SIGNED' },
    { id: 'sg2', name: 'R. Patel, PE', role: 'Technical Review', status: 'AWAITING' },
    { id: 'sg3', name: 'S. Lindqvist', role: 'Final Approval', status: 'QUEUED' },
  ]);
  const [newSignerName, setNewSignerName] = useState('');
  const [newSignerRole, setNewSignerRole] = useState('Witness');
  const [recordsTab, setRecordsTab] = useState<'inbox' | 'archive' | 'retention'>('inbox');
  const [memoSubject, setMemoSubject] = useState('');
  const [recordsList, setRecordsList] = useState<Array<{ id: string; ref: string; title: string; tab: 'inbox' | 'archive' | 'retention'; checkedOut: boolean; policy: string }>>([
    { id: 'rc1', ref: 'HI-SOP-2026-014', title: 'Facility Ops Rev 4.2', tab: 'retention', checkedOut: false, policy: '7-Yr ISO 9001' },
    { id: 'rc2', ref: 'HI-MEMO-2026-089', title: '72h Maintenance Notice', tab: 'archive', checkedOut: false, policy: 'Archived' },
    { id: 'rc3', ref: 'HI-AUD-2026-Q4', title: 'Q4 Compliance Packet', tab: 'inbox', checkedOut: true, policy: 'In Review' },
  ]);
  const [ghostAltIdx, setGhostAltIdx] = useState(0);
  const [ghostDismissedFor, setGhostDismissedFor] = useState<string | null>(null);
  const [proofingItems, setProofingItems] = useState([
    { id: 'pr1', blockId: 'b4', kind: 'Clarity', from: 'minimum 99.95%', to: '99.95% minimum', note: 'Tighter technical phrasing' },
    { id: 'pr2', blockId: 'b6', kind: 'Consistency', from: '72 hours', to: '72-hour', note: 'Hyphenate compound modifier' },
    { id: 'pr3', blockId: 'b7', kind: 'Style', from: 'seven (7) calendar years', to: '7 calendar years', note: 'Standardize ISO numeral style' },
  ]);
  const editorRef = useRef<HTMLDivElement>(null);

  const activeBlock = blocks.find((b) => b.id === activeBlockId) ?? blocks[0];
  const writerGhost = predictWriterContinuation(activeBlock.text, docName);
  const activeGhostText =
    ghostAltIdx === 0
      ? writerGhost.ghostText
      : writerGhost.alternates[(ghostAltIdx - 1) % writerGhost.alternates.length];

  const commit = (next: DocBlock[]) => {
    setHistory((h) => [...h.slice(-24), blocks]);
    setRedoStack([]);
    setBlocks(next);
  };

  const handleUndo = () => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setRedoStack((r) => [blocks, ...r]);
    setHistory((h) => h.slice(0, -1));
    setBlocks(prev);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const [next, ...rest] = redoStack;
    setHistory((h) => [...h, blocks]);
    setRedoStack(rest);
    setBlocks(next);
  };

  const updateBlock = (id: string, patch: Partial<DocBlock>) => {
    commit(blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  };

  const updateBlockTextSilent = (id: string, text: string) => {
    setBlocks((prev) => prev.map((b) => (b.id === id ? { ...b, text } : b)));
  };

  const updateTableCell = (blockId: string, r: number, c: number, value: string) => {
    setBlocks((prev) =>
      prev.map((b) => {
        if (b.id !== blockId || !b.table) return b;
        const nextTable = b.table.map((row, ri) =>
          ri === r ? row.map((cell, ci) => (ci === c ? value : cell)) : row
        );
        return { ...b, table: nextTable };
      })
    );
  };

  const insertBlockAfter = (partial: Omit<DocBlock, 'id'>) => {
    const idx = blocks.findIndex((b) => b.id === activeBlockId);
    const id = `b-${Date.now()}`;
    const newBlock: DocBlock = { id, ...partial };
    const next = [...blocks];
    next.splice(idx >= 0 ? idx + 1 : next.length, 0, newBlock);
    commit(next);
    setActiveBlockId(id);
  };

  const deleteBlock = (id: string) => {
    if (blocks.length <= 1) return;
    const idx = blocks.findIndex((b) => b.id === id);
    const next = blocks.filter((b) => b.id !== id);
    commit(next);
    setActiveBlockId(next[Math.max(0, idx - 1)].id);
  };

  const pages = useMemo(() => {
    const out: DocBlock[][] = [[]];
    for (const block of blocks) {
      if (block.pageBreakBefore && out[out.length - 1].length > 0) {
        out.push([]);
      }
      out[out.length - 1].push(block);
    }
    return out;
  }, [blocks]);

  const headings = useMemo(
    () => blocks.filter((b) => b.style === 'title' || b.style === 'h1' || b.style === 'h2' || b.style === 'h3'),
    [blocks]
  );

  const stats = useMemo(() => {
    const text = blocks
      .map((b) => (b.table ? b.table.flat().join(' ') : b.text))
      .join(' ')
      .trim();
    const words = text ? text.split(/\s+/).length : 0;
    const chars = text.length;
    const readMin = Math.max(1, Math.ceil(words / 220));
    return { words, chars, readMin };
  }, [blocks]);

  const flashToast = (msg: string) => {
    setSavedToast(msg);
    setTimeout(() => setSavedToast(null), 2200);
  };

  const handleExportHtml = () => {
    const bodyHtml = blocks
      .map((b) => {
        if (b.table) {
          const rows = b.table
            .map(
              (row, ri) =>
                `<tr>${row
                  .map((cell) =>
                    ri === 0
                      ? `<th style="border:1px solid #cbd5e1;padding:6px 8px;background:#f1f5f9;text-align:left;font-size:12px;">${cell}</th>`
                      : `<td style="border:1px solid #cbd5e1;padding:6px 8px;font-size:12px;">${cell}</td>`
                  )
                  .join('')}</tr>`
            )
            .join('');
          return `<table style="border-collapse:collapse;width:100%;margin:12px 0;">${rows}</table>`;
        }
        const tag = b.style === 'title' ? 'h1' : b.style === 'h1' ? 'h2' : b.style === 'h2' ? 'h3' : b.style === 'quote' ? 'blockquote' : 'p';
        return `<${tag} style="text-align:${b.align};">${b.text}</${tag}>`;
      })
      .join('\n');
    const blob = new Blob(
      [`<!doctype html><html><head><meta charset="utf-8"><title>${docName}</title></head><body style="font-family:${fontFamily},sans-serif;max-width:760px;margin:40px auto;line-height:${lineSpacing};color:#0f172a;">${bodyHtml}</body></html>`],
      { type: 'text/html' }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = docName.replace(/\.docx$/i, '') + '.html';
    a.click();
    URL.revokeObjectURL(url);
    flashToast('Exported document HTML');
  };

  const handleExportMarkdown = () => {
    const md = blocks
      .map((b) => {
        if (b.table) {
          return b.table.map((r, i) => `| ${r.join(' | ')} |${i === 0 ? `\n| ${r.map(() => '---').join(' | ')} |` : ''}`).join('\n');
        }
        if (b.style === 'title') return `# ${b.text}`;
        if (b.style === 'h1') return `## ${b.text}`;
        if (b.style === 'h2') return `### ${b.text}`;
        if (b.style === 'quote') return `> ${b.text}`;
        if (b.list === 'bullet') return `- ${b.text}`;
        if (b.list === 'number') return `1. ${b.text}`;
        return b.text;
      })
      .join('\n\n');
    const blob = new Blob([md], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = docName.replace(/\.docx$/i, '') + '.md';
    a.click();
    URL.revokeObjectURL(url);
    flashToast('Exported Markdown (.md)');
  };

  const handleExportDocxSpec = () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<w:document name="${docName}">\n${blocks.map((b) => `  <w:p style="${b.style}">${b.text.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</w:p>`).join('\n')}\n</w:document>`;
    const blob = new Blob([xml], { type: 'application/xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = docName.replace(/\.docx$/i, '') + '.docx-spec.xml';
    a.click();
    URL.revokeObjectURL(url);
    flashToast('Exported .docx-spec.xml');
  };

  const addComment = () => {
    if (!newComment.trim()) return;
    setComments((prev) => [
      {
        id: `c-${Date.now()}`,
        author: 'E. Kibz',
        initials: 'EK',
        timestamp: 'Just now',
        blockId: activeBlockId,
        text: newComment.trim(),
        resolved: false,
      },
      ...prev,
    ]);
    setNewComment('');
    setShowComments(true);
  };

  const pageWidthPx =
    orientation === 'landscape'
      ? paperSize === 'A4'
        ? 980
        : 920
      : paperSize === 'A4'
      ? 794
      : 816;
  const pagePaddingClass =
    margin === 'narrow' ? 'px-10 py-8' : margin === 'wide' ? 'px-20 py-14' : 'px-14 py-12';

  const rulerMarks = Array.from({ length: 17 }, (_, i) => i);

  const openCommentsCount = comments.filter((c) => !c.resolved).length;

  const getBlockClasses = (b: DocBlock) => {
    const base =
      b.style === 'title'
        ? 'text-[26px] font-bold tracking-tight text-slate-900 leading-tight mb-1'
        : b.style === 'subtitle'
        ? 'text-[12.5px] font-medium text-slate-500 border-b border-slate-200 pb-3 mb-4'
        : b.style === 'h1'
        ? 'text-[16.5px] font-bold text-[#185abd] mt-5 mb-2 tracking-tight'
        : b.style === 'h2'
        ? 'text-[13.5px] font-semibold text-[#2f5496] mt-4 mb-1.5'
        : b.style === 'h3'
        ? 'text-[12px] font-semibold text-slate-700 mt-3 mb-1'
        : b.style === 'quote'
        ? 'text-[12.5px] italic text-slate-700 border-l-[3px] border-[#185abd] bg-slate-50 pl-4 pr-3 py-2 my-3'
        : 'text-slate-800';
    return `${base} ${b.bold ? 'font-bold' : ''} ${b.italic ? 'italic' : ''} ${b.underline ? 'underline' : ''} ${
      b.strike ? 'line-through' : ''
    }`;
  };

  return (
    <div className="flex flex-col h-full bg-[#f3f4f6] dark:bg-[#070c16] text-slate-800 dark:text-slate-100 select-none overflow-hidden">
      <div className="h-9 bg-[#0f2c59] text-white flex items-center justify-between px-3 shrink-0 border-b border-[#1d4ed8]/35">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-1.5 pr-2 border-r border-white/25">
            <FileText className="w-4 h-4 shrink-0 text-[#38bdf8]" />
            <span className="text-[12px] font-semibold tracking-tight whitespace-nowrap">Hi Writer</span>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={handleUndo}
              disabled={history.length === 0}
              className="p-1 rounded hover:bg-white/15 disabled:opacity-40"
              title="Undo"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              className="p-1 rounded hover:bg-white/15 disabled:opacity-40"
              title="Redo"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => flashToast('Document saved locally')}
              className="px-2 py-0.5 rounded text-[11px] hover:bg-white/15 whitespace-nowrap"
            >
              Save
            </button>
          </div>
          <input
            value={docName}
            onChange={(e) => setDocName(e.target.value)}
            aria-label="Document file name"
            className="bg-transparent hover:bg-white/10 focus:bg-white/15 outline-none text-[12px] font-medium px-2 py-0.5 rounded truncate max-w-[260px]"
          />
          {savedToast && (
            <span className="text-[11px] bg-white/20 px-2 py-0.5 rounded flex items-center gap-1 shrink-0">
              <Check className="w-3 h-3" /> {savedToast}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => setFindOpen((v) => !v)}
            className="flex items-center gap-1 px-2 py-1 rounded text-[11px] hover:bg-white/15"
            title="Find in document"
          >
            <Search className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Find</span>
          </button>
          <button
            onClick={() => setShowComments((v) => !v)}
            className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] ${
              showComments ? 'bg-white/25' : 'hover:bg-white/15'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Comments ({openCommentsCount})</span>
          </button>
          <button
            onClick={handleExportMarkdown}
            className="flex items-center gap-1 px-2 py-1 rounded text-[11px] bg-white/10 hover:bg-white/20 cursor-pointer"
          >
            .MD
          </button>
          <button
            onClick={handleExportDocxSpec}
            className="flex items-center gap-1 px-2 py-1 rounded text-[11px] bg-white/10 hover:bg-white/20 cursor-pointer"
          >
            .DOCX-XML
          </button>
          <button
            onClick={handleExportHtml}
            className="flex items-center gap-1 px-2 py-1 rounded text-[11px] bg-white/15 hover:bg-white/25 cursor-pointer"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>Export</span>
          </button>
          <button
            onClick={() => window.print()}
            className="p-1 rounded hover:bg-white/15 cursor-pointer"
            title="Print"
          >
            <Printer className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Mode Bar covering 15 mapped reference systems */}
      <div className="h-7 px-3 bg-[#0a1222] border-b border-[#1e3256] flex items-center justify-between text-[10px] font-mono shrink-0">
        <div className="flex items-center gap-1">
          {([
            { id: 'document', label: 'Document Editor' },
            { id: 'pdf', label: 'PDF & OCR' },
            { id: 'esign', label: 'E-Sign & Forms' },
            { id: 'records', label: 'Mail & Records' },
          ] as const).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setWriterMode(m.id)}
              className={`px-2 py-0.5 uppercase tracking-[0.06em] border cursor-pointer ${
                writerMode === m.id
                  ? 'bg-[#1d4ed8] border-[#38bdf8] text-white'
                  : 'border-transparent text-[#8ea4c6] hover:text-white'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
        <span className="text-[#8ea4c6]">Inline Ghost: <strong className="text-[#38bdf8]">Tab</strong> accept · <strong className="text-[#38bdf8]">Alt</strong> cycle · <strong className="text-[#38bdf8]">Esc</strong> dismiss</span>
      </div>

      <div className="bg-white dark:bg-[#252526] border-b border-slate-200 dark:border-slate-700 shrink-0">
        <div className="flex items-center gap-1 px-3 h-7 border-b border-slate-200/80 dark:border-slate-700/80 text-[11.5px]">
          {(
            [
              ['home', 'Home'],
              ['insert', 'Insert'],
              ['layout', 'Layout'],
              ['references', 'References'],
              ['review', 'Review'],
              ['view', 'View'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              className={`px-3 h-full transition-colors border-b-2 ${
                activeTab === id
                  ? 'border-[#185abd] text-[#185abd] dark:text-blue-400 font-semibold'
                  : 'border-transparent text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700/50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="min-h-[82px] px-3 py-1.5 flex items-stretch gap-3 overflow-x-auto bg-[#fafbfc] dark:bg-[#252526]">
          {activeTab === 'home' && (
            <>
              <div className="flex flex-col justify-between pr-3 border-r border-slate-200 dark:border-slate-700 shrink-0">
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => {
                      if (clipboardText) updateBlock(activeBlockId, { text: activeBlock.text + clipboardText });
                    }}
                    className="flex flex-col items-center justify-center px-2 py-1 rounded hover:bg-slate-200/70 dark:hover:bg-slate-700 text-[10px] gap-0.5"
                    title="Paste"
                  >
                    <Clipboard className="w-4 h-4 text-[#185abd] dark:text-blue-400" />
                    <span>Paste</span>
                  </button>
                  <div className="flex flex-col gap-0.5">
                    <button
                      onClick={() => {
                        setClipboardText(activeBlock.text);
                        deleteBlock(activeBlockId);
                      }}
                      className="flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-700 text-[10.5px]"
                    >
                      <Scissors className="w-3 h-3" /> Cut
                    </button>
                    <button
                      onClick={() => {
                        setClipboardText(activeBlock.text);
                        flashToast('Copied block');
                      }}
                      className="flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-700 text-[10.5px]"
                    >
                      <Copy className="w-3 h-3" /> Copy
                    </button>
                  </div>
                </div>
                <span className="text-[9.5px] text-slate-400 text-center uppercase tracking-wider">Clipboard</span>
              </div>

              <div className="flex flex-col justify-between pr-3 border-r border-slate-200 dark:border-slate-700 shrink-0">
                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-1">
                    <select
                      value={fontFamily}
                      onChange={(e) => setFontFamily(e.target.value)}
                      className="h-6 text-[11px] bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded px-1.5 w-[130px] outline-none"
                    >
                      {FONT_FAMILIES.map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                    </select>
                    <select
                      value={fontSize}
                      onChange={(e) => setFontSize(Number(e.target.value))}
                      className="h-6 text-[11px] bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded px-1 w-[46px] outline-none tabular-nums"
                    >
                      {FONT_SIZES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                    <button
                      onClick={() => setFontSize((s) => Math.min(28, s + 1))}
                      className="h-6 w-6 flex items-center justify-center rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-200/70 dark:hover:bg-slate-700 text-[11px] font-semibold"
                    >
                      A<span className="text-[8px] -mt-1.5">+</span>
                    </button>
                    <button
                      onClick={() => setFontSize((s) => Math.max(8, s - 1))}
                      className="h-6 w-6 flex items-center justify-center rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-200/70 dark:hover:bg-slate-700 text-[10px] font-semibold"
                    >
                      A<span className="text-[8px] -mt-1">-</span>
                    </button>
                  </div>
                  <div className="flex items-center gap-0.5 relative">
                    <button
                      onClick={() => updateBlock(activeBlockId, { bold: !activeBlock.bold })}
                      className={`p-1 rounded ${activeBlock.bold ? 'bg-blue-100 text-[#185abd] dark:bg-blue-900/50' : 'hover:bg-slate-200/70 dark:hover:bg-slate-700'}`}
                      title="Bold"
                    >
                      <Bold className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => updateBlock(activeBlockId, { italic: !activeBlock.italic })}
                      className={`p-1 rounded ${activeBlock.italic ? 'bg-blue-100 text-[#185abd] dark:bg-blue-900/50' : 'hover:bg-slate-200/70 dark:hover:bg-slate-700'}`}
                      title="Italic"
                    >
                      <Italic className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => updateBlock(activeBlockId, { underline: !activeBlock.underline })}
                      className={`p-1 rounded ${activeBlock.underline ? 'bg-blue-100 text-[#185abd] dark:bg-blue-900/50' : 'hover:bg-slate-200/70 dark:hover:bg-slate-700'}`}
                      title="Underline"
                    >
                      <Underline className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => updateBlock(activeBlockId, { strike: !activeBlock.strike })}
                      className={`p-1 rounded ${activeBlock.strike ? 'bg-blue-100 text-[#185abd] dark:bg-blue-900/50' : 'hover:bg-slate-200/70 dark:hover:bg-slate-700'}`}
                      title="Strikethrough"
                    >
                      <Strikethrough className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => updateBlock(activeBlockId, { sub: !activeBlock.sub, sup: false })}
                      className={`p-1 rounded ${activeBlock.sub ? 'bg-blue-100 text-[#185abd]' : 'hover:bg-slate-200/70 dark:hover:bg-slate-700'}`}
                      title="Subscript"
                    >
                      <Subscript className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => updateBlock(activeBlockId, { sup: !activeBlock.sup, sub: false })}
                      className={`p-1 rounded ${activeBlock.sup ? 'bg-blue-100 text-[#185abd]' : 'hover:bg-slate-200/70 dark:hover:bg-slate-700'}`}
                      title="Superscript"
                    >
                      <Superscript className="w-3.5 h-3.5" />
                    </button>
                    <div className="relative ml-1">
                      <button
                        onClick={() => {
                          setShowHighlightMenu((v) => !v);
                          setShowColorMenu(false);
                        }}
                        className="flex items-center p-1 rounded hover:bg-slate-200/70 dark:hover:bg-slate-700"
                        title="Text highlight color"
                      >
                        <Highlighter className="w-3.5 h-3.5" />
                        <ChevronDown className="w-2.5 h-2.5 ml-0.5" />
                      </button>
                      {showHighlightMenu && (
                        <div className="absolute top-7 left-0 z-30 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded shadow-lg p-1.5 flex gap-1">
                          {HIGHLIGHT_COLORS.map((c) => (
                            <button
                              key={c}
                              onClick={() => {
                                updateBlock(activeBlockId, { highlight: c === 'transparent' ? undefined : c });
                                setShowHighlightMenu(false);
                              }}
                              style={{ backgroundColor: c === 'transparent' ? '#ffffff' : c }}
                              className="w-5 h-5 rounded border border-slate-300"
                              title={c}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="relative">
                      <button
                        onClick={() => {
                          setShowColorMenu((v) => !v);
                          setShowHighlightMenu(false);
                        }}
                        className="flex items-center px-1 py-0.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-700 text-[12px] font-bold"
                        title="Font color"
                      >
                        <span style={{ borderBottom: `2.5px solid ${activeBlock.color ?? '#0f172a'}` }}>A</span>
                        <ChevronDown className="w-2.5 h-2.5 ml-0.5" />
                      </button>
                      {showColorMenu && (
                        <div className="absolute top-7 left-0 z-30 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded shadow-lg p-1.5 flex gap-1">
                          {TEXT_COLORS.map((c) => (
                            <button
                              key={c}
                              onClick={() => {
                                updateBlock(activeBlockId, { color: c });
                                setShowColorMenu(false);
                              }}
                              style={{ backgroundColor: c }}
                              className="w-5 h-5 rounded border border-slate-300"
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
                <span className="text-[9.5px] text-slate-400 text-center uppercase tracking-wider">Font</span>
              </div>

              <div className="flex flex-col justify-between pr-3 border-r border-slate-200 dark:border-slate-700 shrink-0">
                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-0.5">
                    <button
                      onClick={() =>
                        updateBlock(activeBlockId, { list: activeBlock.list === 'bullet' ? 'none' : 'bullet' })
                      }
                      className={`p-1 rounded ${activeBlock.list === 'bullet' ? 'bg-blue-100 text-[#185abd]' : 'hover:bg-slate-200/70 dark:hover:bg-slate-700'}`}
                      title="Bullets"
                    >
                      <List className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() =>
                        updateBlock(activeBlockId, { list: activeBlock.list === 'number' ? 'none' : 'number' })
                      }
                      className={`p-1 rounded ${activeBlock.list === 'number' ? 'bg-blue-100 text-[#185abd]' : 'hover:bg-slate-200/70 dark:hover:bg-slate-700'}`}
                      title="Numbering"
                    >
                      <ListOrdered className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-px h-4 bg-slate-300 dark:bg-slate-600 mx-0.5" />
                    <button
                      onClick={() => updateBlock(activeBlockId, { indent: Math.max(0, (activeBlock.indent ?? 0) - 1) })}
                      className="p-1 rounded hover:bg-slate-200/70 dark:hover:bg-slate-700"
                      title="Decrease indent"
                    >
                      <IndentDecrease className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => updateBlock(activeBlockId, { indent: Math.min(4, (activeBlock.indent ?? 0) + 1) })}
                      className="p-1 rounded hover:bg-slate-200/70 dark:hover:bg-slate-700"
                      title="Increase indent"
                    >
                      <IndentIncrease className="w-3.5 h-3.5" />
                    </button>
                    <select
                      value={lineSpacing}
                      onChange={(e) => setLineSpacing(e.target.value as '1.15' | '1.5' | '2.0')}
                      className="h-6 text-[10.5px] ml-1 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded px-1 outline-none tabular-nums"
                      title="Line spacing"
                    >
                      <option value="1.15">1.15×</option>
                      <option value="1.5">1.5×</option>
                      <option value="2.0">2.0×</option>
                    </select>
                  </div>
                  <div className="flex items-center gap-0.5">
                    {(
                      [
                        ['left', AlignLeft],
                        ['center', AlignCenter],
                        ['right', AlignRight],
                        ['justify', AlignJustify],
                      ] as const
                    ).map(([al, Icon]) => (
                      <button
                        key={al}
                        onClick={() => updateBlock(activeBlockId, { align: al })}
                        className={`p-1 rounded ${
                          activeBlock.align === al
                            ? 'bg-blue-100 text-[#185abd] dark:bg-blue-900/50'
                            : 'hover:bg-slate-200/70 dark:hover:bg-slate-700'
                        }`}
                        title={`Align ${al}`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                      </button>
                    ))}
                  </div>
                </div>
                <span className="text-[9.5px] text-slate-400 text-center uppercase tracking-wider">Paragraph</span>
              </div>

              <div className="flex flex-col justify-between shrink-0">
                <div className="flex items-center gap-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded p-1">
                  {STYLE_GALLERY.map((st) => (
                    <button
                      key={st.id}
                      onClick={() => updateBlock(activeBlockId, { style: st.id })}
                      className={`px-2 py-1 rounded border text-left min-w-[66px] h-[44px] flex flex-col justify-between transition-colors ${
                        activeBlock.style === st.id
                          ? 'border-[#185abd] bg-blue-50/70 dark:bg-blue-900/30'
                          : 'border-transparent hover:border-slate-300 dark:hover:border-slate-600'
                      }`}
                    >
                      <span className={`${st.sampleClass} leading-none truncate`}>AaBb</span>
                      <span className="text-[9px] text-slate-500 leading-none truncate">{st.label}</span>
                    </button>
                  ))}
                </div>
                <span className="text-[9.5px] text-slate-400 text-center uppercase tracking-wider">Styles</span>
              </div>
            </>
          )}

          {activeTab === 'insert' && (
            <>
              <div className="flex flex-col justify-between pr-3 border-r border-slate-200 dark:border-slate-700 shrink-0">
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => insertBlockAfter({ style: 'normal', text: 'New paragraph text.', align: 'left' })}
                    className="flex flex-col items-center px-3 py-1.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-700 text-[10.5px] gap-1"
                  >
                    <Plus className="w-4 h-4 text-[#185abd]" />
                    Paragraph
                  </button>
                  <button
                    onClick={() =>
                      insertBlockAfter({
                        style: 'normal',
                        text: 'Section continued on new page.',
                        align: 'left',
                        pageBreakBefore: true,
                      })
                    }
                    className="flex flex-col items-center px-3 py-1.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-700 text-[10.5px] gap-1"
                  >
                    <SeparatorHorizontal className="w-4 h-4 text-[#185abd]" />
                    Page Break
                  </button>
                </div>
                <span className="text-[9.5px] text-slate-400 text-center uppercase tracking-wider">Pages</span>
              </div>
              <div className="flex flex-col justify-between pr-3 border-r border-slate-200 dark:border-slate-700 shrink-0">
                <div className="flex items-center gap-2">
                  <button
                    onClick={() =>
                      insertBlockAfter({
                        style: 'normal',
                        text: '',
                        align: 'left',
                        table: [
                          ['Parameter', 'Nominal', 'Measured', 'Status'],
                          ['Line Voltage', '400 V', '398.4 V', 'Pass'],
                          ['Frequency', '50.0 Hz', '50.01 Hz', 'Pass'],
                        ],
                      })
                    }
                    className="flex flex-col items-center px-3 py-1.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-700 text-[10.5px] gap-1"
                  >
                    <Table2 className="w-4 h-4 text-[#185abd]" />
                    Table (4×3)
                  </button>
                  <button
                    onClick={() =>
                      insertBlockAfter({
                        style: 'quote',
                        text: 'Engineering Note: Confirm drawing revision matches field installation packet prior to commissioning.',
                        align: 'left',
                      })
                    }
                    className="flex flex-col items-center px-3 py-1.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-700 text-[10.5px] gap-1"
                  >
                    <Quote className="w-4 h-4 text-[#185abd]" />
                    Callout Quote
                  </button>
                  <button
                    onClick={() =>
                      insertBlockAfter({
                        style: 'normal',
                        text: `Document timestamp: ${new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}`,
                        align: 'left',
                      })
                    }
                    className="flex flex-col items-center px-3 py-1.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-700 text-[10.5px] gap-1"
                  >
                    <FileText className="w-4 h-4 text-[#185abd]" />
                    Date & Time
                  </button>
                  <button
                    onClick={() => {
                      updateBlock(activeBlockId, { text: `${activeBlock.text} [https://docs.hi-suite.local/sop-014]` });
                      flashToast('Inserted one-paste hyperlink');
                    }}
                    className="flex flex-col items-center px-3 py-1.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-700 text-[10.5px] gap-1"
                  >
                    <Link2 className="w-4 h-4 text-[#185abd]" />
                    Link
                  </button>
                </div>
                <span className="text-[9.5px] text-slate-400 text-center uppercase tracking-wider">Elements</span>
              </div>
            </>
          )}

          {activeTab === 'layout' && (
            <>
              <div className="flex flex-col justify-between pr-3 border-r border-slate-200 dark:border-slate-700 shrink-0">
                <div className="flex items-center gap-2 pt-1">
                  <div className="flex flex-col gap-0.5">
                    <label className="text-[10px] text-slate-500">Margins</label>
                    <select
                      value={margin}
                      onChange={(e) => setMargin(e.target.value as PageMargin)}
                      className="h-7 text-[11px] bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded px-2"
                    >
                      <option value="normal">Normal (1 in)</option>
                      <option value="narrow">Narrow (0.5 in)</option>
                      <option value="wide">Wide (1.5 in)</option>
                    </select>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <label className="text-[10px] text-slate-500">Orientation</label>
                    <select
                      value={orientation}
                      onChange={(e) => setOrientation(e.target.value as 'portrait' | 'landscape')}
                      className="h-7 text-[11px] bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded px-2"
                    >
                      <option value="portrait">Portrait</option>
                      <option value="landscape">Landscape</option>
                    </select>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <label className="text-[10px] text-slate-500">Paper Size</label>
                    <select
                      value={paperSize}
                      onChange={(e) => setPaperSize(e.target.value as PaperSize)}
                      className="h-7 text-[11px] bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded px-2"
                    >
                      <option value="A4">A4 (210 × 297 mm)</option>
                      <option value="Letter">Letter (8.5 × 11 in)</option>
                    </select>
                  </div>
                </div>
                <span className="text-[9.5px] text-slate-400 text-center uppercase tracking-wider">Page Setup</span>
              </div>
              <div className="flex flex-col justify-between shrink-0">
                <div className="flex items-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setTwoColumns((c) => !c)}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] ${twoColumns ? 'bg-blue-50 border-[#185abd] text-[#185abd] font-medium' : 'border-slate-300 dark:border-slate-600'}`}
                  >
                    <Columns className="w-3.5 h-3.5" />
                    {twoColumns ? 'Two Columns' : 'Single Column'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowLineNumbers((v) => !v)}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] ${showLineNumbers ? 'bg-blue-50 border-[#185abd] text-[#185abd] font-medium' : 'border-slate-300 dark:border-slate-600'}`}
                  >
                    <Hash className="w-3.5 h-3.5" />
                    Line Numbers
                  </button>
                </div>
                <span className="text-[9.5px] text-slate-400 text-center uppercase tracking-wider">Columns & Lines</span>
              </div>
            </>
          )}

          {activeTab === 'references' && (
            <div className="flex flex-col justify-between shrink-0">
              <div className="flex items-center gap-2 pt-1">
                <button
                  onClick={() => setShowNavPane(true)}
                  className="flex flex-col items-center px-3 py-1.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-700 text-[10.5px] gap-1"
                >
                  <BookOpen className="w-4 h-4 text-[#185abd]" />
                  Table of Contents
                </button>
                <button
                  onClick={() =>
                    insertBlockAfter({
                      style: 'normal',
                      text: '[Ref. ISO 9001:2015 §8.5.1 — Control of production and service provision]',
                      align: 'left',
                      italic: true,
                    })
                  }
                  className="flex flex-col items-center px-3 py-1.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-700 text-[10.5px] gap-1"
                >
                  <Quote className="w-4 h-4 text-[#185abd]" />
                  Insert Citation
                </button>
              </div>
              <span className="text-[9.5px] text-slate-400 text-center uppercase tracking-wider">Citations & Index</span>
            </div>
          )}

          {activeTab === 'review' && (
            <div className="flex items-center gap-4">
              <div className="flex flex-col justify-between pr-3 border-r border-slate-200 dark:border-slate-700">
                <div className="flex items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowEditorPane((v) => !v)}
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded border text-[11px] font-medium ${showEditorPane ? 'bg-[#185abd] text-white border-[#185abd]' : 'border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700'}`}
                  >
                    <CheckCheck className="w-4 h-4" />
                    Editor ({proofingItems.length})
                  </button>
                  <div className="text-[11px] tabular-nums">
                    <div className="font-semibold">{stats.words} words</div>
                    <div className="text-slate-500 text-[10px]">{stats.chars} chars • {stats.readMin} min read</div>
                  </div>
                </div>
                <span className="text-[9.5px] text-slate-400 text-center uppercase tracking-wider mt-2">Proofing</span>
              </div>
              <div className="flex flex-col justify-between pr-3 border-r border-slate-200 dark:border-slate-700">
                <button
                  onClick={() => setShowComments(true)}
                  className="flex flex-col items-center px-3 py-1 rounded hover:bg-slate-200/70 dark:hover:bg-slate-700 text-[10.5px] gap-1"
                >
                  <MessageSquarePlus className="w-4 h-4 text-[#185abd]" />
                  New Comment
                </button>
                <span className="text-[9.5px] text-slate-400 text-center uppercase tracking-wider">Comments</span>
              </div>
              <div className="flex flex-col justify-between">
                <label className="flex items-center gap-2 text-[11px] cursor-pointer pt-2">
                  <input
                    type="checkbox"
                    checked={trackChanges}
                    onChange={(e) => setTrackChanges(e.target.checked)}
                    className="accent-[#185abd]"
                  />
                  <span>Track Changes {trackChanges ? '(Recording)' : '(Off)'}</span>
                </label>
                <span className="text-[9.5px] text-slate-400 text-center uppercase tracking-wider mt-2">Tracking</span>
              </div>
            </div>
          )}

          {activeTab === 'view' && (
            <div className="flex items-center gap-5 pt-1 text-[11px]">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={showRuler} onChange={(e) => setShowRuler(e.target.checked)} className="accent-[#185abd]" />
                Ruler
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={showNavPane} onChange={(e) => setShowNavPane(e.target.checked)} className="accent-[#185abd]" />
                Navigation Pane
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={showComments} onChange={(e) => setShowComments(e.target.checked)} className="accent-[#185abd]" />
                Comments Pane
              </label>
              <div className="flex items-center gap-2 pl-4 border-l border-slate-200 dark:border-slate-700">
                <button onClick={() => setZoom(100)} className="px-2 py-1 rounded border border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700">
                  100%
                </button>
                <button onClick={() => setZoom(85)} className="px-2 py-1 rounded border border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700">
                  Page Width
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {findOpen && (
        <div className="h-9 bg-amber-50 dark:bg-slate-800 border-b border-amber-200 dark:border-slate-700 px-4 flex items-center gap-2 text-[11.5px] shrink-0">
          <Search className="w-3.5 h-3.5 text-slate-500" />
          <input
            autoFocus
            value={findQuery}
            onChange={(e) => setFindQuery(e.target.value)}
            placeholder="Search text in document..."
            className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded px-2 py-0.5 text-[11.5px] w-64 outline-none"
          />
          {findQuery && (
            <span className="text-slate-600 dark:text-slate-300 tabular-nums">
              {blocks.filter((b) => b.text.toLowerCase().includes(findQuery.toLowerCase())).length} matching blocks
            </span>
          )}
          <button onClick={() => { setFindOpen(false); setFindQuery(''); }} className="ml-auto p-1 hover:bg-slate-200 dark:hover:bg-slate-700 rounded">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="flex-1 flex min-h-0 overflow-hidden">
        {showNavPane && (
          <aside className="w-56 bg-white dark:bg-[#252526] border-r border-slate-200 dark:border-slate-700 flex flex-col shrink-0">
            <div className="h-8 px-3 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between text-[11px] font-semibold">
              <span>Navigation</span>
              <button onClick={() => setShowNavPane(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="p-2 overflow-y-auto flex-1 space-y-0.5">
              <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Headings ({headings.length})
              </div>
              {headings.map((h) => (
                <button
                  key={h.id}
                  onClick={() => setActiveBlockId(h.id)}
                  className={`w-full text-left px-2 py-1 rounded text-[11.5px] truncate transition-colors ${
                    h.style === 'h2' ? 'pl-5 text-[11px]' : h.style === 'h3' ? 'pl-7 text-[10.5px]' : 'font-medium'
                  } ${
                    activeBlockId === h.id
                      ? 'bg-blue-50 text-[#185abd] dark:bg-blue-900/30 dark:text-blue-300'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700/50'
                  }`}
                >
                  {h.text || 'Untitled heading'}
                </button>
              ))}
              <div className="pt-3 px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Pages ({pages.length})
              </div>
              <div className="grid grid-cols-2 gap-2 px-1">
                {pages.map((pg, idx) => (
                  <button
                    key={idx}
                    onClick={() => setActiveBlockId(pg[0].id)}
                    className="border border-slate-200 dark:border-slate-600 rounded p-1.5 bg-slate-50 dark:bg-slate-800 hover:border-[#185abd] text-left"
                  >
                    <div className="h-10 bg-white dark:bg-slate-900 rounded-sm p-1 space-y-1">
                      <div className="h-1 w-3/4 bg-blue-300 rounded-full" />
                      <div className="h-0.5 w-full bg-slate-200" />
                      <div className="h-0.5 w-5/6 bg-slate-200" />
                      <div className="h-0.5 w-2/3 bg-slate-200" />
                    </div>
                    <div className="text-[9.5px] text-center text-slate-500 mt-1 tabular-nums">Page {idx + 1}</div>
                  </button>
                ))}
              </div>
            </div>
          </aside>
        )}

        <main ref={editorRef} className="flex-1 overflow-auto bg-[#e5e7eb] dark:bg-[#1a1a1a] flex flex-col items-center">
          {showRuler && (
            <div className="sticky top-0 z-10 w-full bg-[#f8fafc] dark:bg-[#252526] border-b border-slate-300 dark:border-slate-700 h-6 flex justify-center shrink-0">
              <div
                style={{ width: `${pageWidthPx * (zoom / 100)}px` }}
                className="relative h-full bg-white dark:bg-[#2d2d30] border-x border-slate-300 dark:border-slate-600 flex items-end justify-between px-1"
              >
                {rulerMarks.map((m) => (
                  <div key={m} className="flex flex-col items-center h-full justify-end">
                    <span className="text-[8px] text-slate-400 leading-none mb-0.5 tabular-nums">
                      {m > 0 && m < 16 && m % 2 === 0 ? m / 2 : ''}
                    </span>
                    <div className={`w-px bg-slate-400 ${m % 2 === 0 ? 'h-2' : 'h-1'}`} />
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="py-6 px-6 flex flex-col items-center gap-5 w-full">
            <div className="w-full max-w-[820px]">
              <WorkspaceGhostBanner />
            </div>
            {writerMode === 'pdf' && (
              <div className="w-full max-w-[820px] bg-white dark:bg-[#0c1425] border border-slate-300 dark:border-[#1e3256] p-5 space-y-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold text-sm">PDF Preflight, Redaction &amp; OCR Layer</div>
                  <div className="flex items-center gap-2 font-mono text-[10.5px]">
                    <span className="text-[#0f2c59] dark:text-[#38bdf8]">PDF/A-2b · {ocrStatus}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setOcrStatus('Re-scanned · 99.6% (simulated)');
                        setSavedToast('OCR layer refreshed');
                        setTimeout(() => setSavedToast(null), 2000);
                      }}
                      className="px-2 py-1 border border-slate-300 dark:border-[#2c436f] hover:bg-slate-100 dark:hover:bg-[#16243d] cursor-pointer"
                    >
                      Re-scan OCR
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const blob = new Blob([`%PDF/A-2b spec preview\nPages: ${pages.length}\nRedactions applied: ${pdfRedactions.filter((r) => r.redacted).length}\n`], { type: 'text/plain' });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = `${docName.replace(/\.[^.]+$/, '')}_PDFA.txt`;
                        a.click();
                        URL.revokeObjectURL(url);
                        setSavedToast('Exported PDF/A preflight packet');
                        setTimeout(() => setSavedToast(null), 2000);
                      }}
                      className="px-2.5 py-1 bg-[#185abd] text-white cursor-pointer"
                    >
                      Export PDF/A
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-3 font-mono text-[11px] tabular-nums">
                  <div className="p-2.5 border border-slate-200 dark:border-[#1e3256]">Pages: <strong>{pages.length}</strong></div>
                  <div className="p-2.5 border border-slate-200 dark:border-[#1e3256]">Embedded Fonts: <strong>3 OK</strong></div>
                  <div className="p-2.5 border border-slate-200 dark:border-[#1e3256]">Active Redactions: <strong>{pdfRedactions.filter((r) => r.redacted).length}</strong></div>
                </div>
                <div className="space-y-1.5">
                  <div className="text-[10.5px] font-mono uppercase text-slate-500">Page Organizer (Rotate Preview)</div>
                  <div className="grid grid-cols-3 gap-2">
                    {pages.map((_, idx) => {
                      const angle = pdfPageAngles[idx] ?? 0;
                      return (
                        <div key={idx} className="p-2.5 border border-slate-200 dark:border-[#1e3256] flex flex-col items-center gap-2">
                          <div style={{ transform: `rotate(${angle}deg)` }} className="w-12 h-16 border border-slate-400 bg-slate-50 dark:bg-slate-800 flex items-center justify-center font-mono text-[10px] transition-transform">
                            P{idx + 1}
                          </div>
                          <button
                            type="button"
                            onClick={() => setPdfPageAngles((prev) => {
                              const next = [...prev];
                              next[idx] = ((next[idx] ?? 0) + 90) % 360;
                              return next;
                            })}
                            className="px-2 py-0.5 text-[10px] border border-slate-300 dark:border-[#2c436f] cursor-pointer"
                          >
                            Rotate 90° ({angle}°)
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <div className="text-[10.5px] font-mono uppercase text-slate-500">Redaction Regions</div>
                  {pdfRedactions.map((rd) => (
                    <div key={rd.id} className="flex items-center justify-between p-2 border border-slate-200 dark:border-[#1e3256]">
                      <span className={rd.redacted ? 'bg-slate-950 border border-rose-500/60 text-rose-300 font-mono text-[10px] tracking-[0.12em] select-none px-2 py-0.5' : ''}>
                        {rd.redacted ? '████████ [REDACTED]' : rd.region}
                      </span>
                      <button
                        type="button"
                        onClick={() => setPdfRedactions((prev) => prev.map((x) => (x.id === rd.id ? { ...x, redacted: !x.redacted } : x)))}
                        className="px-2 py-0.5 text-[10px] font-mono border border-slate-300 dark:border-[#2c436f] cursor-pointer"
                      >
                        {rd.redacted ? 'Remove Mask' : 'Apply Redaction'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {writerMode === 'esign' && (
              <div className="w-full max-w-[820px] bg-white dark:bg-[#0c1425] border border-slate-300 dark:border-[#1e3256] p-5 space-y-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold text-sm">E-Signature Envelope &amp; Controlled Forms</div>
                  <span className="font-mono text-[10.5px] text-slate-500">
                    {esignRecipients.filter((r) => r.status === 'SIGNED').length}/{esignRecipients.length} signed (simulated)
                  </span>
                </div>
                <div className="space-y-2 font-mono text-[11px]">
                  {esignRecipients.map((r, i) => (
                    <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 p-2.5 border border-slate-200 dark:border-[#1e3256]">
                      <span>{i + 1}. {r.name} ({r.role})</span>
                      <div className="flex items-center gap-2">
                        <span className={r.status === 'SIGNED' ? 'text-emerald-600 dark:text-emerald-400' : r.status === 'AWAITING' ? 'text-amber-600 dark:text-amber-400' : 'text-slate-400'}>
                          {r.status}
                        </span>
                        {r.status !== 'SIGNED' && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setSavedToast(`Reminder sent to ${r.name} (simulated)`);
                                setTimeout(() => setSavedToast(null), 2000);
                              }}
                              className="px-2 py-0.5 border border-slate-300 dark:border-[#2c436f] text-[10px] cursor-pointer"
                            >
                              Send Reminder
                            </button>
                            <button
                              type="button"
                              onClick={() => setEsignRecipients((prev) => prev.map((x) => (x.id === r.id ? { ...x, status: 'SIGNED' } : x)))}
                              className="px-2 py-0.5 bg-emerald-700 text-white text-[10px] cursor-pointer"
                            >
                              Sign
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!newSignerName.trim()) return;
                    setEsignRecipients((prev) => [...prev, { id: `sg-${Date.now()}`, name: newSignerName.trim(), role: newSignerRole.trim() || 'Reviewer', status: 'QUEUED' }]);
                    setNewSignerName('');
                  }}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-2 border-t border-slate-200 dark:border-[#1e3256]"
                >
                  <input value={newSignerName} onChange={(e) => setNewSignerName(e.target.value)} placeholder="Add recipient name" aria-label="New signer name" className="sm:col-span-6 px-2.5 py-1.5 border border-slate-300 dark:border-[#2c436f] bg-slate-50 dark:bg-[#070d19]" />
                  <input value={newSignerRole} onChange={(e) => setNewSignerRole(e.target.value)} placeholder="Role" aria-label="New signer role" className="sm:col-span-4 px-2.5 py-1.5 border border-slate-300 dark:border-[#2c436f] bg-slate-50 dark:bg-[#070d19]" />
                  <button type="submit" className="sm:col-span-2 px-3 py-1.5 bg-[#185abd] text-white font-semibold cursor-pointer">Add</button>
                </form>
              </div>
            )}
            {writerMode === 'records' && (
              <div className="w-full max-w-[820px] bg-white dark:bg-[#0c1425] border border-slate-300 dark:border-[#1e3256] p-5 space-y-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold text-sm">Controlled Records, Retention &amp; Mail Archive</div>
                  <div className="flex gap-1 font-mono text-[10.5px]">
                    {(['inbox', 'archive', 'retention'] as const).map((tab) => (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => setRecordsTab(tab)}
                        className={`px-2.5 py-1 uppercase border cursor-pointer ${recordsTab === tab ? 'bg-[#185abd] text-white border-[#185abd]' : 'border-slate-300 dark:border-[#2c436f]'}`}
                      >
                        {tab}
                      </button>
                    ))}
                  </div>
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!memoSubject.trim()) return;
                    setRecordsList((prev) => [{ id: `rc-${Date.now()}`, ref: `HI-MEMO-2026-${100 + prev.length}`, title: memoSubject.trim(), tab: recordsTab, checkedOut: false, policy: 'Logged Draft' }, ...prev]);
                    setMemoSubject('');
                    setSavedToast('Controlled memo logged');
                    setTimeout(() => setSavedToast(null), 2000);
                  }}
                  className="flex gap-2"
                >
                  <input value={memoSubject} onChange={(e) => setMemoSubject(e.target.value)} placeholder={`Compose new memo / record in ${recordsTab}...`} aria-label="New controlled record subject" className="flex-1 px-2.5 py-1.5 border border-slate-300 dark:border-[#2c436f] bg-slate-50 dark:bg-[#070d19]" />
                  <button type="submit" className="px-3 py-1.5 bg-[#185abd] text-white font-semibold cursor-pointer">Log Memo</button>
                </form>
                <div className="font-mono text-[11px] space-y-1.5">
                  {recordsList.filter((r) => r.tab === recordsTab).map((r) => (
                    <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-[#1e3256] pb-2">
                      <div>
                        <span className="font-semibold">{r.ref}</span> — <span className="font-sans">{r.title}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[#0f2c59] dark:text-[#38bdf8]">{r.policy}</span>
                        <button
                          type="button"
                          onClick={() => setRecordsList((prev) => prev.map((x) => (x.id === r.id ? { ...x, checkedOut: !x.checkedOut } : x)))}
                          className="px-2 py-0.5 border border-slate-300 dark:border-[#2c436f] text-[10px] cursor-pointer"
                        >
                          {r.checkedOut ? 'Check In' : 'Check Out'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {writerMode === 'document' && pages.map((pageBlocks, pageIdx) => (
              <div
                key={pageIdx}
                style={{
                  width: `${pageWidthPx * (zoom / 100)}px`,
                  minHeight: `${(orientation === 'landscape' ? 680 : 1020) * (zoom / 100)}px`,
                  fontFamily,
                  lineHeight: lineSpacing,
                }}
                className={`bg-white text-slate-900 doc-page-shadow border border-slate-200 ${pagePaddingClass} flex flex-col justify-between transition-all`}
              >
                <div>
                  <div className="flex items-center justify-between text-[9.5px] text-slate-400 border-b border-slate-100 pb-2 mb-5 uppercase tracking-wider">
                    <span>Human Intelligence — Controlled Document</span>
                    <span className="tabular-nums">HI-SOP-2026-014 Rev 4.2</span>
                  </div>

                  <div className={`${twoColumns ? 'columns-2 gap-8' : 'space-y-1.5'} select-text`}>
                    {pageBlocks.map((b, bi) => {
                      const isMatch = findQuery && b.text.toLowerCase().includes(findQuery.toLowerCase());
                      const isSelected = activeBlockId === b.id;
                      const blockComments = comments.filter((c) => c.blockId === b.id && !c.resolved);

                      if (b.table) {
                        return (
                          <div
                            key={b.id}
                            onClick={() => setActiveBlockId(b.id)}
                            className={`my-4 rounded overflow-hidden border ${
                              isSelected ? 'border-[#185abd] ring-1 ring-[#185abd]/30' : 'border-slate-300'
                            }`}
                          >
                            <table className="w-full border-collapse text-[11.5px]">
                              <tbody>
                                {b.table.map((row, ri) => (
                                  <tr key={ri} className={ri === 0 ? 'bg-slate-100 font-semibold text-slate-800' : 'hover:bg-blue-50/30'}>
                                    {row.map((cell, ci) => (
                                      <td
                                        key={ci}
                                        className="border border-slate-200 px-2.5 py-1.5 align-top"
                                      >
                                        <input
                                          value={cell}
                                          onChange={(e) => updateTableCell(b.id, ri, ci, e.target.value)}
                                          className="w-full bg-transparent outline-none tabular-nums"
                                        />
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        );
                      }

                      return (
                        <div
                          key={b.id}
                          onClick={() => setActiveBlockId(b.id)}
                          style={{
                            paddingLeft: `${(b.indent ?? 0) * 24}px`,
                            textAlign: b.align,
                            backgroundColor: isMatch ? '#fef08a' : b.highlight,
                            color: b.color,
                            fontSize: b.style === 'normal' ? `${fontSize * 1.1}px` : undefined,
                          }}
                          className={`group relative rounded-sm px-1 -mx-1 transition-colors flex items-start gap-2 ${
                            isSelected ? 'bg-blue-50/40 ring-1 ring-[#185abd]/25' : ''
                          } ${trackChanges && isSelected ? 'border-l-2 border-rose-500 pl-2' : ''}`}
                        >
                          {showLineNumbers && (
                            <span className="w-5 text-right font-mono text-[9.5px] text-slate-400 select-none pt-1 shrink-0 tabular-nums">
                              {bi + 1}
                            </span>
                          )}
                          {b.list === 'bullet' && <span className="mt-[2px] text-slate-600 select-none">•</span>}
                          {b.list === 'number' && (
                            <span className="mt-[2px] text-slate-600 select-none tabular-nums text-[11px] font-medium">
                              {bi}.
                            </span>
                          )}
                          <div className="flex-1 min-w-0">
                            <textarea
                              value={b.text}
                              rows={Math.max(1, Math.ceil(b.text.length / 82))}
                              onChange={(e) => {
                                updateBlockTextSilent(b.id, e.target.value);
                                setGhostDismissedFor(null);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Tab' && isSelected && ghostDismissedFor !== b.id && !b.table) {
                                  e.preventDefault();
                                  updateBlock(b.id, { text: `${b.text}${activeGhostText}` });
                                  flashToast(`Inserted ${writerGhost.label}`);
                                } else if (e.key === 'Escape' && isSelected) {
                                  setGhostDismissedFor(b.id);
                                } else if (e.key === 'Enter' && !e.shiftKey) {
                                  e.preventDefault();
                                  insertBlockAfter({ style: 'normal', text: '', align: 'left', list: b.list });
                                }
                              }}
                              style={{ textAlign: b.align, verticalAlign: b.sub ? 'sub' : b.sup ? 'super' : undefined }}
                              className={`w-full resize-none bg-transparent outline-none overflow-hidden ${getBlockClasses(b)}`}
                            />
                            {isSelected && b.style === 'normal' && ghostDismissedFor !== b.id && (
                              <div className="mt-1 px-2.5 py-1.5 border-l-2 border-[#1d4ed8] bg-[#eff6ff] text-slate-600 flex flex-wrap items-center gap-2 text-[11.5px] leading-snug select-none">
                                <span className="inline-flex items-center gap-1 font-mono text-[9.5px] uppercase font-bold text-[#1d4ed8] shrink-0">
                                  <Sparkles className="w-3 h-3" /> {writerGhost.label} ({writerGhost.confidence}%)
                                </span>
                                <span className="italic opacity-80 flex-1 min-w-[200px]">{activeGhostText}</span>
                                <span className="flex items-center gap-1 shrink-0 font-mono text-[9.5px]">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      updateBlock(b.id, { text: `${b.text}${activeGhostText}` });
                                      flashToast(`Accepted: ${writerGhost.label}`);
                                    }}
                                    className="px-2 py-0.5 bg-[#0f2c59] text-white font-bold cursor-pointer"
                                  >
                                    Tab · Accept
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setGhostAltIdx((i) => i + 1);
                                    }}
                                    className="px-1.5 py-0.5 border border-[#0f2c59]/35 text-[#0f2c59] cursor-pointer"
                                  >
                                    Next Alt
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setGhostDismissedFor(b.id);
                                    }}
                                    className="px-1.5 py-0.5 border border-slate-300 text-slate-500 cursor-pointer"
                                  >
                                    Ignore
                                  </button>
                                </span>
                              </div>
                            )}
                          </div>
                          {blockComments.length > 0 && (
                            <button
                              onClick={() => setShowComments(true)}
                              className="shrink-0 mt-1 text-amber-600 hover:text-amber-700"
                              title={`${blockComments.length} open comment(s)`}
                            >
                              <MessageSquare className="w-3.5 h-3.5 fill-amber-100" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center justify-between text-[9.5px] text-slate-400 border-t border-slate-100 pt-2 mt-6 tabular-nums">
                  <span>{docName}</span>
                  <span>
                    Page {pageIdx + 1} of {pages.length}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </main>

        {showComments && (
          <aside className="w-64 bg-white dark:bg-[#252526] border-l border-slate-200 dark:border-slate-700 flex flex-col shrink-0">
            <div className="h-8 px-3 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between text-[11px] font-semibold">
              <span>Comments ({comments.length})</span>
              <button onClick={() => setShowComments(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="p-2.5 border-b border-slate-200 dark:border-slate-700 space-y-2">
              <textarea
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                rows={2}
                placeholder="Add a comment on selected block..."
                className="w-full text-[11.5px] p-2 rounded border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 outline-none resize-none"
              />
              <button
                onClick={addComment}
                className="w-full py-1 rounded bg-[#185abd] hover:bg-[#144b9c] text-white text-[11px] font-medium"
              >
                Post Comment
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
              {comments.map((c) => (
                <div
                  key={c.id}
                  onClick={() => setActiveBlockId(c.blockId)}
                  className={`p-2.5 rounded border text-[11px] cursor-pointer transition-colors ${
                    c.resolved
                      ? 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 opacity-70'
                      : 'bg-amber-50/40 dark:bg-slate-800 border-amber-200 dark:border-slate-600'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <div className="flex items-center gap-1.5">
                      <span className="w-5 h-5 rounded-full bg-[#185abd] text-white text-[9px] font-semibold flex items-center justify-center">
                        {c.initials}
                      </span>
                      <span className="font-semibold">{c.author}</span>
                    </div>
                    <span className="text-[9.5px] text-slate-400">{c.timestamp}</span>
                  </div>
                  <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{c.text}</p>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setComments((prev) =>
                        prev.map((item) => (item.id === c.id ? { ...item, resolved: !item.resolved } : item))
                      );
                    }}
                    className="mt-1.5 text-[10px] font-medium text-[#185abd] dark:text-blue-400 hover:underline"
                  >
                    {c.resolved ? 'Reopen thread' : 'Resolve'}
                  </button>
                </div>
              ))}
            </div>
          </aside>
        )}

        {showEditorPane && (
          <aside className="w-64 bg-white dark:bg-[#252526] border-l border-slate-200 dark:border-slate-700 flex flex-col shrink-0">
            <div className="h-8 px-3 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between text-[11px] font-semibold">
              <span>Editor Proofing ({proofingItems.length})</span>
              <button onClick={() => setShowEditorPane(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="p-3 space-y-2.5 overflow-y-auto flex-1 text-[11px]">
              {proofingItems.length === 0 ? (
                <div className="text-emerald-700 dark:text-emerald-400 font-medium">All proofing suggestions resolved.</div>
              ) : (
                proofingItems.map((p) => (
                  <div key={p.id} className="p-2.5 rounded border border-slate-200 dark:border-slate-600 space-y-1.5 bg-slate-50/70 dark:bg-slate-800/70">
                    <div className="flex justify-between font-semibold text-[#185abd] dark:text-blue-400">
                      <span>{p.kind}</span>
                      <button type="button" onClick={() => setActiveBlockId(p.blockId)} className="text-[10px] underline">Jump</button>
                    </div>
                    <div className="text-slate-500 line-through">{p.from}</div>
                    <div className="font-semibold text-emerald-700 dark:text-emerald-400">{p.to}</div>
                    <div className="text-[10px] text-slate-500">{p.note}</div>
                    <div className="flex gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          const target = blocks.find((b) => b.id === p.blockId);
                          if (target) updateBlock(p.blockId, { text: target.text.replace(p.from, p.to) });
                          setProofingItems((prev) => prev.filter((x) => x.id !== p.id));
                          flashToast('Applied Editor suggestion');
                        }}
                        className="flex-1 py-1 rounded bg-[#185abd] text-white font-medium"
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        onClick={() => setProofingItems((prev) => prev.filter((x) => x.id !== p.id))}
                        className="flex-1 py-1 rounded border border-slate-300 dark:border-slate-600"
                      >
                        Ignore
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </aside>
        )}
      </div>

      <footer className="h-6 bg-[#185abd] text-white/95 text-[10.5px] px-3 flex items-center justify-between shrink-0 tabular-nums">
        <div className="flex items-center gap-4">
          <span>
            Page {pages.findIndex((p) => p.some((b) => b.id === activeBlockId)) + 1} of {pages.length}
          </span>
          <span>{stats.words} words</span>
          <span>English (US)</span>
          <span>{paperSize} • {orientation}</span>
          {trackChanges && <span className="text-amber-200 font-medium">Track Changes: ON</span>}
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setZoom((z) => Math.max(60, z - 10))} className="hover:bg-white/15 rounded p-0.5">
            <Minus className="w-3 h-3" />
          </button>
          <input
            type="range"
            min={60}
            max={140}
            step={5}
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            className="w-20 accent-white"
          />
          <button onClick={() => setZoom((z) => Math.min(140, z + 10))} className="hover:bg-white/15 rounded p-0.5">
            <Plus className="w-3 h-3" />
          </button>
          <span className="w-9 text-right">{zoom}%</span>
        </div>
      </footer>
    </div>
  );
};
