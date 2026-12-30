import { useEffect, useRef, useState } from 'react';
import { Download, Mic, Pause, Play, Square } from 'lucide-react';
import type { ArtifactRef, ToolDef } from '../types/app';
import {
  decodeAudioFile,
  encodeWav,
  extractPeaks,
  trimSilenceBuffer,
} from '../engines/audio/wav';
import { buildOutputFileName, downloadBlob, formatBytes, formatTime, uid } from '../engines/utils';
import { WaveformBar } from '../components/WaveformBar';

interface VoiceRecorderToolProps {
  tool: ToolDef;
  defaultSilenceTrim: boolean;
  onComplete: (artifact: ArtifactRef, tool: ToolDef) => void;
}

export function VoiceRecorderTool({ tool, defaultSilenceTrim, onComplete }: VoiceRecorderToolProps) {
  const [status, setStatus] = useState<'idle' | 'recording' | 'paused' | 'ready'>('idle');
  const [elapsed, setElapsed] = useState(0);
  const [autoTrim, setAutoTrim] = useState(defaultSilenceTrim);
  const [error, setError] = useState<string | null>(null);
  const [level, setLevel] = useState(0);
  const [recordedBuf, setRecordedBuf] = useState<AudioBuffer | null>(null);
  const [peaks, setPeaks] = useState<number[]>([]);
  const [result, setResult] = useState<ArtifactRef | null>(null);
  const [playing, setPlaying] = useState(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const startedAtRef = useRef<number | null>(null);
  const accumulatedRef = useRef<number>(0);
  const rafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const playCtxRef = useRef<AudioContext | null>(null);
  const playSrcRef = useRef<AudioBufferSourceNode | null>(null);
  const autoTrimRef = useRef(autoTrim);

  useEffect(() => {
    autoTrimRef.current = autoTrim;
  }, [autoTrim]);

  const stopPlayback = () => {
    try {
      playSrcRef.current?.stop();
    } catch {
      // ignore
    }
    playSrcRef.current = null;
    playCtxRef.current?.close().catch(() => {});
    playCtxRef.current = null;
    setPlaying(false);
  };

  const cleanupMedia = () => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    timerRef.current = null;
    startedAtRef.current = null;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    audioCtxRef.current?.close().catch(() => {});
    audioCtxRef.current = null;
    setLevel(0);
  };

  useEffect(() => {
    return () => {
      if (recorderRef.current) {
        recorderRef.current.onstop = null;
        recorderRef.current.ondataavailable = null;
        if (recorderRef.current.state !== 'inactive') {
          try {
            recorderRef.current.stop();
          } catch {
            // ignore
          }
        }
        recorderRef.current = null;
      }
      cleanupMedia();
      stopPlayback();
    };
  }, []);

  const startRecording = async () => {
    setError(null);
    setResult(null);
    setRecordedBuf(null);
    chunksRef.current = [];

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      // Live volume meter
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      audioCtxRef.current = ctx;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      const src = ctx.createMediaStreamSource(stream);
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      const pump = () => {
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i];
        setLevel(Math.min(1, sum / (data.length * 140)));
        rafRef.current = requestAnimationFrame(pump);
      };
      rafRef.current = requestAnimationFrame(pump);

      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        cleanupMedia();
        const shouldTrim = autoTrimRef.current;
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        try {
          let decoded = await decodeAudioFile(blob);
          if (shouldTrim) decoded = trimSilenceBuffer(decoded);
          setRecordedBuf(decoded);
          setPeaks(extractPeaks(decoded, 96));
          setStatus('ready');

          const wav = encodeWav(decoded);
          const stamp = new Date().toISOString().slice(11, 19).replace(/:/g, '_');
          const name = buildOutputFileName(
            `voice_note_${stamp}.wav`,
            shouldTrim ? 'mic_auto_trim' : 'mic_raw',
            'wav'
          );
          const artifact: ArtifactRef = {
            id: uid('art'),
            name,
            mimeType: 'audio/wav',
            size: wav.size,
            blob: wav,
            toolId: tool.id,
            createdAt: Date.now(),
          };
          setResult(artifact);
          onComplete(artifact, tool);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Failed to process recording.');
          setStatus('idle');
        }
      };

      recorder.start();
      accumulatedRef.current = 0;
      startedAtRef.current = Date.now();
      setElapsed(0);
      setStatus('recording');
      timerRef.current = window.setInterval(() => {
        if (startedAtRef.current !== null) {
          setElapsed(accumulatedRef.current + (Date.now() - startedAtRef.current) / 1000);
        }
      }, 100);
    } catch {
      cleanupMedia();
      setError('Microphone permission denied or no microphone detected.');
    }
  };

  const togglePause = () => {
    const rec = recorderRef.current;
    if (!rec) return;
    if (status === 'recording') {
      rec.pause();
      if (timerRef.current) window.clearInterval(timerRef.current);
      timerRef.current = null;
      if (startedAtRef.current !== null) {
        accumulatedRef.current += (Date.now() - startedAtRef.current) / 1000;
        startedAtRef.current = null;
      }
      setElapsed(accumulatedRef.current);
      setStatus('paused');
    } else if (status === 'paused') {
      rec.resume();
      startedAtRef.current = Date.now();
      timerRef.current = window.setInterval(() => {
        if (startedAtRef.current !== null) {
          setElapsed(accumulatedRef.current + (Date.now() - startedAtRef.current) / 1000);
        }
      }, 100);
      setStatus('recording');
    }
  };

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  };

  const togglePlay = () => {
    if (playing) {
      stopPlayback();
      return;
    }
    if (!recordedBuf) return;
    stopPlayback();
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    playCtxRef.current = ctx;
    const src = ctx.createBufferSource();
    src.buffer = recordedBuf;
    src.connect(ctx.destination);
    playSrcRef.current = src;
    src.onended = () => {
      if (playSrcRef.current === src) {
        stopPlayback();
      } else {
        ctx.close().catch(() => {});
      }
    };
    src.start(0);
    setPlaying(true);
  };

  return (
    <div className="space-y-5">
      <section className="space-y-3">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-accent">
          1 · Source
        </p>

        <div className="flex flex-col items-center gap-4 rounded-2xl border border-line bg-bg/60 p-6 text-center">
          <div
            style={{
              boxShadow:
                status === 'recording'
                  ? `0 0 0 ${Math.round(6 + level * 22)}px rgb(var(--accent) / 0.22)`
                  : 'none',
            }}
            className={`flex h-20 w-20 items-center justify-center rounded-full transition-all ${
              status === 'recording'
                ? 'bg-accent text-on'
                : 'bg-soft text-accent'
            }`}
          >
            <Mic className="h-8 w-8" />
          </div>

          <div>
            <p className="font-mono text-2xl font-bold tracking-tight text-ink">
              {formatTime(elapsed)}
            </p>
            <p className="mt-0.5 text-xs text-muted">
              {status === 'idle' && 'Tap Start Recording to capture directly from your mic'}
              {status === 'recording' && 'Recording locally — nothing leaves your device'}
              {status === 'paused' && 'Paused'}
              {status === 'ready' && `Recorded · ${recordedBuf ? formatTime(recordedBuf.duration) : ''}`}
            </p>
          </div>

          {/* Live level bar */}
          {(status === 'recording' || status === 'paused') && (
            <div className="h-2 w-full max-w-xs overflow-hidden rounded-full bg-raise">
              <div
                style={{ width: `${Math.round(level * 100)}%` }}
                className="h-full rounded-full bg-accent transition-all duration-75"
              />
            </div>
          )}

          <div className="flex flex-wrap items-center justify-center gap-2">
            {(status === 'idle' || status === 'ready') && (
              <button
                type="button"
                onClick={startRecording}
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-accent px-5 text-sm font-semibold text-on hover:opacity-95"
              >
                <Mic className="h-4 w-4" />
                {status === 'ready' ? 'Record again' : 'Start recording'}
              </button>
            )}

            {(status === 'recording' || status === 'paused') && (
              <>
                <button
                  type="button"
                  onClick={togglePause}
                  className="inline-flex h-11 items-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-semibold text-ink hover:border-accent"
                >
                  {status === 'recording' ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                  {status === 'recording' ? 'Pause' : 'Resume'}
                </button>
                <button
                  type="button"
                  onClick={stopRecording}
                  className="inline-flex h-11 items-center gap-2 rounded-xl bg-accent px-5 text-sm font-semibold text-on"
                >
                  <Square className="h-4 w-4 fill-current" />
                  Stop & save
                </button>
              </>
            )}
          </div>
        </div>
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
          <label className="flex cursor-pointer items-center gap-2.5 text-xs text-ink">
            <input
              type="checkbox"
              checked={autoTrim}
              onChange={(e) => setAutoTrim(e.target.checked)}
              className="h-4 w-4 rounded border-line accent-accent"
            />
            Automatically trim leading & trailing silence
          </label>

          {recordedBuf && (
            <div className="space-y-2 pt-1">
              <WaveformBar peaks={peaks} duration={recordedBuf.duration} />
              <button
                type="button"
                onClick={togglePlay}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:border-accent"
              >
                {playing ? <Square className="h-3.5 w-3.5 fill-current" /> : <Play className="h-3.5 w-3.5 fill-current" />}
                {playing ? 'Stop playback' : 'Play recording'}
              </button>
            </div>
          )}
        </div>
      </section>

      <section className="space-y-2.5">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-muted">
          3 · Export
        </p>
        {result ? (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-accent/40 bg-soft/60 px-3.5 py-2.5">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-ink">{result.name}</p>
              <p className="text-[11px] text-muted">{formatBytes(result.size)} · Ready offline</p>
            </div>
            <button
              type="button"
              onClick={() => downloadBlob(result.blob, result.name)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-on"
            >
              <Download className="h-3.5 w-3.5" /> Save
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between rounded-xl border border-line bg-bg/50 px-3.5 py-2.5 text-xs">
            <span className="text-muted">You get</span>
            <span className="font-mono font-semibold text-ink">WAV (16-bit PCM)</span>
          </div>
        )}
      </section>
    </div>
  );
}
