export {};

declare global {
  interface Window {
    /** Present only when running inside the HI desktop shell. */
    hi?: {
      appInfo: () => Promise<{
        name: string;
        version: string;
        platform: string;
        electron: string;
      }>;
      isDesktop: true;
    };
  }
}
