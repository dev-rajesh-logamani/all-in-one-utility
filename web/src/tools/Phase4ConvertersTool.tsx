import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import type { ArtifactRef, ToolDef } from '../types/app';
import {
  convertDocumentGeneric,
  excelToPdf,
  pdfToExcel,
  pdfToHtml,
  pdfToWord,
  pptToPdf,
  wordToPdf,
  type DocTargetFormat,
} from '../engines/office/office';
import { convertFontFile } from '../engines/font/woff';
import { convertEbookFile } from '../engines/ebook/epub';
import { downloadBlob, formatBytes, uid } from '../engines/utils';
import { Dropzone } from '../components/Dropzone';

interface Phase4ConvertersToolProps {
  tool: ToolDef;
  initialFiles: File[];
  onComplete: (artifact: ArtifactRef, tool: ToolDef) => void;
}

export function Phase4ConvertersTool({
  tool,
  initialFiles,
  onComplete,
}: Phase4ConvertersToolProps) {
  const [file, setFile] = useState<File | null>(initialFiles[0] ?? null);
  const [docTarget, setDocTarget] = useState<DocTargetFormat>('pdf');
  const [fontTarget, setFontTarget] = useState<'woff' | 'ttf' | 'otf'>('woff');
  const [ebookTarget, setEbookTarget] = useState<'html' | 'txt' | 'pdf' | 'epub'>('pdf');
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ArtifactRef | null>(null);

  useEffect(() => {
    if (initialFiles[0] && initialFiles[0] !== file) {
      setFile(initialFiles[0]);
      setResult(null);
      setError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFiles]);

  const handleRun = async () => {
    if (!file) return;
    if (file.size === 0) {
      setError('The selected file is empty.');
      return;
    }
    setWorking(true);
    setError(null);
    setResult(null);

    try {
      let out: { name: string; blob: Blob };
      switch (tool.id) {
        case 'pdf-to-word':
          out = await pdfToWord(file);
          break;
        case 'pdf-to-excel':
          out = await pdfToExcel(file);
          break;
        case 'pdf-to-html':
          out = await pdfToHtml(file);
          break;
        case 'word-to-pdf':
          out = await wordToPdf(file);
          break;
        case 'excel-to-pdf':
          out = await excelToPdf(file);
          break;
        case 'ppt-to-pdf':
          out = await pptToPdf(file);
          break;
        case 'document-converter':
          out = await convertDocumentGeneric(file, docTarget);
          break;
        case 'font-converter':
          out = await convertFontFile(file, fontTarget);
          break;
        case 'ebook-converter':
          out = await convertEbookFile(file, ebookTarget);
          break;
        default:
          throw new Error('Unsupported converter.');
      }

      const art: ArtifactRef = {
        id: uid('art'),
        name: out.name,
        mimeType: out.blob.type,
        size: out.blob.size,
        blob: out.blob,
        toolId: tool.id,
        createdAt: Date.now(),
      };
      setResult(art);
      onComplete(art, tool);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Conversion failed.');
    } finally {
      setWorking(false);
    }
  };

  return (
    <div className="space-y-5">
      <section className="space-y-2.5">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-accent">1 · Source</p>
        {!file ? (
          <Dropzone
            accept={tool.accept}
            label={`Drop a file for ${tool.title}`}
            sublabel="Best-effort offline conversion — zero uploads"
            onFiles={(f) => setFile(f[0])}
          />
        ) : (
          <div className="flex items-center justify-between rounded-xl border border-line bg-bg/60 px-3.5 py-2.5 text-xs">
            <span className="truncate font-semibold text-ink">
              {file.name} ({formatBytes(file.size)})
            </span>
            <button
              type="button"
              onClick={() => {
                setFile(null);
                setResult(null);
                setError(null);
              }}
              className="rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] text-muted"
            >
              Change
            </button>
          </div>
        )}
      </section>

      {error && <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-600 dark:text-red-300">{error}</div>}

      <section className="space-y-2.5">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-muted">2 · Adjust</p>
        <div className="space-y-2.5 rounded-2xl border border-line bg-bg/50 p-4 text-xs">
          {tool.id === 'document-converter' && (
            <div className="grid grid-cols-5 gap-1.5">
              {(['pdf', 'docx', 'html', 'md', 'txt'] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => setDocTarget(fmt)}
                  className={`rounded-xl border py-2 font-semibold uppercase ${
                    docTarget === fmt ? 'border-accent bg-soft text-accent' : 'border-line bg-surface text-muted'
                  }`}
                >
                  {fmt}
                </button>
              ))}
            </div>
          )}

          {tool.id === 'font-converter' && (
            <div className="space-y-2">
              <div className="grid grid-cols-3 gap-2">
                {(['woff', 'ttf', 'otf'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setFontTarget(fmt)}
                    className={`rounded-xl border py-2 font-semibold uppercase ${
                      fontTarget === fmt ? 'border-accent bg-soft text-accent' : 'border-line bg-surface text-muted'
                    }`}
                  >
                    {fmt}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-muted">
                Offline SFNT (TTF/OTF) ↔ WOFF v1 table compression.
              </p>
            </div>
          )}

          {tool.id === 'ebook-converter' && (
            <div className="grid grid-cols-4 gap-1.5">
              {(['pdf', 'epub', 'html', 'txt'] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => setEbookTarget(fmt)}
                  className={`rounded-xl border py-2 font-semibold uppercase ${
                    ebookTarget === fmt ? 'border-accent bg-soft text-accent' : 'border-line bg-surface text-muted'
                  }`}
                >
                  {fmt}
                </button>
              ))}
            </div>
          )}

          {tool.id !== 'document-converter' &&
            tool.id !== 'font-converter' &&
            tool.id !== 'ebook-converter' && (
              <p className="text-[11px] text-muted">
                Uses local best-effort offline parsing/rendering ({tool.outputLabel}). Complex
                Office layouts or embedded images may be simplified.
              </p>
            )}
        </div>
      </section>

      <section className="space-y-2.5">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-muted">3 · Export</p>
        <button
          type="button"
          disabled={!file || working}
          onClick={handleRun}
          className="flex h-12 w-full items-center justify-center rounded-xl bg-accent px-4 text-sm font-semibold text-on disabled:bg-raise disabled:text-muted"
        >
          {working ? 'Converting offline...' : `Run ${tool.title}`}
        </button>

        {result && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-accent/40 bg-soft/60 px-3.5 py-2.5">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-ink">{result.name}</p>
              <p className="text-[11px] text-muted">{formatBytes(result.size)} · Ready</p>
            </div>
            <button type="button" onClick={() => downloadBlob(result.blob, result.name)} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-on">
              <Download className="h-3.5 w-3.5" /> Save
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
