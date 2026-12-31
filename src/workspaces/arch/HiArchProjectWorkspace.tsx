import React from 'react';
import { useProjectDocument } from '../../context/useProjectDocument';
import { archDocumentSpec } from '../../core/archDocument';
import { HiArchWorkbench } from './HiArchWorkbench';

/** Hi Arch on the real project document. */
export const HiArchProjectWorkspace: React.FC = () => {
  const doc = useProjectDocument(archDocumentSpec);

  if (!doc) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 text-center">
        <div className="max-w-md space-y-2">
          <h2 className="text-lg font-bold">Hi Arch</h2>
          <p className="text-sm opacity-70">
            Open or create a project from the project bar above to plan a real, saved layout.
          </p>
        </div>
      </div>
    );
  }

  return <HiArchWorkbench />;
};
