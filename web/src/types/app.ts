export type ThemeMode = 'light' | 'dark' | 'system';

export type ColorSchemeId = 'emerald' | 'ocean' | 'indigo' | 'terracotta' | 'rose' | 'slate' | 'custom';

export type CategoryId = 'video' | 'audio' | 'pdf' | 'converters';

export type ToolCategoryFilter = 'all' | CategoryId;

export type ToolInputMode = 'file' | 'files' | 'record-audio' | 'record-video' | 'record-screen' | 'text';

export interface ToolDef {
  id: string;
  title: string;
  shortDesc: string;
  category: CategoryId;
  icon: string;
  inputMode: ToolInputMode;
  accept: string;
  acceptedExts: string[];
  outputLabel: string;
  hint: string;
  phase: 1 | 2 | 3 | 4;
  implemented: boolean;
  keywords: string[];
  handoffIds: string[];
}

export interface ArtifactRef {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  blob: Blob;
  toolId: string;
  createdAt: number;
}

export type JobStatus = 'running' | 'completed' | 'error';

export interface JobItem {
  id: string;
  toolId: string;
  toolTitle: string;
  fileName: string;
  progress: number;
  status: JobStatus;
  message?: string;
  artifact?: ArtifactRef;
  createdAt: number;
}

export interface RecentItem {
  id: string;
  toolId: string;
  toolTitle: string;
  fileName: string;
  mimeType: string;
  size: number;
  createdAt: number;
}

export interface AppSettings {
  theme: ThemeMode;
  colorScheme: ColorSchemeId;
  customAccent: string;
  defaultAudioFormat: 'wav' | 'mp3-lite';
  defaultImageFormat: 'image/webp' | 'image/jpeg' | 'image/png';
  defaultImageQuality: number;
  autoSilenceTrim: boolean;
  favorites: string[];
}

export type MobileTab = 'tools' | 'actions' | 'search' | 'more';
