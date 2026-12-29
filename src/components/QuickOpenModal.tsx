import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Code2,
  PenTool,
  Layers,
  Building2,
  Compass,
  Calculator,
  Box,
  FileText,
  Table2,
  Presentation,
  Stethoscope,
  X,
  ArrowRight,
  ExternalLink,
} from 'lucide-react';
import { APP_MODULES, RECENT_FILES, type AppModuleId } from '../types/workspace';
import { DOMAIN_LABELS, SOFTWARE_DIRECTORY } from '../data/softwareDirectory';

interface QuickOpenModalProps {
  open: boolean;
  onClose: () => void;
  onOpenApp: (appId: AppModuleId, fileName?: string) => void;
}

const APP_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  code: Code2,
  vector: PenTool,
  raster: Layers,
  arch: Building2,
  cad: Compass,
  struct: Calculator,
  render: Box,
  writer: FileText,
  sheets: Table2,
  slides: Presentation,
  clinical: Stethoscope,
};

export const QuickOpenModal: React.FC<QuickOpenModalProps> = ({
  open,
  onClose,
  onOpenApp,
}) => {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    const timer = setTimeout(() => inputRef.current?.focus(), 20);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  const q = query.trim().toLowerCase();

  const filteredModules = useMemo(() => {
    if (!q) return APP_MODULES;
    return APP_MODULES.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q) ||
        m.fileExt.toLowerCase().includes(q),
    );
  }, [q]);

  const filteredFiles = useMemo(() => {
    if (!q) return RECENT_FILES.slice(0, 4);
    return RECENT_FILES.filter(
      (f) =>
        f.name.toLowerCase().includes(q) ||
        f.suiteLabel.toLowerCase().includes(q) ||
        f.owner.toLowerCase().includes(q),
    ).slice(0, 6);
  }, [q]);

  const filteredDirectory = useMemo(() => {
    if (!q) return [];
    return SOFTWARE_DIRECTORY.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.role.toLowerCase().includes(q),
    ).slice(0, 6);
  }, [q]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-[#020612]/70 backdrop-blur-sm pt-20 px-4"
      role="dialog"
      aria-modal="true"
      aria-label="Quick open applications, files, and directory tools"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-[#f3f6fb] dark:bg-[#0a101d] border border-[#1d4ed8]/60 dark:border-[#38bdf8]/40 hi-frame-shadow overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-5 py-3.5 bg-white dark:bg-[#060b16] border-b border-[#c9d5e6] dark:border-[#1b2a47]">
          <Search className="h-4 w-4 text-[#1d4ed8] dark:text-[#38bdf8] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to workbench, recent file, or 159-tool software directory..."
            aria-label="Search applications and files"
            className="w-full bg-transparent text-[13px] font-medium text-[#081224] dark:text-[#edf2fa] placeholder:text-[#465a78] dark:placeholder:text-[#8ea4c6] focus:outline-none"
          />
          <kbd className="hidden sm:inline font-mono text-[10px] px-1.5 py-0.5 border border-[#c9d5e6] dark:border-[#1b2a47] text-[#465a78] dark:text-[#8ea4c6]">
            ESC
          </kbd>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick open"
            className="p-1 text-[#465a78] hover:text-[#081224] dark:hover:text-[#edf2fa]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[460px] overflow-y-auto divide-y divide-[#c9d5e6] dark:divide-[#1b2a47]">
          {filteredModules.length > 0 && (
            <div className="p-2">
              <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-[#465a78] dark:text-[#8ea4c6]">
                Workbenches ({filteredModules.length})
              </div>
              {filteredModules.map((mod) => {
                const Icon = APP_ICONS[mod.id] || Code2;
                return (
                  <button
                    key={mod.id}
                    type="button"
                    onClick={() => {
                      onOpenApp(mod.id);
                      onClose();
                    }}
                    className="w-full flex items-center justify-between gap-3 px-3 py-2.5 text-left hover:bg-[#e6edf7] dark:hover:bg-[#0f182b] transition-colors group cursor-pointer"
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <span className="inline-flex h-8 w-8 items-center justify-center bg-white dark:bg-[#060b16] border border-[#c9d5e6] dark:border-[#1b2a47] text-[#1d4ed8] dark:text-[#38bdf8] shrink-0">
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-[13px] font-bold text-[#081224] dark:text-[#edf2fa] truncate">
                          {mod.name}
                          <span className="ml-2 font-mono text-[10.5px] font-normal text-[#465a78] dark:text-[#8ea4c6]">
                            {mod.fileExt}
                          </span>
                        </span>
                        <span className="block text-[11.5px] text-[#465a78] dark:text-[#8ea4c6] truncate">
                          {mod.category}
                        </span>
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#1d4ed8] dark:text-[#38bdf8] opacity-70 group-hover:opacity-100 shrink-0">
                      Open <ArrowRight className="h-3 w-3" />
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {filteredDirectory.length > 0 && (
            <div className="p-2">
              <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-[#465a78] dark:text-[#8ea4c6]">
                Directory Tools ({filteredDirectory.length})
              </div>
              {filteredDirectory.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-[#e6edf7] dark:hover:bg-[#0f182b] transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => {
                      onOpenApp(item.targetApp);
                      onClose();
                    }}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <span className="block text-[12.5px] font-bold text-[#081224] dark:text-[#edf2fa] truncate">
                      {item.name}
                    </span>
                    <span className="block text-[11px] text-[#465a78] dark:text-[#8ea4c6] truncate">
                      {DOMAIN_LABELS[item.domain]} · {item.category} · {item.role}
                    </span>
                  </button>
                  <a
                    href={item.officialUrl}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`Open ${item.name} official site`}
                    className="p-1.5 text-[#465a78] hover:text-[#1d4ed8] dark:hover:text-[#38bdf8] shrink-0"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              ))}
            </div>
          )}

          {filteredFiles.length > 0 && (
            <div className="p-2">
              <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-[#465a78] dark:text-[#8ea4c6]">
                Recent Files ({filteredFiles.length})
              </div>
              {filteredFiles.map((file) => (
                <button
                  key={file.id}
                  type="button"
                  onClick={() => {
                    onOpenApp(file.appId, file.name);
                    onClose();
                  }}
                  className="w-full flex items-center justify-between gap-3 px-3 py-2 text-left hover:bg-[#e6edf7] dark:hover:bg-[#0f182b] transition-colors cursor-pointer"
                >
                  <span className="min-w-0">
                    <span className="block text-[12.5px] font-mono font-medium text-[#081224] dark:text-[#edf2fa] truncate">
                      {file.name}
                    </span>
                    <span className="block text-[11px] text-[#465a78] dark:text-[#8ea4c6]">
                      {file.suiteLabel} · {file.owner} · {file.modified}
                    </span>
                  </span>
                  <span className="text-[11px] font-mono text-[#465a78] dark:text-[#8ea4c6] tabular-nums shrink-0">
                    {file.size}
                  </span>
                </button>
              ))}
            </div>
          )}

          {filteredModules.length === 0 &&
            filteredFiles.length === 0 &&
            filteredDirectory.length === 0 && (
              <div className="px-5 py-10 text-center text-[13px] text-[#465a78] dark:text-[#8ea4c6]">
                No matching workbenches, directory tools, or files found.
              </div>
            )}
        </div>
      </div>
    </div>
  );
};
