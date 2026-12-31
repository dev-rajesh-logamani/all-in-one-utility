import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Download, Trash2 } from 'lucide-react';
import type { ArtifactRef, ToolDef } from '../types/app';
import { runFFmpeg } from '../engines/media/ffmpeg';
import { buildOutputFileName, downloadBlob, formatBytes, uid } from '../engines/utils';
import { Dropzone } from '../components/Dropzone';

interface MergeVideosToolProps {
  tool: ToolDef;
  initialFiles: File[];
  onComplete: (artifact: ArtifactRef, tool: ToolDef) => void;
}

async function probeVideoDims(file: File): Promise<{ width: number; height: number }> {
  const url = URL.createObjectURL(file);
  try {
    return await new Promise<{ width: number; height: number }>((resolve) => {
      const video = document.createElement('video');
      video.preload = 'metadata';
      const done = (w: number, h: number) => {
        video.onloadedmetadata = null;
        video.onerror = null;
        const evenW = Math.max(2, Math.floor((w || 1280) / 2) * 2);
        const evenH = Math.max(2, Math.floor((h || 720) / 2) * 2);
        resolve({ width: evenW, height: evenH });
      };
      video.onloadedmetadata = () => done(video.videoWidth, video.videoHeight);
      video.onerror = () => done(1280, 720);
      video.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function MergeVideosTool({ tool, initialFiles, onComplete }: MergeVideosToolProps) {
  const [files, setFiles] = useState<File[]>(initialFiles);
  const [working, setWorking] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMsg, setStatusMsg] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ArtifactRef | null>(null);

  useEffect(() => {
    if (initialFiles.length > 0) {
      setFiles(initialFiles);
      setResult(null);
      setError(null);
      setProgress(0);
      setStatusMsg('');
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

  const handleMerge = async () => {
    if (files.length < 2) return;
    const emptyFile = files.find((f) => f.size === 0);
    if (emptyFile) {
      setError(`"${emptyFile.name}" is empty.`);
      return;
    }
    setWorking(true);
    setProgress(0);
    setError(null);
    setResult(null);

    try {
      const { width: targetW, height: targetH } = await probeVideoDims(files[0]);
      const inputs: { name: string; file: Blob }[] = files.map((f, i) => {
        const dotIdx = f.name.lastIndexOf('.');
        const ext = dotIdx >= 0 && dotIdx < f.name.length - 1 ? f.name.slice(dotIdx + 1).toLowerCase() : 'mp4';
        return { name: `in_${i}.${ext}`, file: f };
      });
      const inputArgs = inputs.flatMap((inp) => ['-i', inp.name]);
      const videoFilters = inputs.map(
        (_, i) =>
          `[${i}:v]scale=${targetW}:${targetH}:force_original_aspect_ratio=decrease,pad=${targetW}:${targetH}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30,format=yuv420p[v${i}]`
      );
      const audioFilters = inputs.map(
        (_, i) => `[${i}:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo[a${i}]`
      );
      const avConcatInputs = inputs.map((_, i) => `[v${i}][a${i}]`).join('');
      const vOnlyConcatInputs = inputs.map((_, i) => `[v${i}]`).join('');

      let blob: Blob;
      try {
        blob = await runFFmpeg({
          inputs,
          outputName: 'output.mp4',
          outputMime: 'video/mp4',
          args: [
            '-y',
            ...inputArgs,
            '-filter_complex',
            `${videoFilters.join(';')};${audioFilters.join(';')};${avConcatInputs}concat=n=${inputs.length}:v=1:a=1[outv][outa]`,
            '-map', '[outv]', '-map', '[outa]',
            '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac',
            '-movflags', '+faststart',
            'output.mp4',
          ],
          onProgress: setProgress,
          onStatus: setStatusMsg,
        });
      } catch {
        setStatusMsg('Some clips lack audio — retrying video-only merge...');
        blob = await runFFmpeg({
          inputs,
          outputName: 'output.mp4',
          outputMime: 'video/mp4',
          args: [
            '-y',
            ...inputArgs,
            '-filter_complex',
            `${videoFilters.join(';')};${vOnlyConcatInputs}concat=n=${inputs.length}:v=1:a=0[outv]`,
            '-map', '[outv]',
            '-an',
            '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
            '-movflags', '+faststart',
            'output.mp4',
          ],
          onProgress: setProgress,
          onStatus: setStatusMsg,
        });
      }

      const name = buildOutputFileName(files[0].name, `merged_${files.length}_clips`, 'mp4');
      const art: ArtifactRef = {
        id: uid('art'),
        name,
        mimeType: 'video/mp4',
        size: blob.size,
        blob,
        toolId: tool.id,
        createdAt: Date.now(),
      };
      setResult(art);
      onComplete(art, tool);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to merge videos.');
    } finally {
      setWorking(false);
      setStatusMsg('');
    }
  };

  return (
    <div className="space-y-5">
      <section className="space-y-2.5">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-accent">
          1 · Source
        </p>
        <Dropzone
          accept="video/*"
          multiple
          compact={files.length > 0}
          label={files.length > 0 ? 'Add more clips' : 'Drop 2 or more video clips'}
          sublabel="Best results with matching resolution & frame rate"
          onFiles={(added) => setFiles((prev) => [...prev, ...added])}
        />
        {files.length > 0 && (
          <div className="space-y-1.5">
            {files.map((f, i) => (
              <div key={`${f.name}-${i}`} className="flex items-center justify-between gap-2 rounded-xl border border-line bg-bg/50 px-3 py-2 text-xs">
                <span className="truncate font-medium text-ink">
                  {i + 1}. {f.name}
                </span>
                <div className="flex shrink-0 items-center gap-1">
                  <span className="mr-1 text-[11px] text-muted">{formatBytes(f.size)}</span>
                  <button type="button" disabled={i === 0} onClick={() => move(i, -1)} className="rounded border border-line bg-surface p-1 text-muted disabled:opacity-40"><ArrowUp className="h-3 w-3" /></button>
                  <button type="button" disabled={i === files.length - 1} onClick={() => move(i, 1)} className="rounded border border-line bg-surface p-1 text-muted disabled:opacity-40"><ArrowDown className="h-3 w-3" /></button>
                  <button type="button" onClick={() => setFiles((prev) => prev.filter((_, idx) => idx !== i))} className="rounded border border-line bg-surface p-1 text-muted hover:text-red-500"><Trash2 className="h-3 w-3" /></button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {error && <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-600 dark:text-red-300">{error}</div>}

      <section className="space-y-2.5">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-muted">3 · Export</p>
        {working && (
          <div className="space-y-1.5 rounded-xl border border-line bg-bg/60 p-3 text-[11px]">
            <div className="flex justify-between">
              <span className="text-muted">{statusMsg}</span>
              <span className="font-mono font-semibold text-accent">{Math.round(progress * 100)}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-raise">
              <div style={{ width: `${Math.round(progress * 100)}%` }} className="h-full rounded-full bg-accent" />
            </div>
          </div>
        )}
        <button
          type="button"
          disabled={files.length < 2 || working}
          onClick={handleMerge}
          className="flex h-12 w-full items-center justify-center rounded-xl bg-accent px-4 text-sm font-semibold text-on disabled:bg-raise disabled:text-muted"
        >
          {working ? 'Merging clips...' : `Merge ${files.length || ''} clips`}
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
