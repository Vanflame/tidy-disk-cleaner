import {
  Archive, Download, GitBranch, Globe, HardDrive, Moon, Package, Smartphone, Trash2, Users,
  type LucideIcon,
} from 'lucide-react';

export function fmtParts(bytes: number): [string, string] {
  if (bytes >= 1e9) return [(bytes / 1e9).toFixed(bytes >= 1e11 ? 0 : 1), 'GB'];
  if (bytes >= 1e6) return [String(Math.round(bytes / 1e6)), 'MB'];
  return [String(Math.round(bytes / 1e3)), 'KB'];
}

export const fmt = (bytes: number) => fmtParts(bytes).join(' ');

export const ICONS: Record<string, LucideIcon> = {
  'temp-user': Trash2,
  'temp-win': HardDrive,
  winupdate: HardDrive,
  recycle: Trash2,
  'edge-activity': Globe,
  'edge-dumps': Globe,
  'chrome-dumps': Globe,
  'npm-cache': Package,
  'pnpm-store': Package,
  'uv-cache': Package,
  'gradle-cache': Package,
  'dot-cache': Archive,
  'win-bt': HardDrive,
  downloads: Download,
  'nst-profiles': Users,
  'android-avd': Smartphone,
  worktrees: GitBranch,
  hibernate: Moon,
};

export const SHORT: Record<string, string> = {
  'temp-user': 'Temp',
  'temp-win': 'Win Temp',
  winupdate: 'Updates',
  recycle: 'Recycle',
  'edge-activity': 'Edge DB',
  'edge-dumps': 'Dumps',
  'chrome-dumps': 'Chrome',
  'npm-cache': 'npm',
  'pnpm-store': 'pnpm',
  'uv-cache': 'uv',
  'gradle-cache': 'Gradle',
  'dot-cache': '.cache',
  'win-bt': 'Upgrade',
  downloads: 'Downloads',
  'nst-profiles': 'NST',
  'android-avd': 'AVD',
  worktrees: 'Worktrees',
  hibernate: 'Hiber',
};
