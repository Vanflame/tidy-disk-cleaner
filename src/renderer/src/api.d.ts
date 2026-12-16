export interface CategoryMeta {
  id: string;
  name: string;
  review: boolean;
  mode: string;
}

export interface FileItem {
  path: string;
  size: number;
  mtime: number;
}

export interface ScanResult {
  bytes: number;
  items: FileItem[];
}

export interface CleanResult {
  freed: number;
  error: string | null;
}

export interface CleanerSettings {
  scheduleEnabled: boolean;
  scheduleTime: string;
  notifications: boolean;
  floatingButton: boolean;
  floatEdge: 'left' | 'right' | 'top' | 'bottom' | 'floating';
}

declare global {
  interface Window {
    cleaner: {
      driveInfo: () => Promise<{ total: number; free: number }>;
      listCategories: () => Promise<CategoryMeta[]>;
      scanCategory: (id: string) => Promise<ScanResult>;
      scanAll: () => Promise<Record<string, ScanResult>>;
      cleanCategory: (id: string, onlyPaths?: string[]) => Promise<CleanResult>;
      revealPath: (p: string) => Promise<boolean>;
      revealCategory: (id: string) => Promise<boolean>;
      onScanProgress: (cb: (d: { id: string; result: ScanResult }) => void) => () => void;
      getVersion: () => Promise<string>;
      getSettings: () => Promise<CleanerSettings>;
      setSettings: (patch: Partial<CleanerSettings>) => Promise<CleanerSettings>;
      quickClean: () => Promise<{ freed: number }>;
      pro?: {
        invoke: <T = unknown>(name: string, payload?: unknown) => Promise<T>;
        on: (cb: (data: any) => void) => () => void;
      };
      onQuickCleanDone: (cb: (freed: number) => void) => () => void;
    };
  }
}

export {};
