/**
 * HI desktop shell — preload bridge.
 *
 * Exposes a tiny, explicit surface to the renderer. No Node APIs, no
 * arbitrary IPC. Channel names live here, not in page code.
 */

import { contextBridge, ipcRenderer } from 'electron';

interface HiAppInfo {
  name: string;
  version: string;
  platform: string;
  electron: string;
}

contextBridge.exposeInMainWorld('hi', {
  appInfo: (): Promise<HiAppInfo> => ipcRenderer.invoke('hi:app-info'),
  isDesktop: true as const,
});
