import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Clock,
  Download,
  Grid2x2,
  Home,
  Laptop,
  Moon,
  Plus,
  Search,
  Settings,
  Star,
  Sun,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import {
  ACTION_MATRIX,
  CATEGORIES,
  POPULAR_STARTS,
  TOOL_MAP,
  TOOLS,
  matchToolsForFile,
} from './registry/tools';
import type {
  AppSettings,
  ArtifactRef,
  JobItem,
  RecentItem,
  ThemeMode,
  ToolCategoryFilter,
  ToolDef,
} from './types/app';
import {
  addRecent,
  clearRecents,
  listRecents,
  loadSettings,
  saveSettings,
} from './engines/storage/db';
import { downloadBlob, formatBytes, uid } from './engines/utils';
import { ToolIcon } from './components/ToolIcon';
import { ToolDrawer } from './components/ToolDrawer';
import { COLOR_PRESETS, applyThemePalette } from './theme/palettes';

function BrandMark() {
  return (
    <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-soft" aria-hidden="true">
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none">
        <circle cx="8" cy="8.5" r="3" fill="rgb(var(--accent))" />
        <circle cx="16" cy="8.5" r="3" fill="rgb(var(--accent) / 0.55)" />
        <circle cx="12" cy="15.5" r="3" fill="rgb(var(--accent) / 0.8)" />
      </svg>
    </span>
  );
}

