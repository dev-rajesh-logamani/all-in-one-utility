import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import type { ArtifactRef, ToolDef } from '../types/app';
import { runFFmpeg } from '../engines/media/ffmpeg';
import { buildOutputFileName, downloadBlob, formatBytes, uid } from '../engines/utils';
import { Dropzone } from '../components/Dropzone';

interface VideoConverterToolProps {
  tool: ToolDef;
  initialFiles: File[];
  onComplete: (artifact: ArtifactRef, tool: ToolDef) => void;
}

const VIDEO_TARGETS = [
  { ext: 'mp4', mime: 'video/mp4', label: 'MP4' },
  { ext: 'webm', mime: 'video/webm', label: 'WebM' },
  { ext: 'mkv', mime: 'video/x-matroska', label: 'MKV' },
  { ext: 'mov', mime: 'video/quicktime', label: 'MOV' },
  { ext: 'avi', mime: 'video/x-msvideo', label: 'AVI' },
  { ext: 'gif', mime: 'image/gif', label: 'GIF' },
  { ext: 'mp3', mime: 'audio/mpeg', label: 'MP3 (Audio)' },
] as const;

export function VideoConverterTool({ tool, initialFiles, onComplete }: VideoConverterToolProps) {
  const [file, setFile] = useState<File | null>(initialFiles[0] ?? null);
  const [target, setTarget] = useState('mp4');
  const [resolution, setResolution] = useState<'source' | '1080' | '720' | '480'>('source');
  const [crf, setCrf] = useState(26);
  const [working, setWorking] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMsg, setStatusMsg] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ArtifactRef | null>(null);

  useEffect(() => {
    if (initialFiles[0] && initialFiles[0] !== file) {
      setFile(initialFiles[0]);
      setResult(null);
      setError(null);
      setProgress(0);
      setStatusMsg('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFiles]);

  const handleConvert = async () => {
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
      const dotIdx = file.name.lastIndexOf('.');
      const inExt = dotIdx >= 0 && dotIdx < file.name.length - 1 ? file.name.slice(dotIdx + 1).toLowerCase() : 'mp4';
      const inName = `input.${inExt}`;
      const outName = `output.${target}`;
      const spec = VIDEO_TARGETS.find((t) => t.ext === target) ?? VIDEO_TARGETS[0];

      const args: string[] = ['-y', '-i', inName];
      if (target === 'mp3') {
        args.push('-vn', '-b:a', '192k', outName);
      } else if (target === 'gif') {
        const w = resolution === 'source' ? 480 : Number(resolution);
        args.push(
          '-vf',
          `fps=12,scale=${w}:-1:flags=lanczos,split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse`,
          outName
        );
      } else {
        args.push(
          '-vf',
          resolution === 'source' ? 'scale=trunc(iw/2)*2:trunc(ih/2)*2' : `scale=-2:${resolution}`
        );
        if (target === 'webm') {
          args.push('-c:v', 'libvpx', '-b:v', '1M', '-c:a', 'libvorbis', outName);
        } else {
          args.push(
            '-c:v',
            'libx264',
            '-preset',
            'ultrafast',
            '-crf',
            String(crf),
            '-pix_fmt',
            'yuv420p',
            '-c:a',
            'aac',
            outName
          );
        }
      }

      const blob = await runFFmpeg({
        inputs: [{ name: inName, file }],
        outputName: outName,
        outputMime: spec.mime,
        args,
        onProgress: setProgress,
        onStatus: setStatusMsg,
      });

      const cfg =
        target === 'mp3'
          ? 'audio_mp3_192k'
          : target === 'gif'
          ? `gif_w${resolution === 'source' ? '480' : resolution}`
          : target === 'webm'
          ? `webm_${resolution === 'source' ? 'orig' : `${resolution}p`}_1m`
          : `${target}_${resolution === 'source' ? 'orig' : `${resolution}p`}_crf${crf}`;
      const name = buildOutputFileName(file.name, cfg, target);

      const art: ArtifactRef = {
        id: uid('art'),
        name,
        mimeType: spec.mime,
        size: blob.size,
        blob,
        toolId: tool.id,
        createdAt: Date.now(),
      };
      setResult(art);
      onComplete(art, tool);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Video conversion failed.');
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
          <Dropzone
            accept="video/*"
            label="Drop a video file"
            sublabel="Transcode locally to MP4, WebM, MKV, MOV, AVI, GIF or extract MP3"
            onFiles={(files) => setFile(files[0])}
          />
        ) : (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-line bg-bg/60 px-3.5 py-2.5 text-xs">
            <div className="min-w-0">
              <p className="truncate font-semibold text-ink">{file.name}</p>
              <p className="text-[11px] text-muted">{formatBytes(file.size)}</p>
            </div>
            <button type="button" onClick={() => { setFile(null); setResult(null); setError(null); }} className="rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] text-muted">Change</button>
          </div>
        )}
      </section>

      {error && <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-600 dark:text-red-300">{error}</div>}

      <section className="space-y-3">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-muted">2 · Adjust</p>
        <div className="space-y-3 rounded-2xl border border-line bg-bg/50 p-4 text-xs">
          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
            {VIDEO_TARGETS.map((t) => (
              <button
                key={t.ext}
                type="button"
                onClick={() => setTarget(t.ext)}
                className={`rounded-xl border px-2 py-2 font-semibold ${
                  target === t.ext ? 'border-accent bg-soft text-accent' : 'border-line bg-surface text-muted'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {target !== 'mp3' && (
            <div className="grid grid-cols-4 gap-1.5">
              {([
                { id: 'source', label: 'Original' },
                { id: '1080', label: '1080p' },
                { id: '720', label: '720p' },
                { id: '480', label: '480p' },
              ] as const).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setResolution(r.id)}
                  className={`rounded-xl border py-1.5 font-semibold ${
                    resolution === r.id ? 'border-accent bg-soft text-accent' : 'border-line bg-surface text-muted'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          )}

          {target !== 'mp3' && target !== 'gif' && target !== 'webm' && (
            <label className="block space-y-1">
              <div className="flex justify-between">
                <span className="text-muted">Quality (CRF · lower = sharper)</span>
                <span className="font-mono font-semibold text-ink">{crf}</span>
              </div>
              <input type="range" min={18} max={36} value={crf} onChange={(e) => setCrf(Number(e.target.value))} className="calm-range w-full" />
            </label>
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
        <button type="button" disabled={!file || working} onClick={handleConvert} className="flex h-12 w-full items-center justify-center rounded-xl bg-accent px-4 text-sm font-semibold text-on disabled:bg-raise disabled:text-muted">
          {working ? 'Converting offline...' : `Convert to ${target.toUpperCase()}`}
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
