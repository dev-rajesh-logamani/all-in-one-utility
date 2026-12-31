import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import type { ArtifactRef, ToolDef } from '../types/app';
import { runFFmpeg } from '../engines/media/ffmpeg';
import { buildOutputFileName, downloadBlob, formatBytes, uid } from '../engines/utils';
import { Dropzone } from '../components/Dropzone';

interface VideoRestoreToolsProps {
  tool: ToolDef;
  initialFiles: File[];
  onComplete: (artifact: ArtifactRef, tool: ToolDef) => void;
}

export function VideoRestoreTools({ tool, initialFiles, onComplete }: VideoRestoreToolsProps) {
  const [file, setFile] = useState<File | null>(initialFiles[0] ?? null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [vidW, setVidW] = useState(1280);
  const [vidH, setVidH] = useState(720);

  // Remove logo region (%)
  const [boxX, setBoxX] = useState(70);
  const [boxY, setBoxY] = useState(78);
  const [boxW, setBoxW] = useState(24);
  const [boxH, setBoxH] = useState(14);
  const [maskMode, setMaskMode] = useState<'delogo' | 'blur'>('delogo');

  // Stabilize strength
  const [strength, setStrength] = useState<'light' | 'medium' | 'strong'>('medium');

  const [working, setWorking] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMsg, setStatusMsg] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ArtifactRef | null>(null);

  useEffect(() => {
    if (initialFiles[0] && initialFiles[0] !== file) setFile(initialFiles[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFiles]);

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      setVidW(1280);
      setVidH(720);
      setResult(null);
      setError(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    setVidW(1280);
    setVidH(720);
    setResult(null);
    setError(null);
    if (file.size === 0) {
      setError('The selected video file is empty.');
    }
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const handleRun = async () => {
    if (!file) return;
    if (file.size === 0) {
      setError('The selected video file is empty.');
      return;
    }
    setWorking(true);
    setProgress(0);
    setError(null);
    setResult(null);

    try {
      const ext = (() => {
        const dotIdx = file.name.lastIndexOf('.');
        return dotIdx >= 0 && dotIdx < file.name.length - 1
          ? file.name.slice(dotIdx + 1).toLowerCase()
          : 'mp4';
      })();
      const inName = `input.${ext}`;
      const outName = 'output.mp4';
      let vf = '';
      let config = '';

      if (tool.id === 'remove-logo') {
        if (vidW < 12 || vidH < 12) {
          throw new Error('Video dimensions are too small for logo removal (minimum 12×12 px).');
        }
        const px = Math.max(2, Math.min(vidW - 10, Math.round((vidW * boxX) / 100)));
        const py = Math.max(2, Math.min(vidH - 10, Math.round((vidH * boxY) / 100)));
        const pw = Math.max(8, Math.min(vidW - px - 2, Math.round((vidW * boxW) / 100)));
        const ph = Math.max(8, Math.min(vidH - py - 2, Math.round((vidH * boxH) / 100)));
        config = maskMode === 'delogo' ? 'delogo' : 'logo_blur';
        vf =
          maskMode === 'delogo'
            ? `delogo=x=${px}:y=${py}:w=${pw}:h=${ph},scale=trunc(iw/2)*2:trunc(ih/2)*2`
            : `split[a][b];[b]crop=${pw}:${ph}:${px}:${py},boxblur=12:2[bl];[a][bl]overlay=${px}:${py},scale=trunc(iw/2)*2:trunc(ih/2)*2[vout]`;
      } else {
        const range = strength === 'light' ? 12 : strength === 'medium' ? 24 : 40;
        config = `stabilized_${strength}`;
        vf = `deshake=rx=${range}:ry=${range}:edge=mirror,scale=trunc(iw/2)*2:trunc(ih/2)*2`;
      }

      const isBlur = tool.id === 'remove-logo' && maskMode === 'blur';
      const args = [
        '-y',
        '-i', inName,
        ...(isBlur ? ['-filter_complex', vf] : ['-vf', vf]),
        '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
        '-map', isBlur ? '[vout]' : '0:v', '-map', '0:a?', '-c:a', 'aac',
        outName,
      ];

      const blob = await runFFmpeg({
        inputs: [{ name: inName, file }],
        outputName: outName,
        outputMime: 'video/mp4',
        args,
        onProgress: setProgress,
        onStatus: setStatusMsg,
      });

      const name = buildOutputFileName(file.name, config, 'mp4');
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
      setError(err instanceof Error ? err.message : 'Processing failed.');
    } finally {
      setWorking(false);
      setStatusMsg('');
    }
  };

  return (
    <div className="space-y-5">
      <section className="space-y-2.5">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-accent">1 · Source</p>
        {!file ? (
          <Dropzone accept="video/*" label="Drop a video file" sublabel="Processed offline via FFmpeg.wasm" onFiles={(f) => setFile(f[0])} />
        ) : (
          <div className="space-y-2">
            {previewUrl && (
              <div className="relative overflow-hidden rounded-2xl border border-line bg-black">
                <video
                  src={previewUrl}
                  controls
                  playsInline
                  onLoadedMetadata={(e) => {
                    if (e.currentTarget.videoWidth) setVidW(e.currentTarget.videoWidth);
                    if (e.currentTarget.videoHeight) setVidH(e.currentTarget.videoHeight);
                  }}
                  className="max-h-52 w-full object-contain"
                />
                {tool.id === 'remove-logo' && (
                  <div
                    style={{
                      left: `${boxX}%`,
                      top: `${boxY}%`,
                      width: `${boxW}%`,
                      height: `${boxH}%`,
                    }}
                    className="pointer-events-none absolute border-2 border-dashed border-red-400 bg-red-500/20"
                  />
                )}
              </div>
            )}
            <div className="flex items-center justify-between rounded-xl border border-line bg-bg/60 px-3 py-2 text-xs">
              <span className="truncate font-semibold text-ink">{file.name} ({vidW}×{vidH})</span>
              <button type="button" onClick={() => setFile(null)} className="rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] text-muted">Change</button>
            </div>
          </div>
        )}
      </section>

      {error && <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-600 dark:text-red-300">{error}</div>}

      <section className="space-y-3">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-muted">2 · Adjust</p>
        <div className="space-y-3 rounded-2xl border border-line bg-bg/50 p-4 text-xs">
          {tool.id === 'remove-logo' ? (
            <>
              <div className="grid grid-cols-2 gap-2">
                {(['delogo', 'blur'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMaskMode(m)}
                    className={`rounded-xl border py-2 font-semibold capitalize ${
                      maskMode === m ? 'border-accent bg-soft text-accent' : 'border-line bg-surface text-muted'
                    }`}
                  >
                    {m === 'delogo' ? 'Inpaint (delogo)' : 'Smooth Blur'}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-muted">X · {boxX}%</span>
                  <input type="range" min={1} max={90} value={boxX} onChange={(e) => setBoxX(Number(e.target.value))} className="calm-range w-full" />
                </label>
                <label className="space-y-1">
                  <span className="text-muted">Y · {boxY}%</span>
                  <input type="range" min={1} max={90} value={boxY} onChange={(e) => setBoxY(Number(e.target.value))} className="calm-range w-full" />
                </label>
                <label className="space-y-1">
                  <span className="text-muted">Width · {boxW}%</span>
                  <input type="range" min={5} max={60} value={boxW} onChange={(e) => setBoxW(Number(e.target.value))} className="calm-range w-full" />
                </label>
                <label className="space-y-1">
                  <span className="text-muted">Height · {boxH}%</span>
                  <input type="range" min={5} max={50} value={boxH} onChange={(e) => setBoxH(Number(e.target.value))} className="calm-range w-full" />
                </label>
              </div>
            </>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              {(['light', 'medium', 'strong'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStrength(s)}
                  className={`rounded-xl border py-2 font-semibold capitalize ${
                    strength === s ? 'border-accent bg-soft text-accent' : 'border-line bg-surface text-muted'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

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
        <button type="button" disabled={!file || working} onClick={handleRun} className="flex h-12 w-full items-center justify-center rounded-xl bg-accent px-4 text-sm font-semibold text-on disabled:bg-raise disabled:text-muted">
          {working ? 'Processing offline...' : `Run ${tool.title}`}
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
