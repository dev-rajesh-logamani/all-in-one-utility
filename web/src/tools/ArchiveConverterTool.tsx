import { useEffect, useState } from 'react';
import { Download, Trash2 } from 'lucide-react';
import type { ArtifactRef, ToolDef } from '../types/app';
import {
  extractArchiveFile,
  filesToEntries,
  packEntries,
  type ArchiveFormat,
} from '../engines/archive/archive';
import { buildOutputFileName, downloadBlob, formatBytes, uid } from '../engines/utils';
import { Dropzone } from '../components/Dropzone';

interface ArchiveConverterToolProps {
  tool: ToolDef;
  initialFiles: File[];
  onComplete: (artifact: ArtifactRef, tool: ToolDef) => void;
}

const FORMATS: { id: ArchiveFormat; label: string; desc: string }[] = [
  { id: 'zip', label: 'ZIP', desc: 'Universal (Windows, Mac, Android)' },
  { id: 'tar.gz', label: 'TAR.GZ', desc: 'Compact (Linux, backups)' },
  { id: 'tar', label: 'TAR', desc: 'Uncompressed bundle' },
];

export function ArchiveConverterTool({ tool, initialFiles, onComplete }: ArchiveConverterToolProps) {
  const [files, setFiles] = useState<File[]>(initialFiles);
  const [format, setFormat] = useState<ArchiveFormat>('zip');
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

  const handlePack = async () => {
    if (files.length === 0) return;
    setWorking(true);
    setError(null);
    setResult(null);

    try {
      let entries;
      const single = files[0];
      const isArchive =
        files.length === 1 && /\.(zip|tar|tar\.gz|tgz|gz)$/i.test(single.name);

      if (isArchive) {
        if (single.size === 0) {
          throw new Error('The selected archive file is empty.');
        }
        entries = await extractArchiveFile(single);
      } else {
        entries = await filesToEntries(files);
      }

      const blob = packEntries(entries, format);
      const targetConfig = isArchive
        ? format
        : `bundle_${files.length}_files_${format}`;
      const name = buildOutputFileName(single.name, targetConfig, format);

      const artifact: ArtifactRef = {
        id: uid('art'),
        name,
        mimeType: blob.type,
        size: blob.size,
        blob,
        toolId: tool.id,
        createdAt: Date.now(),
      };
      setResult(artifact);
      onComplete(artifact, tool);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Archive conversion failed.');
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
          multiple
          compact={files.length > 0}
          label={files.length > 0 ? 'Add more files' : 'Drop an archive to repack or files to bundle'}
          sublabel="Auto-repacks .zip, .tar, .tar.gz, .tgz, .gz — or bundles any files"
          onFiles={(added) => setFiles((prev) => [...prev, ...added])}
        />
        {files.length > 0 && (
          <div className="max-h-36 space-y-1.5 overflow-y-auto pr-1">
            {files.map((f, idx) => (
              <div
                key={`${f.name}-${idx}`}
                className="flex items-center justify-between gap-2 rounded-lg border border-line bg-bg/50 px-3 py-1.5 text-xs"
              >
                <span className="truncate font-medium text-ink">{f.name}</span>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="text-[11px] text-muted">{formatBytes(f.size)}</span>
                  <button
                    type="button"
                    onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-muted hover:text-red-500"
                    aria-label="Remove file"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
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

      <section className="space-y-2.5">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-muted">
          2 · Adjust
        </p>
        <div className="space-y-2">
          {FORMATS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFormat(opt.id)}
              className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                format === opt.id
                  ? 'border-accent bg-soft text-accent'
                  : 'border-line bg-surface text-ink hover:border-accent/40'
              }`}
            >
              <span className="font-mono text-xs font-bold">{opt.label}</span>
              <span className="text-[11px] text-muted">{opt.desc}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="space-y-2.5">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-muted">
          3 · Export
        </p>
        <button
          type="button"
          disabled={files.length === 0 || working}
          onClick={handlePack}
          className="flex h-12 w-full items-center justify-center rounded-xl bg-accent px-4 text-sm font-semibold text-on hover:opacity-95 disabled:cursor-not-allowed disabled:bg-raise disabled:text-muted"
        >
          {working ? 'Building archive...' : `Create .${format.toUpperCase()}`}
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
