import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import type { ArtifactRef, ToolDef } from '../types/app';
import { runFFmpeg } from '../engines/media/ffmpeg';
import { buildOutputFileName, downloadBlob, formatBytes, uid } from '../engines/utils';
import { Dropzone } from '../components/Dropzone';

interface AudioConverterToolProps {
  tool: ToolDef;
  initialFiles: File[];
  onComplete: (artifact: ArtifactRef, tool: ToolDef) => void;
}

const AUDIO_FORMATS = [
  { ext: 'mp3', mime: 'audio/mpeg', label: 'MP3' },
  { ext: 'wav', mime: 'audio/wav', label: 'WAV' },
  { ext: 'm4a', mime: 'audio/mp4', label: 'M4A' },
  { ext: 'ogg', mime: 'audio/ogg', label: 'OGG' },
  { ext: 'flac', mime: 'audio/flac', label: 'FLAC' },
  { ext: 'm4r', mime: 'audio/x-m4r', label: 'Ringtone (M4R)' },
] as const;

export function AudioConverterTool({ tool, initialFiles, onComplete }: AudioConverterToolProps) {
  const [file, setFile] = useState<File | null>(initialFiles[0] ?? null);
  const [format, setFormat] = useState('mp3');
  const [bitrate, setBitrate] = useState('192k');
  const [channels, setChannels] = useState('2');
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [album, setAlbum] = useState('');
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
      setError('The selected file is empty.');
      return;
    }
    setWorking(true);
    setProgress(0);
    setError(null);
    setResult(null);

    try {
      const dotIdx = file.name.lastIndexOf('.');
      const inExt =
        dotIdx >= 0 && dotIdx < file.name.length - 1
          ? file.name.slice(dotIdx + 1).toLowerCase()
          : 'mp3';
      const inName = `input.${inExt}`;
      const outName = `output.${format === 'm4r' ? 'm4a' : format}`;
      const spec = AUDIO_FORMATS.find((f) => f.ext === format) ?? AUDIO_FORMATS[0];

      const args: string[] = ['-y', '-i', inName, '-vn', '-ac', channels];
      if (format === 'm4r') args.push('-t', '40');
      if (format !== 'wav' && format !== 'flac') args.push('-b:a', bitrate);
      if (title.trim()) args.push('-metadata', `title=${title.trim()}`);
      if (artist.trim()) args.push('-metadata', `artist=${artist.trim()}`);
      if (album.trim()) args.push('-metadata', `album=${album.trim()}`);
      if (format === 'm4r') args.push('-f', 'ipod');
      args.push(outName);

      const blob = await runFFmpeg({
        inputs: [{ name: inName, file }],
        outputName: outName,
        outputMime: spec.mime,
        args,
        onProgress: setProgress,
        onStatus: setStatusMsg,
      });

      const cfg = format === 'wav' || format === 'flac'
        ? `${format}_${channels}ch`
        : `${format}_${bitrate}_${channels}ch`;
      const name = buildOutputFileName(file.name, cfg, format);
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
      setError(err instanceof Error ? err.message : 'Audio conversion failed.');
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
            accept="audio/*,video/*"
            label="Drop any audio or video file"
            sublabel="Converts locally via FFmpeg.wasm with metadata tags"
            onFiles={(files) => setFile(files[0])}
          />
        ) : (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-line bg-bg/60 px-3.5 py-2.5 text-xs">
            <div className="min-w-0">
              <p className="truncate font-semibold text-ink">{file.name}</p>
              <p className="text-[11px] text-muted">{formatBytes(file.size)}</p>
            </div>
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

      <section className="space-y-3">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-muted">2 · Adjust</p>
        <div className="space-y-3 rounded-2xl border border-line bg-bg/50 p-4 text-xs">
          <div className="grid grid-cols-3 gap-1.5">
            {AUDIO_FORMATS.map((f) => (
              <button
                key={f.ext}
                type="button"
                onClick={() => setFormat(f.ext)}
                className={`rounded-xl border px-2 py-2 font-semibold ${
                  format === f.ext ? 'border-accent bg-soft text-accent' : 'border-line bg-surface text-muted'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-muted">Bitrate</span>
              <select
                value={bitrate}
                disabled={format === 'wav' || format === 'flac'}
                onChange={(e) => setBitrate(e.target.value)}
                className="h-9 w-full rounded-lg border border-line bg-surface px-2.5 text-ink disabled:opacity-50"
              >
                <option value="64k">64 kbps (Economy)</option>
                <option value="128k">128 kbps (Standard)</option>
                <option value="192k">192 kbps (Good)</option>
                <option value="320k">320 kbps (Best)</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-muted">Channels</span>
              <select
                value={channels}
                onChange={(e) => setChannels(e.target.value)}
                className="h-9 w-full rounded-lg border border-line bg-surface px-2.5 text-ink"
              >
                <option value="2">Stereo (2 ch)</option>
                <option value="1">Mono (1 ch)</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-1">
            <input type="text" placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} className="h-8 rounded-lg border border-line bg-surface px-2 text-ink" />
            <input type="text" placeholder="Artist" value={artist} onChange={(e) => setArtist(e.target.value)} className="h-8 rounded-lg border border-line bg-surface px-2 text-ink" />
            <input type="text" placeholder="Album" value={album} onChange={(e) => setAlbum(e.target.value)} className="h-8 rounded-lg border border-line bg-surface px-2 text-ink" />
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
        <button type="button" disabled={!file || working} onClick={handleConvert} className="flex h-12 w-full items-center justify-center rounded-xl bg-accent px-4 text-sm font-semibold text-on disabled:bg-raise disabled:text-muted">
          {working ? 'Converting offline...' : `Convert to ${format.toUpperCase()}`}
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
