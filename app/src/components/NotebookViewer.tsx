import { useMemo } from 'react';
import { highlightCode } from '../lib/code-highlight';
import { renderMarkdown } from '../lib/markdown';
import { languageForNotebook, notebookToMarkdown, parseNotebook } from '../lib/notebook';

/** Read-only Jupyter notebook view: rendered Markdown, highlighted code and static outputs. */
export function NotebookViewer({ source }: { source: string }) {
  const result = useMemo(() => {
    try {
      return { document: parseNotebook(source), error: null as string | null };
    } catch (err) {
      return { document: null, error: err instanceof Error ? err.message : String(err) };
    }
  }, [source]);

  if (result.error || !result.document) {
    return (
      <div className="notebook-viewer">
        <div className="error-card">
          <strong>Could not read this notebook</strong>
          <p>{result.error ?? 'The notebook could not be parsed.'}</p>
        </div>
      </div>
    );
  }

  const document = result.document;

  const exportMarkdown = () => {
    const markdown = notebookToMarkdown(document);
    const blob = new Blob([markdown], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const anchor = window.document.createElement('a');
    anchor.href = url;
    anchor.download = 'notebook.md';
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="notebook-viewer">
      <div className="notebook-head">
        <span className="chip static">Notebook · {document.language} · {document.cells.length} cells</span>
        <span className="muted small-text">Read-only view · run cells in your own kernel</span>
        <button className="btn ghost small" type="button" onClick={exportMarkdown}>
          Export as Markdown
        </button>
      </div>
      {document.cells.map((cell) => (
        <section key={cell.index} className={`notebook-cell notebook-cell-${cell.kind}`}>
          {cell.kind === 'markdown' ? (
            <div
              className="notebook-markdown"
              // renderMarkdown escapes untrusted HTML before adding its own tags.
              dangerouslySetInnerHTML={{ __html: renderMarkdown(cell.source) }}
            />
          ) : (
            <>
              <div className="notebook-cell-label">
                {cell.kind === 'code' ? `Code${cell.executionCount !== null ? ` [${cell.executionCount}]` : ''}` : 'Raw cell'}
              </div>
              <pre className="notebook-code">
                <code
                  className="tok-code"
                  dangerouslySetInnerHTML={{
                    __html: highlightCode(cell.source, cell.kind === 'code' ? languageForNotebook(document.language) : 'plaintext'),
                  }}
                />
              </pre>
            </>
          )}
          {cell.outputs.length > 0 && (
            <div className="notebook-outputs">
              {cell.outputs.map((output, index) => (
                <div key={index} className={`notebook-output notebook-output-${output.kind}`}>
                  {output.kind === 'image' && output.image ? (
                    <img
                      alt="Cell output"
                      src={`data:${output.image.mime};base64,${output.image.base64}`}
                    />
                  ) : output.kind === 'html' && output.html ? (
                    // Untrusted notebook HTML never enters the HI document. A sandboxed
                    // iframe with no allow-scripts and an opaque origin cannot run script,
                    // read HI storage or reach the Tauri IPC bridge.
                    <iframe
                      className="notebook-html-frame"
                      title="Notebook HTML output"
                      sandbox=""
                      referrerPolicy="no-referrer"
                      srcDoc={output.html}
                    />
                  ) : (
                    <pre>{output.text ?? ''}</pre>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      ))}
    </div>
  );
}
