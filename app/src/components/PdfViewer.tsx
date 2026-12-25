/**
 * PdfViewer — unavailable state.
 *
 * pdfjs-dist is a prohibited reference-project dependency
 * (PDF.js / mozilla/pdf.js). It has been removed in Sprint S0.
 * The HI-owned PDF engine is planned for Sprint S6.
 */

interface Props {
  base64: string;
  fileKey?: string;
  gotoPage?: number;
  onPageChange?: (page: number, total: number) => void;
}

export function PdfViewer(_props: Props) {
  return (
    <div className="engine-unavailable">
      <strong>PDF viewer — not yet available</strong>
      <p>
        The HI-owned PDF engine is planned for Sprint S6. <code>pdfjs-dist</code>{' '}
        (PDF.js / mozilla/pdf.js) is a prohibited reference-project dependency and
        has been removed in Sprint S0.
      </p>
    </div>
  );
}
