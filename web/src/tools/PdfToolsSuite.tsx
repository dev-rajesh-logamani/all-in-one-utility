import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import type { ArtifactRef, ToolDef } from '../types/app';
import {
  addPageNumbers,
  compressPdf,
  getPdfPageCount,
  renderPdfToImages,
  rotatePdf,
  splitPdf,
  unlockPdfWithPassword,
  type PageNumberFormat,
  type PageNumberPosition,
  type PdfRenderResult,
} from '../engines/pdf/pdf';
import { downloadBlob, formatBytes, uid } from '../engines/utils';
import { Dropzone } from '../components/Dropzone';

interface PdfToolsSuiteProps {
  tool: ToolDef;
  initialFiles: File[];
  onComplete: (artifact: ArtifactRef, tool: ToolDef) => void;
}

export function PdfToolsSuite({ tool, initialFiles, onComplete }: PdfToolsSuiteProps) {
  const [file, setFile] = useState<File | null>(initialFiles[0] ?? null);
  const [pageCount, setPageCount] = useState<number | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ArtifactRef | null>(null);
  const [renderedImages, setRenderedImages] = useState<PdfRenderResult[]>([]);

  // Split / Rotate / Render shared range
  const [splitMode, setSplitMode] = useState<'range' | 'all'>('range');
  const [rangeText, setRangeText] = useState('');
  const [angle, setAngle] = useState<90 | 180 | 270>(90);

  // Compress
  const [compressLevel, setCompressLevel] = useState<'low' | 'medium' | 'high'>('medium');

  // Page numbers
  const [position, setPosition] = useState<PageNumberPosition>('bottom-center');
  const [numFormat, setNumFormat] = useState<PageNumberFormat>('number');
  const [startNum, setStartNum] = useState(1);
  const [fontSize, setFontSize] = useState(11);

  // Unlock
  const [password, setPassword] = useState('');

  // PDF to JPG/PNG
  const [renderScale, setRenderScale] = useState(1.5);
  const [jpgQuality, setJpgQuality] = useState(0.85);

  useEffect(() => {
    if (initialFiles[0] && initialFiles[0] !== file) {
      setFile(initialFiles[0]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFiles]);

  useEffect(() => {
    if (!file) {
      setPageCount(null);
      setResult(null);
      setRenderedImages([]);
      setError(null);
      return;
    }
    let cancelled = false;
    setPageCount(null);
    setResult(null);
    setRenderedImages([]);
    setError(null);
    if (file.size === 0) {
      setError('The selected PDF file is empty.');
      return;
    }
    getPdfPageCount(file)
      .then((n) => {
        if (!cancelled) setPageCount(n);
      })
      .catch(() => {
        if (!cancelled) setPageCount(null);
      });
    return () => {
      cancelled = true;
    };
  }, [file]);

  const handleRun = async () => {
    if (!file) return;
    if (file.size === 0) {
      setError('The selected PDF file is empty.');
      return;
    }
    setWorking(true);
    setError(null);
    setResult(null);
    setRenderedImages([]);

    try {
      let outName = '';
      let outBlob: Blob;

      switch (tool.id) {
        case 'pdf-split': {
          const res = await splitPdf(file, splitMode, rangeText);
          outName = res.name;
          outBlob = res.blob;
          break;
        }
        case 'pdf-compress': {
          const res = await compressPdf(file, compressLevel);
          outName = res.name;
          outBlob = res.blob;
          break;
        }
        case 'pdf-rotate': {
          const res = await rotatePdf(file, angle, rangeText);
          outName = res.name;
          outBlob = res.blob;
          break;
        }
        case 'pdf-page-numbers': {
          const res = await addPageNumbers(file, {
            position,
            format: numFormat,
            startNumber: startNum,
            fontSize,
            margin: 24,
          });
          outName = res.name;
          outBlob = res.blob;
          break;
        }
        case 'pdf-unlock': {
          const res = await unlockPdfWithPassword(file, password);
          outName = res.name;
          outBlob = res.blob;
          break;
        }
        case 'pdf-to-jpg':
        case 'pdf-to-png': {
          const fmt = tool.id === 'pdf-to-jpg' ? 'jpg' : 'png';
          const res = await renderPdfToImages(file, fmt, {
            scale: renderScale,
            quality: jpgQuality,
            rangeText,
          });
          setRenderedImages(res.items);
          outName = res.zipOrSingleName;
          outBlob = res.zipOrSingleBlob;
          break;
        }
        default:
          throw new Error('Unsupported PDF tool.');
      }

      const artifact: ArtifactRef = {
        id: uid('art'),
        name: outName,
        mimeType: outBlob.type,
        size: outBlob.size,
        blob: outBlob,
        toolId: tool.id,
        createdAt: Date.now(),
      };
      setResult(artifact);
      onComplete(artifact, tool);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF operation failed.');
    } finally {
      setWorking(false);
    }
  };

  const sizeSavedPct =
    tool.id === 'pdf-compress' && file && result
      ? Math.round((1 - result.size / Math.max(1, file.size)) * 100)
      : null;

  return (
    <div className="space-y-5">
      {/* 1 · Source */}
      <section className="space-y-2.5">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-accent">
          1 · Source
        </p>
        {!file ? (
          <Dropzone
            accept="application/pdf,.pdf"
            label="Drop a PDF file"
            sublabel="Processed locally with PDF.js & pdf-lib — zero uploads"
            onFiles={(files) => setFile(files[0])}
          />
        ) : (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-line bg-bg/60 px-3.5 py-2.5">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-ink">{file.name}</p>
              <p className="text-xs text-muted">
                {formatBytes(file.size)}
                {pageCount ? ` · ${pageCount} page${pageCount === 1 ? '' : 's'}` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setFile(null);
                setResult(null);
                setRenderedImages([]);
              }}
              className="shrink-0 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-muted hover:text-ink"
            >
              Change
            </button>
          </div>
        )}
      </section>

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-600 dark:text-red-300">
          {error}
        </div>
      )}

      {/* 2 · Adjust */}
      <section className="space-y-3">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-muted">
          2 · Adjust
        </p>
        <div className="space-y-3 rounded-2xl border border-line bg-bg/50 p-4">
          {tool.id === 'pdf-split' && (
            <>
              <div className="grid grid-cols-2 gap-2">
                {([
                  { id: 'range', label: 'Extract range' },
                  { id: 'all', label: 'Every page (ZIP)' },
                ] as const).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSplitMode(m.id)}
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                      splitMode === m.id
                        ? 'border-accent bg-soft text-accent'
                        : 'border-line bg-surface text-muted hover:text-ink'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              {splitMode === 'range' && (
                <label className="block space-y-1 text-xs">
                  <span className="text-muted">Pages (e.g. 1-3, 5, 7-9)</span>
                  <input
                    type="text"
                    value={rangeText}
                    onChange={(e) => setRangeText(e.target.value)}
                    placeholder={pageCount ? `1-${pageCount}` : '1-3, 5'}
                    className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-accent"
                  />
                </label>
              )}
            </>
          )}

          {tool.id === 'pdf-compress' && (
            <div className="space-y-2">
              {([
                { id: 'low', title: 'Low (Lossless)', desc: 'Object-stream cleanup, keeps crisp vector text' },
                { id: 'medium', title: 'Medium (Recommended)', desc: 'Re-encodes pages at 1.4× / 72% JPEG' },
                { id: 'high', title: 'High (Smallest)', desc: 'Compact 1.0× / 50% JPEG for quick sharing' },
              ] as const).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCompressLevel(opt.id)}
                  className={`flex w-full flex-col rounded-xl border px-3.5 py-2.5 text-left ${
                    compressLevel === opt.id
                      ? 'border-accent bg-soft text-accent'
                      : 'border-line bg-surface text-ink hover:border-accent/40'
                  }`}
                >
                  <span className="text-xs font-semibold">{opt.title}</span>
                  <span className="text-[11px] text-muted">{opt.desc}</span>
                </button>
              ))}
            </div>
          )}

          {tool.id === 'pdf-rotate' && (
            <>
              <div className="grid grid-cols-3 gap-2">
                {([90, 180, 270] as const).map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => setAngle(a)}
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                      angle === a
                        ? 'border-accent bg-soft text-accent'
                        : 'border-line bg-surface text-muted hover:text-ink'
                    }`}
                  >
                    {a}° CW
                  </button>
                ))}
              </div>
              <label className="block space-y-1 text-xs">
                <span className="text-muted">Pages (blank = all pages)</span>
                <input
                  type="text"
                  value={rangeText}
                  onChange={(e) => setRangeText(e.target.value)}
                  placeholder="All pages"
                  className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-accent"
                />
              </label>
            </>
          )}

          {tool.id === 'pdf-page-numbers' && (
            <div className="space-y-3 text-xs">
              <label className="block space-y-1">
                <span className="text-muted">Position</span>
                <select
                  value={position}
                  onChange={(e) => setPosition(e.target.value as PageNumberPosition)}
                  className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-xs text-ink"
                >
                  <option value="bottom-center">Bottom Center</option>
                  <option value="bottom-right">Bottom Right</option>
                  <option value="bottom-left">Bottom Left</option>
                  <option value="top-center">Top Center</option>
                  <option value="top-right">Top Right</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-muted">Label Format</span>
                <select
                  value={numFormat}
                  onChange={(e) => setNumFormat(e.target.value as PageNumberFormat)}
                  className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-xs text-ink"
                >
                  <option value="number">1, 2, 3</option>
                  <option value="page-n">Page 1, Page 2</option>
                  <option value="n-of-total">1 / 10, 2 / 10</option>
                </select>
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-muted">Start number</span>
                  <input
                    type="number"
                    min={1}
                    value={startNum}
                    onChange={(e) => setStartNum(Math.max(1, Number(e.target.value) || 1))}
                    className="h-9 w-full rounded-lg border border-line bg-surface px-2.5 text-xs text-ink"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-muted">Font size · {fontSize}pt</span>
                  <input
                    type="range"
                    min={8}
                    max={22}
                    value={fontSize}
                    onChange={(e) => setFontSize(Number(e.target.value))}
                    className="calm-range w-full"
                  />
                </label>
              </div>
            </div>
          )}

          {tool.id === 'pdf-unlock' && (
            <label className="block space-y-1 text-xs">
              <span className="text-muted">Current PDF password</span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password to unlock"
                className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-accent"
              />
            </label>
          )}

          {(tool.id === 'pdf-to-jpg' || tool.id === 'pdf-to-png') && (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-3 gap-2">
                {[1, 1.5, 2].map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setRenderScale(s)}
                    className={`rounded-xl border px-2 py-2 font-semibold ${
                      renderScale === s
                        ? 'border-accent bg-soft text-accent'
                        : 'border-line bg-surface text-muted hover:text-ink'
                    }`}
                  >
                    {s}× DPI
                  </button>
                ))}
              </div>
              {tool.id === 'pdf-to-jpg' && (
                <label className="block space-y-1">
                  <div className="flex justify-between">
                    <span className="text-muted">JPEG Quality</span>
                    <span className="font-mono font-semibold text-ink">
                      {Math.round(jpgQuality * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.4}
                    max={1}
                    step={0.05}
                    value={jpgQuality}
                    onChange={(e) => setJpgQuality(Number(e.target.value))}
                    className="calm-range w-full"
                  />
                </label>
              )}
              <label className="block space-y-1">
                <span className="text-muted">Pages (blank = all pages)</span>
                <input
                  type="text"
                  value={rangeText}
                  onChange={(e) => setRangeText(e.target.value)}
                  placeholder={pageCount ? `1-${pageCount}` : 'All pages'}
                  className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-accent"
                />
              </label>
            </div>
          )}
        </div>
      </section>

      {/* 3 · Export */}
      <section className="space-y-2.5">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-muted">
          3 · Export
        </p>
        <button
          type="button"
          disabled={!file || working}
          onClick={handleRun}
          className="flex h-12 w-full items-center justify-center rounded-xl bg-accent px-4 text-sm font-semibold text-on hover:opacity-95 disabled:cursor-not-allowed disabled:bg-raise disabled:text-muted"
        >
          {working ? 'Processing PDF offline...' : `Run ${tool.title}`}
        </button>

        {result && (
          <div className="space-y-2 rounded-xl border border-accent/40 bg-soft/60 p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-ink">{result.name}</p>
                <p className="text-[11px] text-muted">
                  {formatBytes(result.size)}
                  {sizeSavedPct !== null ? ` · ${sizeSavedPct > 0 ? `${sizeSavedPct}% smaller` : 'optimized'}` : ' · Ready'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => downloadBlob(result.blob, result.name)}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-on"
              >
                <Download className="h-3.5 w-3.5" /> Save
              </button>
            </div>

            {renderedImages.length > 1 && (
              <div className="max-h-32 space-y-1 overflow-y-auto border-t border-line/60 pt-2">
                {renderedImages.map((img) => (
                  <div key={img.name} className="flex items-center justify-between text-[11px]">
                    <span className="truncate text-ink">Page {img.pageNumber}</span>
                    <button
                      type="button"
                      onClick={() => downloadBlob(img.blob, img.name)}
                      className="ml-2 shrink-0 font-semibold text-accent hover:underline"
                    >
                      {formatBytes(img.blob.size)}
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
