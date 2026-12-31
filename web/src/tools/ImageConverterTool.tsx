import { useEffect, useState } from 'react';
import { Download, Trash2 } from 'lucide-react';
import type { ArtifactRef, ToolDef } from '../types/app';
import {
  IMAGE_FORMATS,
  bundleImagesZip,
  convertImageFile,
  deduplicateFileName,
  type ConvertedImageResult,
  type ImageOutputFormat,
} from '../engines/image/convert';
import { buildOutputFileName, downloadBlob, formatBytes, uid } from '../engines/utils';
import { Dropzone } from '../components/Dropzone';

interface ImageConverterToolProps {
  tool: ToolDef;
  initialFiles: File[];
  defaultFormat: ImageOutputFormat;
  defaultQuality: number;
  onComplete: (artifact: ArtifactRef, tool: ToolDef) => void;
}

export function ImageConverterTool({
  tool,
  initialFiles,
  defaultFormat,
  defaultQuality,
  onComplete,
}: ImageConverterToolProps) {
  const [files, setFiles] = useState<File[]>(initialFiles);
  const [format, setFormat] = useState<ImageOutputFormat>(defaultFormat);
  const [quality, setQuality] = useState(defaultQuality);
  const [scalePercent, setScalePercent] = useState(100);
  const [maxWidth, setMaxWidth] = useState('');
  const [bgColor, setBgColor] = useState('#ffffff');
  const [converting, setConverting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<ConvertedImageResult[]>([]);
  const [zipArtifact, setZipArtifact] = useState<ArtifactRef | null>(null);

  useEffect(() => {
    if (initialFiles.length > 0) {
      setFiles(initialFiles);
      setResults([]);
      setZipArtifact(null);
      setError(null);
    }
  }, [initialFiles]);

  const handleConvert = async () => {
    if (files.length === 0) return;
    setConverting(true);
    setError(null);
    setResults([]);
    setZipArtifact(null);

    try {
      const emptyFile = files.find((f) => f.size === 0);
      if (emptyFile) {
        throw new Error(`"${emptyFile.name}" is empty.`);
      }
      const parsedMax = Number(maxWidth) > 0 ? Number(maxWidth) : null;
      const converted: ConvertedImageResult[] = [];
      const usedNames = new Set<string>();
      for (const f of files) {
        const res = await convertImageFile(f, {
          format,
          quality,
          scalePercent,
          maxWidth: parsedMax,
          bgColor,
        });
        const uniqueName = deduplicateFileName(res.name, usedNames);
        usedNames.add(uniqueName);
        converted.push(uniqueName === res.name ? res : { ...res, name: uniqueName });
      }
      setResults(converted);

      if (converted.length === 1) {
        const single = converted[0];
        const art: ArtifactRef = {
          id: uid('art'),
          name: single.name,
          mimeType: single.blob.type,
          size: single.blob.size,
          blob: single.blob,
          toolId: tool.id,
          createdAt: Date.now(),
        };
        setZipArtifact(art);
        onComplete(art, tool);
      } else {
        const zipBlob = await bundleImagesZip(converted);
        const ext = IMAGE_FORMATS.find((f) => f.mime === format)?.ext ?? 'webp';
        const qTag = format === 'image/png' || format === 'image/bmp' ? '' : `q${Math.round(quality * 100)}`;
        const zipName = buildOutputFileName(
          files[0].name,
          [`batch_${converted.length}`, ext, qTag].filter(Boolean).join('_'),
          'zip'
        );
        const art: ArtifactRef = {
          id: uid('art'),
          name: zipName,
          mimeType: 'application/zip',
          size: zipBlob.size,
          blob: zipBlob,
          toolId: tool.id,
          createdAt: Date.now(),
        };
        setZipArtifact(art);
        onComplete(art, tool);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image conversion failed.');
    } finally {
      setConverting(false);
    }
  };

  const ext = IMAGE_FORMATS.find((f) => f.mime === format)?.ext.toUpperCase() ?? 'WEBP';

  return (
    <div className="space-y-5">
      <section className="space-y-2.5">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-accent">
          1 · Source
        </p>
        <Dropzone
          accept="image/*"
          multiple
          compact={files.length > 0}
          label={files.length > 0 ? 'Add more images' : 'Drop one or more images'}
          sublabel="JPG, PNG, WebP, BMP, GIF, SVG — batch ready"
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

      <section className="space-y-3">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-muted">
          2 · Adjust
        </p>
        <div className="space-y-3 rounded-2xl border border-line bg-bg/50 p-4">
          <div className="grid grid-cols-2 gap-2">
            {IMAGE_FORMATS.map((opt) => (
              <button
                key={opt.mime}
                type="button"
                onClick={() => setFormat(opt.mime)}
                className={`rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-colors ${
                  format === opt.mime
                    ? 'border-accent bg-soft text-accent'
                    : 'border-line bg-surface text-muted hover:text-ink'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {(format === 'image/webp' || format === 'image/jpeg') && (
            <label className="block space-y-1 text-xs">
              <div className="flex justify-between">
                <span className="text-muted">Quality</span>
                <span className="font-mono font-semibold text-ink">{Math.round(quality * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.02}
                value={quality}
                onChange={(e) => setQuality(Number(e.target.value))}
                className="calm-range w-full"
              />
            </label>
          )}

          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1 text-xs">
              <span className="text-muted">Scale · {scalePercent}%</span>
              <input
                type="range"
                min={10}
                max={200}
                step={5}
                value={scalePercent}
                onChange={(e) => setScalePercent(Number(e.target.value))}
                className="calm-range w-full"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-muted">Max width (px)</span>
              <input
                type="number"
                placeholder="Original"
                value={maxWidth}
                onChange={(e) => setMaxWidth(e.target.value)}
                className="h-9 w-full rounded-lg border border-line bg-surface px-2.5 text-xs text-ink outline-none focus:border-accent"
              />
            </label>
          </div>

          {(format === 'image/jpeg' || format === 'image/bmp') && (
            <label className="flex items-center justify-between text-xs">
              <span className="text-muted">Background fill (for transparency)</span>
              <input
                type="color"
                value={bgColor}
                onChange={(e) => setBgColor(e.target.value)}
                className="h-7 w-10 cursor-pointer rounded border border-line bg-surface"
              />
            </label>
          )}
        </div>
      </section>

      <section className="space-y-2.5">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-muted">
          3 · Export
        </p>
        <div className="flex items-center justify-between rounded-xl border border-line bg-bg/50 px-3.5 py-2.5 text-xs">
          <span className="text-muted">You get</span>
          <span className="font-mono font-semibold text-ink">
            {files.length > 1 ? `${ext} (ZIP bundle)` : ext}
          </span>
        </div>

        <button
          type="button"
          disabled={files.length === 0 || converting}
          onClick={handleConvert}
          className="flex h-12 w-full items-center justify-center rounded-xl bg-accent px-4 text-sm font-semibold text-on hover:opacity-95 disabled:cursor-not-allowed disabled:bg-raise disabled:text-muted"
        >
          {converting
            ? 'Converting offline...'
            : `Convert ${files.length || ''} image${files.length === 1 ? '' : 's'}`}
        </button>

        {results.length > 0 && zipArtifact && (
          <div className="space-y-2 rounded-xl border border-accent/40 bg-soft/60 p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-ink">{zipArtifact.name}</p>
                <p className="text-[11px] text-muted">{formatBytes(zipArtifact.size)} · Ready</p>
              </div>
              <button
                type="button"
                onClick={() => downloadBlob(zipArtifact.blob, zipArtifact.name)}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-on"
              >
                <Download className="h-3.5 w-3.5" /> Save{results.length > 1 ? ' ZIP' : ''}
              </button>
            </div>
            {results.length > 1 && (
              <div className="max-h-32 space-y-1 overflow-y-auto border-t border-line/60 pt-2">
                {results.map((r) => (
                  <div key={r.name} className="flex items-center justify-between text-[11px]">
                    <span className="truncate text-ink">{r.name}</span>
                    <button
                      type="button"
                      onClick={() => downloadBlob(r.blob, r.name)}
                      className="ml-2 shrink-0 font-semibold text-accent hover:underline"
                    >
                      {formatBytes(r.blob.size)}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
