declare const __LD_PLATFORM__: string;

// The sandboxed renderer has no process global: the preload hands over the real one, the browser viewer falls back to
// the build host's.
export const appPlatform: string = (typeof window !== 'undefined' && window.__ldPlatform) || __LD_PLATFORM__;

// True in the browser viewer (no preload bridge): hide actions that need the desktop app.
export const isViewer: boolean = typeof window !== 'undefined' && !window.__ldIpc;

// Microsoft Store and Snap: the store updates the app, and its sandbox hides our login item from the system.
export const isStoreBuild: boolean = typeof window !== 'undefined' && Boolean(window.__ldStoreBuild);
