import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Download, Trash2 } from 'lucide-react';
import type { ArtifactRef, ToolDef } from '../types/app';
import { renderTextOverlayPng, runFFmpeg } from '../engines/media/ffmpeg';
import { buildOutputFileName, downloadBlob, formatBytes, uid } from '../engines/utils';
import { Dropzone } from '../components/Dropzone';

interface VideoEditorToolProps {
  tool: ToolDef;
  initialFiles: File[];
  onComplete: (artifact: ArtifactRef, tool: ToolDef) => void;
}

const CANVAS_PRESETS = [
  { id: '16:9', label: '16:9 (1280×720)', w: 1280, h: 720 },
  { id: '9:16', label: '9:16 (720×1280)', w: 720, h: 1280 },
  { id: '1:1', label: '1:1 (720×720)', w: 720, h: 720 },
] as const;

export function VideoEditorTool({ tool, initialFiles, onComplete }: VideoEditorToolProps) {
  const [clips, setClips] = useState<File[]>(initialFiles);
  const [musicFile, setMusicFile] = useState<File | null>(null);
  const [canvasId, setCanvasId] = useState<'16:9' | '9:16' | '1:1'>('16:9');
  const [bgColor, setBgColor] = useState('#0b1311');
  const [caption, setCaption] = useState('');
  const [captionPos, setCaptionPos] = useState<'top' | 'center' | 'bottom'>('bottom');
  const [working, setWorking] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMsg, setStatusMsg] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ArtifactRef | null>(null);

  useEffect(() => {
    if (initialFiles.length > 0) setClips(initialFiles);
  }, [initialFiles]);

  useEffect(() => {
    setResult(null);
    setError(null);
  }, [clips, canvasId, bgColor, caption, captionPos, musicFile]);

  const move = (idx: number, dir: -1 | 1) => {
    setClips((prev) => {
      const next = [...prev];
      const target = idx + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  const handleExport = async () => {
    if (clips.length === 0) return;
    const emptyClip = clips.find((f) => f.size === 0);
    if (emptyClip) {
      setError(`"${emptyClip.name}" is empty.`);
      return;
    }
    if (musicFile && musicFile.size === 0) {
      setError(`"${musicFile.name}" is empty.`);
      return;
    }
    setWorking(true);
    setProgress(0);
    setError(null);
    setResult(null);

    try {
      const getExt = (name: string, fallback: string) => {
        const dotIdx = name.lastIndexOf('.');
        return dotIdx >= 0 && dotIdx < name.length - 1
          ? name.slice(dotIdx + 1).toLowerCase()
          : fallback;
      };
      const canvas = CANVAS_PRESETS.find((c) => c.id === canvasId) ?? CANVAS_PRESETS[0];
      const hex = bgColor.replace('#', '0x');
      const inputs: { name: string; file: Blob }[] = clips.map((f, i) => ({
        name: `clip_${i}.${getExt(f.name, 'mp4')}`,
        file: f,
      }));

      let musicIdx: number | null = null;
      if (musicFile) {
        musicIdx = inputs.length;
        inputs.push({
          name: `music.${getExt(musicFile.name, 'mp3')}`,
          file: musicFile,
        });
      }

      let captionIdx: number | null = null;
      if (caption.trim()) {
        captionIdx = inputs.length;
        const png = await renderTextOverlayPng(caption.trim(), {
          fontSize: 40,
          color: '#ffffff',
          bgOpacity: 0.55,
          width: Math.min(canvas.w - 40, 880),
          height: 180,
        });
        inputs.push({ name: 'caption.png', file: png });
      }

      const normParts = clips.map(
        (_, i) =>
          `[${i}:v]scale=${canvas.w}:${canvas.h}:force_original_aspect_ratio=decrease,pad=${canvas.w}:${canvas.h}:(ow-iw)/2:(oh-ih)/2:color=${hex},setsar=1,fps=30,format=yuv420p[v${i}]`
      );
      const concatInputs = clips.map((_, i) => `[v${i}]`).join('');
      const parts = [...normParts, `${concatInputs}concat=n=${clips.length}:v=1:a=0[vcat]`];

      let finalVideoLabel = '[vcat]';
      if (captionIdx !== null) {
        const yExpr = captionPos === 'top' ? '28' : captionPos === 'center' ? '(H-h)/2' : 'H-h-28';
        parts.push(`[${captionIdx}:v][vcat]scale2ref=w=min(iw\\,main_w*0.9):h=ow/mdar[cap][base]`);
        parts.push(`[base][cap]overlay=(W-w)/2:${yExpr}[vout]`);
        finalVideoLabel = '[vout]';
      }

      const args: string[] = ['-y'];
      inputs.forEach((inp) => args.push('-i', inp.name));
      args.push('-filter_complex', parts.join(';'), '-map', finalVideoLabel);

      if (musicIdx !== null) {
        args.push('-map', `${musicIdx}:a`, '-c:a', 'aac', '-shortest');
      } else {
        args.push('-an');
      }

      args.push('-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', 'output.mp4');

      const blob = await runFFmpeg({
        inputs,
        outputName: 'output.mp4',
        outputMime: 'video/mp4',
        args,
        onProgress: setProgress,
        onStatus: setStatusMsg,
      });

      const cfg = `editor_${canvasId.replace(':', 'x')}_${clips.length}_clips`;
      const name = buildOutputFileName(clips[0].name, cfg, 'mp4');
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
      setError(err instanceof Error ? err.message : 'Video export failed.');
    } finally {
      setWorking(false);
      setStatusMsg('');
    }
  };

  return (
    <div className="space-y-5">
      <section className="space-y-2.5">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-accent">
          1 · Source (Timeline clips)
        </p>
        <Dropzone
          accept="video/*"
          multiple
          compact={clips.length > 0}
          label={clips.length > 0 ? 'Add more clips to timeline' : 'Drop one or more video clips'}
          sublabel="Combine clips, pick canvas ratio, add music & captions locally"
          onFiles={(added) => setClips((prev) => [...prev, ...added])}
        />

        {clips.length > 0 && (
          <div className="space-y-1.5">
            {clips.map((f, i) => (
              <div key={`${f.name}-${i}`} className="flex items-center justify-between gap-2 rounded-xl border border-line bg-bg/50 px-3 py-2 text-xs">
                <span className="truncate font-semibold text-ink">
                  Clip {i + 1} · {f.name}
                </span>
                <div className="flex shrink-0 items-center gap-1">
                  <button type="button" disabled={i === 0} onClick={() => move(i, -1)} className="rounded border border-line bg-surface p-1 text-muted disabled:opacity-40"><ArrowUp className="h-3 w-3" /></button>
                  <button type="button" disabled={i === clips.length - 1} onClick={() => move(i, 1)} className="rounded border border-line bg-surface p-1 text-muted disabled:opacity-40"><ArrowDown className="h-3 w-3" /></button>
                  <button type="button" onClick={() => setClips((prev) => prev.filter((_, idx) => idx !== i))} className="rounded border border-line bg-surface p-1 text-muted hover:text-red-500"><Trash2 className="h-3 w-3" /></button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {error && <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-600 dark:text-red-300">{error}</div>}

      <section className="space-y-3">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-muted">2 · Adjust</p>
        <div className="space-y-3 rounded-2xl border border-line bg-bg/50 p-4 text-xs">
          <div className="grid grid-cols-3 gap-1.5">
            {CANVAS_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setCanvasId(p.id)}
                className={`rounded-xl border px-2 py-2 font-semibold ${
                  canvasId === p.id ? 'border-accent bg-soft text-accent' : 'border-line bg-surface text-muted'
                }`}
              >
                {p.id}
              </button>
            ))}
          </div>

          <label className="flex items-center justify-between">
            <span className="text-muted">Canvas background</span>
            <input type="color" value={bgColor} onChange={(e) => setBgColor(e.target.value)} className="h-7 w-10 rounded border border-line bg-surface" />
          </label>

          <div className="space-y-1.5">
            <span className="text-muted">Optional caption overlay</span>
            <input
              type="text"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Title or subtitle..."
              className="h-9 w-full rounded-lg border border-line bg-surface px-2.5 text-ink"
            />
            {caption.trim() && (
              <div className="grid grid-cols-3 gap-1.5">
                {(['top', 'center', 'bottom'] as const).map((pos) => (
                  <button
                    key={pos}
                    type="button"
                    onClick={() => setCaptionPos(pos)}
                    className={`rounded-lg border py-1 font-semibold capitalize ${
                      captionPos === pos ? 'border-accent bg-soft text-accent' : 'border-line bg-surface text-muted'
                    }`}
                  >
                    {pos}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <span className="text-muted">Optional soundtrack</span>
            {!musicFile ? (
              <Dropzone compact accept="audio/*" label="Add background audio" sublabel="MP3, WAV, M4A, OGG" onFiles={(f) => setMusicFile(f[0])} />
            ) : (
              <div className="flex items-center justify-between rounded-lg border border-line bg-soft/40 px-3 py-1.5">
                <span className="truncate font-medium text-ink">{musicFile.name}</span>
                <button type="button" onClick={() => setMusicFile(null)} className="text-[11px] font-semibold text-accent">Remove</button>
              </div>
            )}
          </div>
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
        <button type="button" disabled={clips.length === 0 || working} onClick={handleExport} className="flex h-12 w-full items-center justify-center rounded-xl bg-accent px-4 text-sm font-semibold text-on disabled:bg-raise disabled:text-muted">
          {working ? 'Rendering project...' : 'Export Video (MP4)'}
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
