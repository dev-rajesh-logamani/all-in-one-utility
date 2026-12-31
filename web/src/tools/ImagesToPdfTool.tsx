import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Download, Trash2 } from 'lucide-react';
import type { ArtifactRef, ToolDef } from '../types/app';
import { imagesToPdf, type ImagesToPdfPageSize } from '../engines/pdf/pdf';
import { downloadBlob, formatBytes, uid } from '../engines/utils';
import { Dropzone } from '../components/Dropzone';

interface ImagesToPdfToolProps {
  tool: ToolDef;
  initialFiles: File[];
  sourceFormat: 'jpg' | 'png';
  onComplete: (artifact: ArtifactRef, tool: ToolDef) => void;
}

export function ImagesToPdfTool({
  tool,
  initialFiles,
  sourceFormat,
  onComplete,
}: ImagesToPdfToolProps) {
  const [files, setFiles] = useState<File[]>(initialFiles);
  const [pageSize, setPageSize] = useState<ImagesToPdfPageSize>('a4');
  const [marginPt, setMarginPt] = useState(24);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ArtifactRef | null>(null);

  useEffect(() => {
    if (initialFiles.length > 0) {
      setFiles(initialFiles);
      setResult(null);
      setError(null);
    }
  }, [initialFiles]);

  const move = (idx: number, dir: -1 | 1) => {
    setResult(null);
    setFiles((prev) => {
      const next = [...prev];
      const target = idx + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  const handleBuild = async () => {
    if (files.length === 0) return;
    const emptyFile = files.find((f) => f.size === 0);
    if (emptyFile) {
      setError(`"${emptyFile.name}" is empty.`);
      return;
    }
    setWorking(true);
    setError(null);
    setResult(null);
    try {
      const { name, blob } = await imagesToPdf(files, sourceFormat, { pageSize, marginPt });
      const art: ArtifactRef = {
        id: uid('art'),
        name,
        mimeType: 'application/pdf',
        size: blob.size,
        blob,
        toolId: tool.id,
        createdAt: Date.now(),
      };
      setResult(art);
      onComplete(art, tool);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to build PDF.');
    } finally {
      setWorking(false);
    }
  };

  return (
    <div className="space-y-5">
      <section className="space-y-2.5">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-accent">
          1 · Source
        </p>
        <Dropzone
          accept={sourceFormat === 'jpg' ? 'image/jpeg,.jpg,.jpeg' : 'image/png,.png'}
          multiple
          compact={files.length > 0}
          label={files.length > 0 ? 'Add more images' : `Drop ${sourceFormat.toUpperCase()} image(s)`}
          sublabel="One page per image — reorder below"
          onFiles={(added) => setFiles((prev) => [...prev, ...added])}
        />

        {files.length > 0 && (
          <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
            {files.map((f, i) => (
              <div
                key={`${f.name}-${i}`}
                className="flex items-center justify-between gap-2 rounded-lg border border-line bg-bg/50 px-3 py-1.5 text-xs"
              >
                <span className="truncate font-medium text-ink">
                  {i + 1}. {f.name}
                </span>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    disabled={i === 0}
                    onClick={() => move(i, -1)}
                    className="rounded border border-line bg-surface p-1 text-muted disabled:opacity-40"
                    aria-label="Move up"
                  >
                    <ArrowUp className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    disabled={i === files.length - 1}
                    onClick={() => move(i, 1)}
                    className="rounded border border-line bg-surface p-1 text-muted disabled:opacity-40"
                    aria-label="Move down"
                  >
                    <ArrowDown className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setFiles((prev) => prev.filter((_, idx) => idx !== i))}
                    className="rounded border border-line bg-surface p-1 text-muted hover:text-red-500"
                    aria-label="Remove"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-600 dark:text-red-300">
          {error}
        </div>
      )}

      <section className="space-y-3">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-muted">
          2 · Adjust
        </p>
        <div className="space-y-3 rounded-2xl border border-line bg-bg/50 p-4">
          <div className="grid grid-cols-3 gap-2">
            {([
              { id: 'a4', label: 'A4' },
              { id: 'letter', label: 'Letter' },
              { id: 'fit', label: 'Fit Image' },
            ] as const).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPageSize(opt.id)}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                  pageSize === opt.id
                    ? 'border-accent bg-soft text-accent'
                    : 'border-line bg-surface text-muted hover:text-ink'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <label className="block space-y-1 text-xs">
            <div className="flex justify-between">
              <span className="text-muted">Page Margin</span>
              <span className="font-mono font-semibold text-ink">{marginPt} pt</span>
            </div>
            <input
              type="range"
              min={0}
              max={64}
              step={4}
              value={marginPt}
              onChange={(e) => setMarginPt(Number(e.target.value))}
              className="calm-range w-full"
            />
          </label>
        </div>
      </section>

      <section className="space-y-2.5">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-muted">
          3 · Export
        </p>
        <button
          type="button"
          disabled={files.length === 0 || working}
          onClick={handleBuild}
          className="flex h-12 w-full items-center justify-center rounded-xl bg-accent px-4 text-sm font-semibold text-on hover:opacity-95 disabled:cursor-not-allowed disabled:bg-raise disabled:text-muted"
        >
          {working ? 'Building PDF offline...' : `Create PDF (${files.length || 0} page${files.length === 1 ? '' : 's'})`}
        </button>

        {result && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-accent/40 bg-soft/60 px-3.5 py-2.5">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-ink">{result.name}</p>
              <p className="text-[11px] text-muted">{formatBytes(result.size)} · Ready</p>
            </div>
            <button
              type="button"
              onClick={() => downloadBlob(result.blob, result.name)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-on"
            >
              <Download className="h-3.5 w-3.5" /> Save
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
