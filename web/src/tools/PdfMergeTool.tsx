import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Download, Trash2 } from 'lucide-react';
import type { ArtifactRef, ToolDef } from '../types/app';
import { inspectPdf, mergePdfs } from '../engines/pdf/pdf';
import { downloadBlob, formatBytes, uid } from '../engines/utils';
import { Dropzone } from '../components/Dropzone';

interface PdfQueueItem {
  id: string;
  file: File;
  pages: number | null;
}

interface PdfMergeToolProps {
  tool: ToolDef;
  initialFiles: File[];
  onComplete: (artifact: ArtifactRef, tool: ToolDef) => void;
}

export function PdfMergeTool({ tool, initialFiles, onComplete }: PdfMergeToolProps) {
  const [items, setItems] = useState<PdfQueueItem[]>([]);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ArtifactRef | null>(null);

  const addFiles = async (files: File[]) => {
    setError(null);
    setResult(null);
    const added: PdfQueueItem[] = [];
    const warnings: string[] = [];
    for (const f of files) {
      try {
        const info = await inspectPdf(f);
        if (info.encrypted) {
          warnings.push(`"${f.name}" is password-protected or encrypted. Unlock it first before merging.`);
          continue;
        }
        added.push({ id: uid('pdf'), file: f, pages: info.pageCount });
      } catch (err) {
        const reason = err instanceof Error && err.message.includes('empty')
          ? 'is empty'
          : 'could not be read as a valid PDF';
        warnings.push(`"${f.name}" ${reason}.`);
      }
    }
    if (added.length > 0) {
      setItems((prev) => [...prev, ...added]);
    }
    if (warnings.length > 0) {
      setError(warnings.join(' '));
    }
  };

  useEffect(() => {
    if (initialFiles.length > 0) void addFiles(initialFiles);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const move = (idx: number, dir: -1 | 1) => {
    setResult(null);
    setItems((prev) => {
      const next = [...prev];
      const target = idx + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  const handleMerge = async () => {
    if (items.length < 2) return;
    setWorking(true);
    setError(null);
    setResult(null);
    try {
      const { name, blob } = await mergePdfs(items.map((i) => i.file));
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
      setError(err instanceof Error ? err.message : 'Failed to merge PDFs.');
    } finally {
      setWorking(false);
    }
  };

  const totalPages = items.reduce((sum, i) => sum + (i.pages ?? 0), 0);

  return (
    <div className="space-y-5">
      <section className="space-y-2.5">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-accent">
          1 · Source
        </p>
        <Dropzone
          accept="application/pdf,.pdf"
          multiple
          compact={items.length > 0}
          label={items.length > 0 ? 'Add more PDFs' : 'Drop 2 or more PDF files'}
          sublabel="Combined locally in the order listed below"
          onFiles={addFiles}
        />
      </section>

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-600 dark:text-red-300">
          {error}
        </div>
      )}

      {items.length > 0 && (
        <section className="space-y-2">
          <p className="font-mono text-xs font-medium uppercase tracking-wider text-muted">
            2 · Adjust ({items.length} file{items.length === 1 ? '' : 's'}
            {totalPages > 0 ? ` · ${totalPages} pages` : ''})
          </p>
          <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
            {items.map((item, i) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-line bg-bg/50 px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold text-ink">
                    {i + 1}. {item.file.name}
                  </p>
                  <p className="text-[11px] text-muted">
                    {formatBytes(item.file.size)}
                    {item.pages ? ` · ${item.pages} pg` : ''}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    disabled={i === 0}
                    onClick={() => move(i, -1)}
                    className="rounded-md border border-line bg-surface p-1 text-muted hover:text-ink disabled:opacity-40"
                    aria-label="Move up"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={i === items.length - 1}
                    onClick={() => move(i, 1)}
                    className="rounded-md border border-line bg-surface p-1 text-muted hover:text-ink disabled:opacity-40"
                    aria-label="Move down"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setResult(null);
                      setItems((prev) => prev.filter((x) => x.id !== item.id));
                    }}
                    className="rounded-md border border-line bg-surface p-1 text-muted hover:text-red-500"
                    aria-label="Remove"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-2.5">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-muted">
          3 · Export
        </p>
        <button
          type="button"
          disabled={items.length < 2 || working}
          onClick={handleMerge}
          className="flex h-12 w-full items-center justify-center rounded-xl bg-accent px-4 text-sm font-semibold text-on hover:opacity-95 disabled:cursor-not-allowed disabled:bg-raise disabled:text-muted"
        >
          {working ? 'Merging offline...' : `Merge ${items.length || ''} PDFs`}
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