export default function App() {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [activeCategory, setActiveCategory] = useState<ToolCategoryFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [stagedFiles, setStagedFiles] = useState<File[]>([]);
  const [selectedTool, setSelectedTool] = useState<ToolDef | null>(null);
  const [drawerFiles, setDrawerFiles] = useState<File[]>([]);
  const [recents, setRecents] = useState<RecentItem[]>([]);
  const [jobs, setJobs] = useState<JobItem[]>([]);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  // Mobile sheet modals
  const [searchSheetOpen, setSearchSheetOpen] = useState(false);
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
  const [actionsSheetOpen, setActionsSheetOpen] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const quickFileInputRef = useRef<HTMLInputElement>(null);
  const heroFileInputRef = useRef<HTMLInputElement>(null);
  const [heroDragging, setHeroDragging] = useState(false);

  // Sync theme mode & derived color scheme palette to <html>
  useEffect(() => {
    const apply = (mode: ThemeMode) => {
      const dark =
        mode === 'dark' ||
        (mode === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
      document.documentElement.classList.toggle('dark', dark);
      applyThemePalette(settings.colorScheme, settings.customAccent, dark);
    };
    apply(settings.theme);
    saveSettings(settings);

    if (settings.theme === 'system') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      const onChange = () => apply('system');
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
  }, [settings]);

  // Online/offline indicator
  useEffect(() => {
    const up = () => setIsOnline(true);
    const down = () => setIsOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);

  // Load recents from IndexedDB
  useEffect(() => {
    void listRecents(12).then(setRecents);
  }, []);

  // Keyboard shortcuts: Escape closes sheets, "/" focuses search
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (searchSheetOpen) {
          setSearchSheetOpen(false);
          return;
        }
        if (actionsSheetOpen) {
          setActionsSheetOpen(false);
          return;
        }
        if (moreSheetOpen) {
          setMoreSheetOpen(false);
          return;
        }
      }

      const active = document.activeElement as HTMLElement | null;
      if (
        e.key === '/' &&
        active?.tagName !== 'INPUT' &&
        active?.tagName !== 'TEXTAREA' &&
        !active?.isContentEditable &&
        !selectedTool &&
        !searchSheetOpen &&
        !actionsSheetOpen &&
        !moreSheetOpen
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedTool, searchSheetOpen, actionsSheetOpen, moreSheetOpen]);

  const openTool = (tool: ToolDef, files: File[] = []) => {
    setDrawerFiles(files.length > 0 ? files : stagedFiles);
    setSelectedTool(tool);
    setSearchSheetOpen(false);
    setActionsSheetOpen(false);
    setMoreSheetOpen(false);
  };

  const handleToggleFavorite = (toolId: string) => {
    setSettings((prev) => {
      const exists = prev.favorites.includes(toolId);
      return {
        ...prev,
        favorites: exists ? prev.favorites.filter((id) => id !== toolId) : [...prev.favorites, toolId],
      };
    });
  };

  const handleToolComplete = (artifact: ArtifactRef, tool: ToolDef) => {
    const job: JobItem = {
      id: uid('job'),
      toolId: tool.id,
      toolTitle: tool.title,
      fileName: artifact.name,
      progress: 100,
      status: 'completed',
      artifact,
      createdAt: Date.now(),
    };
    setJobs((prev) => [job, ...prev].slice(0, 6));

    const recent: RecentItem = {
      id: artifact.id,
      toolId: tool.id,
      toolTitle: tool.title,
      fileName: artifact.name,
      mimeType: artifact.mimeType,
      size: artifact.size,
      createdAt: artifact.createdAt,
    };
    void addRecent(recent).then(() => listRecents(12).then(setRecents));
  };

  const handleHandoff = (nextToolId: string, artifact: ArtifactRef) => {
    const nextTool = TOOL_MAP.get(nextToolId);
    if (!nextTool) return;
    const file = new File([artifact.blob], artifact.name, { type: artifact.mimeType });
    setDrawerFiles([file]);
    setSelectedTool(nextTool);
  };

  const handleStageFiles = (files: File[]) => {
    if (files.length === 0) return;
    setStagedFiles(files);
    const libraryEl = document.getElementById('smart-matches');
    libraryEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const smartMatches = useMemo(
    () => (stagedFiles.length > 0 ? matchToolsForFile(stagedFiles[0]) : []),
    [stagedFiles]
  );

  const favoriteTools = useMemo(
    () =>
      settings.favorites
        .map((id) => TOOL_MAP.get(id))
        .filter((t): t is ToolDef => Boolean(t)),
    [settings.favorites]
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredTools = useMemo(() => {
    return TOOLS.filter((tool) => {
      if (activeCategory !== 'all' && tool.category !== activeCategory) return false;
      if (!normalizedQuery) return true;
      return (
        tool.title.toLowerCase().includes(normalizedQuery) ||
        tool.shortDesc.toLowerCase().includes(normalizedQuery) ||
        tool.category.toLowerCase().includes(normalizedQuery) ||
        tool.keywords.some((k) => k.includes(normalizedQuery))
      );
    });
  }, [activeCategory, normalizedQuery]);

  const liveCount = useMemo(() => TOOLS.filter((t) => t.implemented).length, []);
  const latestJob = jobs[0];

  const renderToolTile = (tool: ToolDef) => (
    <button
      key={tool.id}
      type="button"
      onClick={() => openTool(tool)}
      className="tile group w-full"
    >
      <span className="ico">
        <ToolIcon name={tool.icon} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="truncate text-[0.925rem] font-semibold text-ink">
            {tool.title}
          </span>
          {!tool.implemented && (
            <span className="shrink-0 rounded-full border border-line bg-raise px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted">
              P{tool.phase}
            </span>
          )}
        </span>
        <span className="mt-0.5 block truncate text-[0.8rem] text-muted">
          {tool.shortDesc}
        </span>
      </span>
      <ArrowUpRight className="go h-4 w-4" />
    </button>
  );

  const ThemeSegmented = () => (
    <div className="grid grid-cols-3 gap-1 rounded-xl border border-line bg-bg p-1">
      {([
        { id: 'light', label: 'Light', icon: Sun },
        { id: 'dark', label: 'Dark', icon: Moon },
        { id: 'system', label: 'Auto', icon: Laptop },
      ] as const).map((opt) => {
        const Icon = opt.icon;
        const active = settings.theme === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => setSettings((s) => ({ ...s, theme: opt.id }))}
            className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-medium transition-colors ${
              active
                ? 'bg-surface text-accent shadow-sm'
                : 'text-muted hover:text-ink'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {opt.label}
          </button>
        );
      })}
    </div>
  );

  const ColorSchemePicker = () => (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-ink">Color scheme</span>
        <span className="font-mono text-[10px] uppercase tracking-wider text-muted">
          {settings.colorScheme === 'custom'
            ? settings.customAccent
            : COLOR_PRESETS.find((p) => p.id === settings.colorScheme)?.label ?? 'Sage'}
        </span>
      </div>
      <div className="grid grid-cols-4 gap-2">
        {COLOR_PRESETS.map((preset) => {
          const active = settings.colorScheme === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => setSettings((s) => ({ ...s, colorScheme: preset.id }))}
              className={`flex flex-col items-center gap-1.5 rounded-xl border px-1.5 py-2 text-[11px] font-medium transition-colors ${
                active
                  ? 'border-accent bg-soft text-accent'
                  : 'border-line bg-bg/60 text-muted hover:border-accent/40 hover:text-ink'
              }`}
            >
              <span
                className={`h-5 w-5 rounded-full border border-black/10 ${
                  active ? 'ring-2 ring-accent ring-offset-2 ring-offset-surface' : ''
                }`}
                style={{ backgroundColor: preset.swatch }}
              />
              <span className="truncate">{preset.label}</span>
            </button>
          );
        })}
        <label
          className={`flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border px-1.5 py-2 text-[11px] font-medium transition-colors ${
            settings.colorScheme === 'custom'
              ? 'border-accent bg-soft text-accent'
              : 'border-line bg-bg/60 text-muted hover:border-accent/40 hover:text-ink'
          }`}
        >
          <input
            type="color"
            value={settings.customAccent}
            aria-label="Pick custom base color"
            onChange={(e) =>
              setSettings((s) => ({
                ...s,
                colorScheme: 'custom',
                customAccent: e.target.value,
              }))
            }
            className="sr-only"
          />
          <span
            className={`h-5 w-5 rounded-full border border-black/10 ${
              settings.colorScheme === 'custom'
                ? 'ring-2 ring-accent ring-offset-2 ring-offset-surface'
                : ''
            }`}
            style={{
              background:
                settings.colorScheme === 'custom'
                  ? settings.customAccent
                  : 'conic-gradient(#ef4444, #f59e0b, #10b981, #3b82f6, #8b5cf6, #ef4444)',
            }}
          />
          <span>Custom</span>
        </label>
      </div>
      <p className="text-[11px] text-muted">
        Backgrounds, borders, pills, and highlights automatically adapt to your base color.
      </p>
    </div>
  );

  const ActionMatrixTable = ({ compact = false }: { compact?: boolean }) => (
    <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
      <table className="w-full min-w-[320px] text-left text-sm">
        <thead>
          <tr className="border-b border-line text-xs uppercase tracking-wider text-muted">
            <th className={compact ? 'px-3 py-2.5 font-medium' : 'px-4 py-3 font-medium'}>Action</th>
            <th className={compact ? 'px-2 py-2.5 font-medium' : 'px-4 py-3 font-medium'}>Video</th>
            <th className={compact ? 'px-2 py-2.5 font-medium' : 'px-4 py-3 font-medium'}>Audio</th>
            <th className={compact ? 'px-2 py-2.5 font-medium' : 'px-4 py-3 font-medium'}>PDF</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {ACTION_MATRIX.map((row) => (
            <tr key={row.action}>
              <td className={`${compact ? 'px-3 py-2' : 'px-4 py-3'} font-semibold text-ink`}>
                {row.action}
              </td>
              {(['video', 'audio', 'pdf'] as const).map((col) => {
                const toolId = row[col];
                const t = toolId ? TOOL_MAP.get(toolId) : null;
                return (
                  <td key={col} className={compact ? 'px-2 py-2' : 'px-4 py-2.5'}>
                    {t ? (
                      <button
                        type="button"
                        onClick={() => openTool(t)}
                        className="cell inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-ink"
                      >
                        <ToolIcon name={t.icon} className="h-3.5 w-3.5 text-accent" />
                        <span className="whitespace-nowrap">{t.title}</span>
                      </button>
                    ) : (
                      <span className="text-muted" aria-label="Not available">—</span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="min-h-screen bg-bg text-ink">
      {/* Hidden quick-pick file input for mobile center "+ File" button */}
      <input
        ref={quickFileInputRef}
        type="file"
        multiple
        className="sr-only"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            handleStageFiles(Array.from(e.target.files));
            e.target.value = '';
          }
        }}
      />

      {/* ── DESKTOP FIXED LEFT SIDEBAR (Design 2) ─────────────────────────── */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-line bg-surface lg:flex">
        <div className="flex items-center gap-2.5 px-5 py-5">
          <BrandMark />
          <div className="leading-tight">
            <span className="text-lg font-extrabold tracking-tight text-ink">
              Calm<span className="text-accent">Tools</span>
            </span>
            <p className="font-mono text-[10px] text-muted">{liveCount}/51 live offline</p>
          </div>
        </div>

        <nav aria-label="Tool categories" className="flex-1 space-y-1 overflow-y-auto px-3 py-2">
          <button
            type="button"
            onClick={() => {
              setActiveCategory('all');
              document.getElementById('library')?.scrollIntoView({ behavior: 'smooth' });
            }}
            className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-sm transition-colors ${
              activeCategory === 'all'
                ? 'bg-soft font-semibold text-accent'
                : 'text-muted hover:bg-raise hover:text-ink'
            }`}
          >
            <span>All tools</span>
            <span className="font-mono text-xs opacity-75">{TOOLS.length}</span>
          </button>

          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => {
                setActiveCategory(cat.id);
                document.getElementById('library')?.scrollIntoView({ behavior: 'smooth' });
              }}
              className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-sm transition-colors ${
                activeCategory === cat.id
                  ? 'bg-soft font-semibold text-accent'
                  : 'text-muted hover:bg-raise hover:text-ink'
              }`}
            >
              <span>{cat.label}</span>
              <span className="font-mono text-xs opacity-75">{cat.count}</span>
            </button>
          ))}

          <div className="my-4 border-t border-line" />
          <p className="px-3 pb-1 font-mono text-[10px] uppercase tracking-wider text-muted">
            Workspace
          </p>
          <a
            href="#workflow"
            className="block rounded-xl px-3 py-2 text-sm text-muted hover:bg-raise hover:text-ink"
          >
            How it works
          </a>
          <a
            href="#actions"
            className="block rounded-xl px-3 py-2 text-sm text-muted hover:bg-raise hover:text-ink"
          >
            Browse by action
          </a>
          <button
            type="button"
            onClick={() => setMoreSheetOpen(true)}
            className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-sm text-muted hover:bg-raise hover:text-ink"
          >
            <span>Queue & Settings</span>
            {jobs.length > 0 && (
              <span className="rounded-full bg-soft px-2 py-0.5 font-mono text-[10px] font-semibold text-accent">
                {jobs.length}
              </span>
            )}
          </button>
        </nav>

        <div className="space-y-3 border-t border-line p-4">
          <div className="flex items-center gap-2 rounded-lg bg-bg px-2.5 py-1.5 text-[11px] font-medium text-muted">
            <span className="h-2 w-2 rounded-full bg-accent" />
            {isOnline ? 'Ready offline (local engine)' : 'Offline mode active'}
          </div>
          <ThemeSegmented />
        </div>
      </aside>

      {/* ── MOBILE STICKY TOP BAR (< lg) ──────────────────────────────────── */}
      <header className="sticky top-0 z-30 flex h-14 w-full max-w-full items-center justify-between overflow-x-clip border-b border-line bg-surface/95 px-4 backdrop-blur lg:hidden">
        <div className="flex items-center gap-2">
          <BrandMark />
          <span className="text-base font-extrabold tracking-tight text-ink">
            Calm<span className="text-accent">Tools</span>
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-bg px-2.5 py-1 font-mono text-[10px] text-muted">
            {isOnline ? (
              <span className="h-1.5 w-1.5 rounded-full bg-accent" />
            ) : (
              <WifiOff className="h-3 w-3 text-accent" />
            )}
            {isOnline ? 'Ready' : 'Offline'}
          </span>
          <button
            type="button"
            onClick={() => setMoreSheetOpen(true)}
            aria-label="Open theme and settings"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-bg text-ink"
          >
            {settings.theme === 'dark' ? (
              <Moon className="h-4 w-4" />
            ) : settings.theme === 'light' ? (
              <Sun className="h-4 w-4" />
            ) : (
              <Settings className="h-4 w-4" />
            )}
          </button>
        </div>
      </header>

      {/* ── MAIN CONTENT ──────────────────────────────────────────────────── */}
      <main id="main" className="min-w-0 max-w-full overflow-x-clip pb-28 lg:pb-12 lg:pl-60">
        {/* Hero */}
        <section className="glow border-b border-line px-4 pb-10 pt-8 sm:px-8 sm:pt-12">
          <div className="mx-auto max-w-6xl">
            <h1 className="max-w-3xl text-3xl font-extrabold tracking-tight text-ink sm:text-5xl lg:text-6xl">
              Every file job.{' '}
              <span className="text-accent">One calm workspace.</span>
            </h1>
            <p className="mt-4 max-w-2xl text-sm text-muted sm:text-base">
              Personal offline-first suite for video, audio, PDF and file conversion.
              No ads, no uploads, no daily limits.
            </p>

            {/* Unified Search + Dropzone Bar (Design 2) */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setHeroDragging(true);
              }}
              onDragLeave={() => setHeroDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setHeroDragging(false);
                if (e.dataTransfer.files.length > 0) {
                  handleStageFiles(Array.from(e.dataTransfer.files));
                }
              }}
              className={`mt-7 max-w-3xl rounded-2xl border p-2 transition-colors ${
                heroDragging
                  ? 'border-accent bg-soft/60'
                  : 'border-line bg-surface'
              }`}
            >
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <div className="relative flex flex-1 items-center">
                  <Search className="pointer-events-none absolute left-3 h-4 w-4 text-muted" />
                  <input
                    ref={searchInputRef}
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder='What do you want to do? Try "trim audio"'
                    className="h-12 w-full rounded-xl bg-transparent pl-9 pr-10 text-sm text-ink placeholder:text-muted focus:outline-none"
                  />
                  <kbd className="pointer-events-none absolute right-3 hidden rounded-md border border-line bg-bg px-1.5 py-0.5 font-mono text-[10px] text-muted sm:inline-block">
                    /
                  </kbd>
                </div>

                <label className="inline-flex h-12 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-accent px-5 text-sm font-semibold text-on transition-opacity hover:opacity-95">
                  <input
                    ref={heroFileInputRef}
                    type="file"
                    multiple
                    className="sr-only"
                    onChange={(e) => {
                      if (e.target.files && e.target.files.length > 0) {
                        handleStageFiles(Array.from(e.target.files));
                        e.target.value = '';
                      }
                    }}
                  />
                  Choose a file
                </label>
              </div>
              <p className="px-2 pt-2 text-xs text-muted">
                {stagedFiles.length > 0
                  ? `Selected ${stagedFiles[0].name}${stagedFiles.length > 1 ? ` (+${stagedFiles.length - 1} more)` : ''} — showing compatible tools below.`
                  : 'Or drop any file here to automatically see what you can do with it.'}
              </p>
            </div>

            {/* Smart File-First Routing Banner */}
            {stagedFiles.length > 0 && (
              <div
                id="smart-matches"
                className="mt-4 max-w-3xl rounded-2xl border border-accent/40 bg-soft/60 p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="min-w-0 break-all text-xs font-semibold text-ink">
                    Compatible tools for{' '}
                    <span className="font-mono text-accent">{stagedFiles[0].name}</span>
                  </p>
                  <button
                    type="button"
                    onClick={() => setStagedFiles([])}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-muted hover:text-ink"
                  >
                    <X className="h-3.5 w-3.5" /> Clear
                  </button>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {smartMatches.slice(0, 8).map((tool) => (
                    <button
                      key={tool.id}
                      type="button"
                      onClick={() => openTool(tool, stagedFiles)}
                      className="cell inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-ink"
                    >
                      <ToolIcon name={tool.icon} className="h-3.5 w-3.5 text-accent" />
                      {tool.title}
                      {!tool.implemented && (
                        <span className="font-mono text-[10px] text-muted">P{tool.phase}</span>
                      )}
                    </button>
                  ))}
                  {smartMatches.length === 0 && (
                    <span className="text-xs text-muted">
                      No specialized match — you can still pack it in Archive Converter.
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Popular starts */}
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <span className="mr-1 text-xs font-medium text-muted">Popular starts</span>
              {POPULAR_STARTS.map((id) => {
                const t = TOOL_MAP.get(id);
                if (!t) return null;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => openTool(t)}
                    className="cell inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-ink"
                  >
                    <ToolIcon name={t.icon} className="h-3.5 w-3.5 text-accent" />
                    {t.title}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Sticky Filter Bar (Design 2) */}
        <div
          id="library"
          className="sticky top-14 z-20 border-b border-line bg-bg/90 backdrop-blur lg:top-0"
        >
          <div className="scrollx mx-auto flex max-w-6xl items-center gap-2 px-4 py-3 sm:px-8">
            <button
              type="button"
              onClick={() => setActiveCategory('all')}
              className={`h-10 shrink-0 rounded-full border px-4 text-xs font-semibold transition-colors ${
                activeCategory === 'all'
                  ? 'border-accent bg-accent text-on'
                  : 'border-line bg-surface text-ink hover:border-accent/50'
              }`}
            >
              All tools · {TOOLS.length}
            </button>
            {CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategory(cat.id)}
                className={`h-10 shrink-0 rounded-full border px-4 text-xs font-semibold transition-colors ${
                  activeCategory === cat.id
                    ? 'border-accent bg-accent text-on'
                    : 'border-line bg-surface text-ink hover:border-accent/50'
                }`}
              >
                {cat.label} · {cat.count}
              </button>
            ))}
          </div>
        </div>

        <div className="mx-auto max-w-6xl space-y-12 px-4 py-8 sm:px-8">
          {/* Pinned Favorites Row */}
          {favoriteTools.length > 0 && activeCategory === 'all' && !normalizedQuery && (
            <section id="favorites" className="space-y-3">
              <div className="flex items-center gap-2">
                <Star className="h-4 w-4 fill-accent text-accent" />
                <h2 className="text-sm font-semibold text-ink">Pinned favorites</h2>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {favoriteTools.map(renderToolTile)}
              </div>
            </section>
          )}

          {/* Categorized Tool Grids */}
          {normalizedQuery || activeCategory !== 'all' ? (
            <section className="space-y-4">
              <div className="flex items-baseline justify-between">
                <h2 className="text-xl font-semibold tracking-tight text-ink">
                  {activeCategory === 'all'
                    ? `Search results (${filteredTools.length})`
                    : CATEGORIES.find((c) => c.id === activeCategory)?.label}
                </h2>
                {normalizedQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="text-xs font-medium text-accent hover:underline"
                  >
                    Clear search
                  </button>
                )}
              </div>
              {filteredTools.length > 0 ? (
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {filteredTools.map(renderToolTile)}
                </div>
              ) : (
                <div className="rounded-2xl border border-line bg-surface p-8 text-center text-sm text-muted">
                  No tools match “{searchQuery}”. Try “audio”, “trim”, “image”, or “zip”.
                </div>
              )}
            </section>
          ) : (
            <div className="space-y-12">
              {CATEGORIES.map((cat) => {
                const catTools = TOOLS.filter((t) => t.category === cat.id);
                const liveInCat = catTools.filter((t) => t.implemented).length;
                return (
                  <section key={cat.id} className="space-y-4">
                    <div className="flex items-baseline justify-between gap-2">
                      <div>
                        <h2 className="text-2xl font-semibold tracking-tight text-ink">
                          {cat.label}{' '}
                          <span className="font-mono text-sm font-normal text-muted">
                            {cat.count}
                          </span>
                        </h2>
                        <p className="text-xs text-muted">{cat.subtitle}</p>
                      </div>
                      <span className="rounded-full border border-line bg-surface px-2.5 py-0.5 font-mono text-[10px] text-muted">
                        {liveInCat > 0 ? `${liveInCat} live offline` : `Phase ${catTools[0]?.phase}`}
                      </span>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                      {catTools.map(renderToolTile)}
                    </div>
                  </section>
                );
              })}
            </div>
          )}

          {/* 3-Step Workflow Strip (Design 2) */}
          <section id="workflow" className="space-y-5 border-t border-line pt-10">
            <h2 className="text-2xl font-semibold tracking-tight text-ink">
              Three steps. The same on every tool.
            </h2>
            <div className="grid gap-4 sm:grid-cols-3">
              {[
                { step: '1 · Source', title: 'Bring your material', body: 'Pick a local file, drop it anywhere, or record straight from your mic.' },
                { step: '2 · Adjust', title: 'Make your change', body: 'Consistent controls and instant live preview inside the same workspace.' },
                { step: '3 · Export', title: 'Take the result', body: 'Save offline to your device or send straight into the next tool.' },
              ].map((item, idx) => (
                <div
                  key={item.step}
                  className={`border-t-2 pt-4 ${
                    idx === 0 ? 'border-accent' : 'border-line'
                  }`}
                >
                  <p className={`font-mono text-xs font-medium ${idx === 0 ? 'text-accent' : 'text-muted'}`}>
                    {item.step}
                  </p>
                  <h3 className="mt-1.5 text-base font-semibold text-ink">{item.title}</h3>
                  <p className="mt-1 text-sm text-muted">{item.body}</p>
                </div>
              ))}
            </div>
          </section>

          {/* Cross-Format Action Matrix (Design 2) */}
          <section id="actions" className="space-y-4 border-t border-line pt-10">
            <div>
              <h2 className="text-2xl font-semibold tracking-tight text-ink">
                Same action, any file.
              </h2>
              <p className="text-sm text-muted">
                Start with what you want to do, then pick the kind of file.
              </p>
            </div>
            <ActionMatrixTable />
          </section>

          {/* Compact Footer */}
          <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-6 text-xs text-muted">
            <span>CalmTools · Personal 100% offline workspace</span>
            <span>{liveCount} of 51 utilities active offline · Zero uploads</span>
          </footer>
        </div>
      </main>

      {/* ── PERSISTENT JOB DOCK (Desktop bottom-right / Mobile above bottom nav) ── */}
      {latestJob?.artifact && !selectedTool && (
        <div className="fixed bottom-20 left-3 right-3 z-30 mx-auto max-w-md rounded-2xl border border-accent/40 bg-surface p-3 shadow-lg lg:bottom-5 lg:left-auto lg:right-5 lg:w-80">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-ink">
                Ready · {latestJob.artifact.name}
              </p>
              <p className="text-[11px] text-muted">
                {latestJob.toolTitle} · {formatBytes(latestJob.artifact.size)}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => downloadBlob(latestJob.artifact!.blob, latestJob.artifact!.name)}
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-accent px-2.5 text-xs font-semibold text-on"
              >
                <Download className="h-3.5 w-3.5" /> Save
              </button>
              <button
                type="button"
                aria-label="Dismiss"
                onClick={() => setJobs((prev) => prev.slice(1))}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line text-muted hover:text-ink"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── MOBILE STICKY 5-SLOT BOTTOM NAVIGATION BAR (< lg) ─────────────── */}
      <nav
        aria-label="Mobile navigation"
        className="pb-safe fixed inset-x-0 bottom-0 z-40 w-full max-w-full overflow-x-clip border-t border-line bg-surface/95 backdrop-blur lg:hidden"
      >
        <div className="mx-auto grid h-16 w-full max-w-lg grid-cols-5 items-center px-1 sm:px-2">
          <button
            type="button"
            onClick={() => {
              setActionsSheetOpen(false);
              setSearchSheetOpen(false);
              setMoreSheetOpen(false);
              setActiveCategory('all');
              document.getElementById('library')?.scrollIntoView({ behavior: 'smooth' });
            }}
            className={`flex min-w-0 flex-col items-center justify-center gap-1 text-[11px] font-medium ${
              !actionsSheetOpen && !searchSheetOpen && !moreSheetOpen
                ? 'text-accent'
                : 'text-muted hover:text-ink'
            }`}
          >
            <Home className="h-5 w-5 shrink-0" />
            <span className="max-w-full truncate">Tools</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSearchSheetOpen(false);
              setMoreSheetOpen(false);
              setActionsSheetOpen(true);
            }}
            className={`flex min-w-0 flex-col items-center justify-center gap-1 text-[11px] font-medium ${
              actionsSheetOpen ? 'text-accent' : 'text-muted hover:text-ink'
            }`}
          >
            <Grid2x2 className="h-5 w-5 shrink-0" />
            <span className="max-w-full truncate">Actions</span>
          </button>

          {/* Elevated center "+ File" quick-picker CTA */}
          <div className="flex min-w-0 items-center justify-center">
            <button
              type="button"
              onClick={() => quickFileInputRef.current?.click()}
              aria-label="Pick a file"
              className="-mt-4 flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-2xl bg-accent text-on shadow-lg ring-4 ring-bg transition-transform active:scale-95 sm:-mt-5 sm:h-14 sm:w-14"
            >
              <Plus className="h-6 w-6" strokeWidth={2.5} />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setActionsSheetOpen(false);
              setMoreSheetOpen(false);
              setSearchSheetOpen(true);
            }}
            className={`flex min-w-0 flex-col items-center justify-center gap-1 text-[11px] font-medium ${
              searchSheetOpen ? 'text-accent' : 'text-muted hover:text-ink'
            }`}
          >
            <Search className="h-5 w-5 shrink-0" />
            <span className="max-w-full truncate">Search</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActionsSheetOpen(false);
              setSearchSheetOpen(false);
              setMoreSheetOpen(true);
            }}
            className={`relative flex min-w-0 flex-col items-center justify-center gap-1 text-[11px] font-medium ${
              moreSheetOpen ? 'text-accent' : 'text-muted hover:text-ink'
            }`}
          >
            <Settings className="h-5 w-5 shrink-0" />
            <span className="max-w-full truncate">More</span>
            {jobs.length > 0 && (
              <span className="absolute right-3 top-1 h-2 w-2 rounded-full bg-accent" />
            )}
          </button>
        </div>
      </nav>

      {/* ── MOBILE SEARCH BOTTOM SHEET ────────────────────────────────────── */}
      {searchSheetOpen && (
        <div className="fixed inset-0 z-50 flex items-end lg:hidden" role="dialog" aria-modal="true">
          <button
            type="button"
            aria-label="Close search"
            onClick={() => setSearchSheetOpen(false)}
            className="absolute inset-0 bg-black/45 backdrop-blur-sm"
          />
          <div className="animate-sheet-up pb-safe relative max-h-[82vh] w-full overflow-y-auto rounded-t-3xl border-t border-line bg-surface p-4 shadow-2xl">
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-line" />
            <div className="relative mb-3">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
              <input
                type="search"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search all 51 tools..."
                className="h-11 w-full rounded-xl border border-line bg-bg pl-9 pr-3 text-sm text-ink outline-none focus:border-accent"
              />
            </div>
            <p className="mb-2 font-mono text-[11px] uppercase tracking-wider text-muted">
              {normalizedQuery ? 'Matching tools' : 'Quick live tools'}
            </p>
            <div className="space-y-2">
              {TOOLS.filter((t) => {
                if (!normalizedQuery) return t.implemented;
                return (
                  t.title.toLowerCase().includes(normalizedQuery) ||
                  t.shortDesc.toLowerCase().includes(normalizedQuery) ||
                  t.category.toLowerCase().includes(normalizedQuery) ||
                  t.keywords.some((k) => k.includes(normalizedQuery))
                );
              }).map(renderToolTile)}
            </div>
          </div>
        </div>
      )}

      {/* ── MOBILE ACTIONS MATRIX BOTTOM SHEET ────────────────────────────── */}
      {actionsSheetOpen && (
        <div className="fixed inset-0 z-50 flex items-end lg:hidden" role="dialog" aria-modal="true">
          <button
            type="button"
            aria-label="Close actions"
            onClick={() => setActionsSheetOpen(false)}
            className="absolute inset-0 bg-black/45 backdrop-blur-sm"
          />
          <div className="animate-sheet-up pb-safe relative max-h-[82vh] w-full overflow-y-auto rounded-t-3xl border-t border-line bg-surface p-4 shadow-2xl">
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-line" />
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-bold text-ink">Browse by action</h2>
              <button
                type="button"
                onClick={() => setActionsSheetOpen(false)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line text-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <ActionMatrixTable compact />
          </div>
        </div>
      )}

      {/* ── QUEUE / RECENTS / SETTINGS SHEET (Desktop & Mobile) ───────────── */}
      {moreSheetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-end lg:items-stretch"
          role="dialog"
          aria-modal="true"
        >
          <button
            type="button"
            aria-label="Close settings"
            onClick={() => setMoreSheetOpen(false)}
            className="absolute inset-0 bg-black/45 backdrop-blur-sm"
          />
          <div className="animate-sheet-up lg:animate-drawer-in pb-safe relative flex max-h-[86vh] w-full flex-col overflow-y-auto rounded-t-3xl border border-line bg-surface p-5 shadow-2xl lg:h-full lg:max-h-none lg:max-w-md lg:rounded-l-2xl lg:rounded-tr-none lg:border-y-0 lg:border-r-0">
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-line lg:hidden" />
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold text-ink">Queue, Recents & Settings</h2>
              <button
                type="button"
                onClick={() => setMoreSheetOpen(false)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-line text-muted hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-5">
              {/* Theme */}
              <div className="space-y-3">
                <p className="font-mono text-[11px] uppercase tracking-wider text-muted">
                  Appearance
                </p>
                <ThemeSegmented />
                <div className="rounded-2xl border border-line bg-bg/50 p-3.5">
                  <ColorSchemePicker />
                </div>
              </div>

              {/* Defaults */}
              <div className="space-y-2.5 rounded-2xl border border-line bg-bg/50 p-3.5 text-xs">
                <p className="font-mono text-[11px] uppercase tracking-wider text-muted">
                  Defaults
                </p>
                <label className="flex items-center justify-between gap-2">
                  <span className="text-ink">Auto silence trim (Voice)</span>
                  <input
                    type="checkbox"
                    checked={settings.autoSilenceTrim}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, autoSilenceTrim: e.target.checked }))
                    }
                    className="h-4 w-4 accent-accent"
                  />
                </label>
                <label className="flex items-center justify-between gap-2">
                  <span className="text-ink">Default image format</span>
                  <select
                    value={settings.defaultImageFormat}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        defaultImageFormat: e.target.value as AppSettings['defaultImageFormat'],
                      }))
                    }
                    className="rounded-lg border border-line bg-surface px-2 py-1 text-xs text-ink"
                  >
                    <option value="image/webp">WebP</option>
                    <option value="image/jpeg">JPG</option>
                    <option value="image/png">PNG</option>
                  </select>
                </label>
              </div>

              {/* Recents */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-muted">
                    <Clock className="h-3.5 w-3.5" /> Recent exports ({recents.length})
                  </p>
                  {recents.length > 0 && (
                    <button
                      type="button"
                      onClick={() => void clearRecents().then(() => setRecents([]))}
                      className="inline-flex items-center gap-1 text-[11px] text-muted hover:text-red-500"
                    >
                      <Trash2 className="h-3 w-3" /> Clear
                    </button>
                  )}
                </div>
                {recents.length === 0 ? (
                  <p className="rounded-xl border border-line bg-bg/40 p-3 text-xs text-muted">
                    Your offline exports will appear here.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {recents.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between rounded-xl border border-line bg-bg/50 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium text-ink">{item.fileName}</p>
                          <p className="text-[11px] text-muted">
                            {item.toolTitle} · {formatBytes(item.size)}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Offline Pack Status */}
              <div className="rounded-2xl border border-line bg-soft/50 p-3.5 text-xs">
                <p className="font-semibold text-ink">Offline engine status</p>
                <p className="mt-1 text-muted">
                  All 51 tools are live offline (Audio DSP, Image, Archives, full PDF suite with
                  local PDF.js &amp; encryption, Office/Font/Ebook converters, Screen/Webcam
                  capture, TTS, and self-hosted FFmpeg.wasm video studio).
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── TOOL WORKSPACE DRAWER / MOBILE BOTTOM SHEET ───────────────────── */}
      <ToolDrawer
        tool={selectedTool}
        initialFiles={drawerFiles}
        settings={settings}
        isFavorite={selectedTool ? settings.favorites.includes(selectedTool.id) : false}
        onToggleFavorite={handleToggleFavorite}
        onClose={() => setSelectedTool(null)}
        onComplete={handleToolComplete}
        onHandoff={handleHandoff}
      />
    </div>
  );
}
