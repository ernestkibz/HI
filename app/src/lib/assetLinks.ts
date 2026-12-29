import type { FileEntry } from './types';

/** A versioned reference to an image that stays in the Design workspace. */
export interface LinkedImageRef {
  workspace: 'design';
  id: string;
  path: string;
  version: string;
}

export function assetVersion(entry: Pick<FileEntry, 'modified' | 'size'>): string {
  return `${Math.round(entry.modified)}:${entry.size}`;
}

export function linkImageAsset(entry: Pick<FileEntry, 'path' | 'modified' | 'size'>): LinkedImageRef {
  return {
    workspace: 'design',
    id: entry.path,
    path: entry.path,
    version: assetVersion(entry),
  };
}

export function linkedAssetStale(
  ref: LinkedImageRef,
  entry: Pick<FileEntry, 'modified' | 'size'> | undefined,
): boolean {
  return !entry || ref.version !== assetVersion(entry);
}

export function assetBasename(path: string): string {
  return path.split('/').pop() || path;
}
