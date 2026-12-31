import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Download, Trash2 } from 'lucide-react';
import type { ArtifactRef, ToolDef } from '../types/app';
import { decodeAudioFile, encodeWav, joinAudioBuffers } from '../engines/audio/wav';
import { buildOutputFileName, downloadBlob, formatBytes, formatTime, uid } from '../engines/utils';
import { Dropzone } from '../components/Dropzone';

interface TrackItem {
  id: string;
  file: File;
  buffer: AudioBuffer;
  startSec: number;
  endSec: number;
}

interface AudioJoinerToolProps {
  tool: ToolDef;
  initialFiles: File[];
  onComplete: (artifact: ArtifactRef, tool: ToolDef) => void;
}

export function AudioJoinerTool({ tool, initialFiles, onComplete }: AudioJoinerToolProps) {
  const [tracks, setTracks] = useState<TrackItem[]>([]);
  const [crossfade, setCrossfade] = useState(0.5);
  const [loading, setLoading] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ArtifactRef | null>(null);

  const addFiles = async (files: File[]) => {
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const added: TrackItem[] = [];
      for (const f of files) {
        if (f.size === 0) {
          throw new Error(`"${f.name}" is empty.`);
        }
        const buf = await decodeAudioFile(f);
        added.push({
          id: uid('trk'),
          file: f,
          buffer: buf,
          startSec: 0,
          endSec: buf.duration,
        });
      }
      setTracks((prev) => [...prev, ...added]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not decode one of the audio files.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialFiles.length > 0) {
      void addFiles(initialFiles);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const move = (idx: number, dir: -1 | 1) => {
    setResult(null);
    setTracks((prev) => {
      const next = [...prev];
      const target = idx + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  const handleJoin = async () => {
    if (tracks.length === 0) return;
    setJoining(true);
    setError(null);
    try {
      const merged = await joinAudioBuffers(
        tracks.map((t) => ({ buffer: t.buffer, startSec: t.startSec, endSec: t.endSec })),
        crossfade
      );
      const blob = encodeWav(merged);
      const targetConfig =
        crossfade > 0
          ? `joined_${tracks.length}_tracks_xfade_${crossfade.toFixed(1)}s`
          : `joined_${tracks.length}_tracks`;
      const name = buildOutputFileName(tracks[0].file.name, targetConfig, 'wav');
      const artifact: ArtifactRef = {
        id: uid('art'),
        name,
        mimeType: 'audio/wav',
        size: blob.size,
        blob,
        toolId: tool.id,
        createdAt: Date.now(),
      };
      setResult(artifact);
      onComplete(artifact, tool);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to join audio tracks.');
    } finally {
      setJoining(false);
    }
  };

  const totalEst = tracks.reduce((sum, t, i) => {
    const dur = Math.max(0, t.endSec - t.startSec);
    const prevDur = i > 0 ? Math.max(0, tracks[i - 1].endSec - tracks[i - 1].startSec) : 0;
    return sum + dur - (i > 0 ? Math.min(crossfade, dur, prevDur) : 0);
  }, 0);

  return (
    <div className="space-y-5">
      <section className="space-y-2.5">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-accent">
          1 · Source
        </p>
        <Dropzone
          accept={tool.accept}
          multiple
          compact={tracks.length > 0}
          label={tracks.length > 0 ? 'Add more tracks' : 'Drop 2 or more audio files'}
          sublabel="MP3, WAV, M4A, OGG, FLAC — merged completely offline"
          onFiles={addFiles}
        />
      </section>

      {loading && <p className="text-xs text-muted">Decoding track(s)...</p>}
      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-600 dark:text-red-300">
          {error}
        </div>
      )}

      {tracks.length > 0 && (
        <section className="space-y-3">
          <p className="font-mono text-xs font-medium uppercase tracking-wider text-muted">
            2 · Adjust ({tracks.length} track{tracks.length > 1 ? 's' : ''})
          </p>

          <div className="space-y-2">
            {tracks.map((t, i) => (
              <div key={t.id} className="space-y-2 rounded-xl border border-line bg-bg/50 p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-ink">
                      {i + 1}. {t.file.name}
                    </p>
                    <p className="text-[11px] text-muted">
                      {formatTime(t.startSec)} – {formatTime(t.endSec)} ({formatBytes(t.file.size)})
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      disabled={i === 0}
                      onClick={() => move(i, -1)}
                      className="rounded-md border border-line bg-surface p-1 text-muted hover:text-ink disabled:opacity-40"
                      aria-label="Move up"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={i === tracks.length - 1}
                      onClick={() => move(i, 1)}
                      className="rounded-md border border-line bg-surface p-1 text-muted hover:text-ink disabled:opacity-40"
                      aria-label="Move down"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setResult(null);
                        setTracks((prev) => prev.filter((item) => item.id !== t.id));
                      }}
                      className="rounded-md border border-line bg-surface p-1 text-muted hover:text-red-500"
                      aria-label="Remove track"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0, t.endSec - 0.1)}
                    step={0.1}
                    value={t.startSec}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setTracks((prev) =>
                        prev.map((item) => (item.id === t.id ? { ...item, startSec: val } : item))
                      );
                    }}
                    className="calm-range w-full"
                    aria-label="Track start"
                  />
                  <input
                    type="range"
                    min={Math.min(t.buffer.duration, t.startSec + 0.1)}
                    max={t.buffer.duration}
                    step={0.1}
                    value={t.endSec}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setTracks((prev) =>
                        prev.map((item) => (item.id === t.id ? { ...item, endSec: val } : item))
                      );
                    }}
                    className="calm-range w-full"
                    aria-label="Track end"
                  />
                </div>
              </div>
            ))}
          </div>

          <label className="block space-y-1.5 rounded-xl border border-line bg-bg/50 p-3 text-xs">
            <div className="flex justify-between">
              <span className="text-muted">Crossfade overlap</span>
              <span className="font-mono font-semibold text-ink">{crossfade.toFixed(1)}s</span>
            </div>
            <input
              type="range"
              min={0}
              max={5}
              step={0.1}
              value={crossfade}
              onChange={(e) => setCrossfade(Number(e.target.value))}
              className="calm-range w-full"
            />
          </label>
        </section>
      )}

      <section className="space-y-2.5">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-muted">
          3 · Export
        </p>
        <div className="flex items-center justify-between rounded-xl border border-line bg-bg/50 px-3.5 py-2.5 text-xs">
          <span className="text-muted">You get</span>
          <span className="font-mono font-semibold text-ink">
            WAV {tracks.length > 0 ? `· ~${formatTime(Math.max(0, totalEst))}` : ''}
          </span>
        </div>

        <button
          type="button"
          disabled={tracks.length === 0 || joining}
          onClick={handleJoin}
          className="flex h-12 w-full items-center justify-center rounded-xl bg-accent px-4 text-sm font-semibold text-on hover:opacity-95 disabled:cursor-not-allowed disabled:bg-raise disabled:text-muted"
        >
          {joining ? 'Joining tracks...' : `Join ${tracks.length || ''} track${tracks.length === 1 ? '' : 's'}`}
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
