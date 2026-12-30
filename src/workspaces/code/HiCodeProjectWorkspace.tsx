import React, { useState } from 'react';
import { useProjectDocument } from '../../context/useProjectDocument';
import {
  CODE_LANGUAGES,
  codeDocumentSpec,
  type CodeLanguage,
} from '../../core/codeDocument';

/** Hi Code on the real project document: one source file, saved and undoable. */
export const HiCodeProjectWorkspace: React.FC = () => {
  const doc = useProjectDocument(codeDocumentSpec);
  const [contentDraft, setContentDraft] = useState<string | null>(null);
  const [fileNameDraft, setFileNameDraft] = useState<string | null>(null);

  if (!doc) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 text-center">
        <div className="max-w-md space-y-2">
          <h2 className="text-lg font-bold">Hi Code</h2>
          <p className="text-sm opacity-70">
            Open or create a project from the project bar above to edit a real, saved source file.
          </p>
        </div>
      </div>
    );
  }

  const commitContent = async () => {
    if (contentDraft === null || contentDraft === doc.state.content) return;
    await doc.execute('code.setContent', { content: contentDraft });
    setContentDraft(null);
  };

  const lines = (contentDraft ?? doc.state.content).split('\n');

  const exportFile = () => {
    const blob = new Blob([doc.state.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = doc.state.fileName || 'source.txt';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="flex items-center gap-2 px-3 py-2 border-b border-[#c9d5e6] dark:border-[#1b2a47] text-xs">
        {fileNameDraft === null ? (
          <button
            type="button"
            className="font-bold text-sm hover:underline"
            onClick={() => setFileNameDraft(doc.state.fileName)}
            title="Rename file"
          >
            {doc.state.fileName}
          </button>
        ) : (
          <input
            autoFocus
            value={fileNameDraft}
            onChange={(event) => setFileNameDraft(event.target.value)}
            onBlur={() => setFileNameDraft(null)}
            onKeyDown={async (event) => {
              if (event.key === 'Enter') {
                await doc.execute('code.rename', { fileName: fileNameDraft });
                setFileNameDraft(null);
              }
              if (event.key === 'Escape') setFileNameDraft(null);
            }}
            className="px-1 py-0.5 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent text-sm font-bold"
          />
        )}
        <select
          value={doc.state.language}
          onChange={(event) =>
            void doc.execute('code.setLanguage', { language: event.target.value as CodeLanguage })
          }
          aria-label="Language"
          className="px-1 py-0.5 border border-[#c9d5e6] dark:border-[#1b2a47] bg-transparent text-xs"
        >
          {CODE_LANGUAGES.map((language) => (
            <option key={language} value={language}>
              {language}
            </option>
          ))}
        </select>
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
          onClick={() => void commitContent()}
          disabled={contentDraft === null}
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47] disabled:opacity-40"
        >
          Save edit
        </button>
        <button
          type="button"
          onClick={exportFile}
          className="px-2 py-1 border border-[#c9d5e6] dark:border-[#1b2a47]"
        >
          Export file
        </button>
        <span className="ml-auto opacity-60">rev {doc.revision}</span>
        {doc.error && <span className="text-red-500">{doc.error}</span>}
      </div>

      <div className="flex-1 min-h-0 overflow-auto font-mono text-[13px]">
        <div className="flex min-h-full">
          <div className="select-none px-2 py-3 text-right opacity-30 border-r border-[#c9d5e6] dark:border-[#1b2a47] leading-6">
            {lines.map((_, index) => (
              <div key={index}>{index + 1}</div>
            ))}
          </div>
          <textarea
            rows={lines.length}
            value={contentDraft ?? doc.state.content}
          onChange={(event) => setContentDraft(event.target.value)}
          onBlur={() => void commitContent()}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
              event.preventDefault();
              void commitContent();
            }
            if (event.key === 'Tab') {
              event.preventDefault();
              const target = event.currentTarget;
              const start = target.selectionStart;
              const end = target.selectionEnd;
              const next = `${target.value.slice(0, start)}  ${target.value.slice(end)}`;
              setContentDraft(next);
              requestAnimationFrame(() => {
                target.selectionStart = target.selectionEnd = start + 2;
              });
            }
          }}
          spellCheck={false}
          className="flex-1 resize-none bg-transparent outline-none p-3 leading-6 whitespace-pre"
        />
        </div>
      </div>
    </div>
  );
};
