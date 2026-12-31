import { useEffect, useState } from 'react';
import { Download, File as FileIcon } from 'lucide-react';
import type { ArtifactRef, ToolDef } from '../types/app';
import { extractArchiveFile, packEntries, type ArchiveEntry } from '../engines/archive/archive';
import { buildOutputFileName, downloadBlob, formatBytes, uid } from '../engines/utils';
import { Dropzone } from '../components/Dropzone';

interface ArchiveExtractorToolProps {
  tool: ToolDef;
  initialFiles: File[];
  onComplete: (artifact: ArtifactRef, tool: ToolDef) => void;
}

export function ArchiveExtractorTool({ tool, initialFiles, onComplete }: ArchiveExtractorToolProps) {
  const [file, setFile] = useState<File | null>(initialFiles[0] ?? null);
  const [entries, setEntries] = useState<ArchiveEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialFiles[0] && initialFiles[0] !== file) {
      setFile(initialFiles[0]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFiles]);

  useEffect(() => {
    if (!file) {
      setEntries([]);
      setError(null);
      return;
    }
    if (file.size === 0) {
      setEntries([]);
      setLoading(false);
      setError('The selected archive file is empty.');
      return;
    }
    let cancelled = false;
    setEntries([]);
    setLoading(true);
    setError(null);
    extractArchiveFile(file)
      .then((list) => {
        if (!cancelled) setEntries(list);
      })
      .catch((err) => {
        if (!cancelled) {
          setEntries([]);
          setError(err instanceof Error ? err.message : 'Unable to read archive.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [file]);

  const downloadSingle = (entry: ArchiveEntry) => {
    const fileName = entry.path.split('/').pop() || entry.path;
    const blob = new Blob([new Uint8Array(entry.data)]);
    downloadBlob(blob, fileName);
  };

  const downloadAllAsZip = () => {
    if (!file || entries.length === 0) return;
    const blob = packEntries(entries, 'zip');
    const name = buildOutputFileName(file.name, 'extracted_zip', 'zip');
    downloadBlob(blob, name);
    onComplete(
      {
        id: uid('art'),
        name,
        mimeType: 'application/zip',
        size: blob.size,
        blob,
        toolId: tool.id,
        createdAt: Date.now(),
      },
      tool
    );
  };

  const totalSize = entries.reduce((sum, e) => sum + e.size, 0);

  return (
    <div className="space-y-5">
      <section className="space-y-2.5">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-accent">
          1 · Source
        </p>
        {!file ? (
          <Dropzone
            accept=".zip,.tar,.gz,.tgz"
            label="Drop a ZIP, TAR, TAR.GZ or GZ file"
            sublabel="Inspect & extract locally · 7z/RAR pack coming in Phase 4"
            onFiles={(files) => setFile(files[0])}
          />
        ) : (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-line bg-bg/60 px-3.5 py-2.5">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-ink">{file.name}</p>
              <p className="text-xs text-muted">
                {formatBytes(file.size)}
                {entries.length > 0 ? ` · ${entries.length} file${entries.length === 1 ? '' : 's'} (${formatBytes(totalSize)})` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setFile(null)}
              className="shrink-0 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-muted hover:text-ink"
            >
              Change
            </button>
          </div>
        )}
      </section>

      {loading && <p className="text-xs text-muted">Reading archive offline...</p>}
      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-600 dark:text-red-300">
          {error}
        </div>
      )}

      {entries.length > 0 && (
        <section className="space-y-2.5">
          <p className="font-mono text-xs font-medium uppercase tracking-wider text-muted">
            2 · Adjust (Pick files to save)
          </p>
          <div className="max-h-60 space-y-1.5 overflow-y-auto rounded-2xl border border-line bg-bg/50 p-2.5">
            {entries.map((entry) => (
              <div
                key={entry.path}
                className="flex items-center justify-between gap-2 rounded-lg border border-line/70 bg-surface px-2.5 py-2 text-xs"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <FileIcon className="h-3.5 w-3.5 shrink-0 text-accent" />
                  <span className="truncate text-ink">{entry.path}</span>
                </div>
                <button
                  type="button"
                  onClick={() => downloadSingle(entry)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md bg-soft px-2 py-1 text-[11px] font-semibold text-accent hover:bg-accent hover:text-on"
                >
                  {formatBytes(entry.size)} <Download className="h-3 w-3" />
                </button>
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
          disabled={entries.length === 0}
          onClick={downloadAllAsZip}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-on hover:opacity-95 disabled:cursor-not-allowed disabled:bg-raise disabled:text-muted"
        >
          <Download className="h-4 w-4" />
          Download all as ZIP
        </button>
      </section>
    </div>
  );
}
