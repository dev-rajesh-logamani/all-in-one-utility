import { useEffect, useRef, useState } from 'react';
import { Download, Monitor, Pause, Play, Square } from 'lucide-react';
import type { ArtifactRef, ToolDef } from '../types/app';
import { buildOutputFileName, downloadBlob, formatBytes, formatTime, uid } from '../engines/utils';

interface ScreenRecorderToolProps {
  tool: ToolDef;
  onComplete: (artifact: ArtifactRef, tool: ToolDef) => void;
}

export function ScreenRecorderTool({ tool, onComplete }: ScreenRecorderToolProps) {
  const [status, setStatus] = useState<'idle' | 'recording' | 'paused' | 'ready'>('idle');
  const [includeMic, setIncludeMic] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [result, setResult] = useState<ArtifactRef | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamsRef = useRef<MediaStream[]>([]);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const startedAtRef = useRef(0);
  const accumulatedRef = useRef(0);
  const includeMicRef = useRef(includeMic);

  useEffect(() => {
    includeMicRef.current = includeMic;
  }, [includeMic]);

  const stopTimer = () => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    timerRef.current = null;
  };

  const stopTracks = () => {
    streamsRef.current.forEach((s) => s.getTracks().forEach((t) => t.stop()));
    streamsRef.current = [];
  };

  useEffect(() => {
    return () => {
      stopTimer();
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
      }
      stopTracks();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const startTimer = () => {
    startedAtRef.current = Date.now();
    stopTimer();
    timerRef.current = window.setInterval(() => {
      setElapsed(accumulatedRef.current + (Date.now() - startedAtRef.current) / 1000);
    }, 100);
  };

  const startRecording = async () => {
    setError(null);
    setResult(null);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }
    chunksRef.current = [];
    accumulatedRef.current = 0;
    setElapsed(0);

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: true,
      });
      streamsRef.current = [displayStream];

      const tracks: MediaStreamTrack[] = [...displayStream.getTracks()];

      if (includeMicRef.current) {
        try {
          const micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
          streamsRef.current.push(micStream);
          tracks.push(...micStream.getAudioTracks());
        } catch {
          // Proceed without mic if denied
        }
      }

      const combined = new MediaStream(tracks);
      if (videoRef.current) {
        videoRef.current.srcObject = combined;
        videoRef.current.muted = true;
        await videoRef.current.play().catch(() => {});
      }

      const preferredType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
        ? 'video/webm;codecs=vp9,opus'
        : MediaRecorder.isTypeSupported('video/webm')
        ? 'video/webm'
        : '';

      const recorder = preferredType
        ? new MediaRecorder(combined, { mimeType: preferredType })
        : new MediaRecorder(combined);
      recorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      // Stop cleanly if user clicks browser's "Stop sharing" button
      displayStream.getVideoTracks()[0]?.addEventListener('ended', () => {
        if (recorderRef.current && recorderRef.current.state !== 'inactive') {
          recorderRef.current.stop();
        }
      });

      recorder.onstop = () => {
        stopTimer();
        stopTracks();
        if (videoRef.current) videoRef.current.srcObject = null;

        const rawMime = recorder.mimeType || preferredType || 'video/webm';
        const baseMime = rawMime.split(';')[0] || 'video/webm';
        const ext = baseMime.includes('mp4') ? 'mp4' : 'webm';
        const blob = new Blob(chunksRef.current, { type: rawMime });
        const url = URL.createObjectURL(blob);
        setPreviewUrl(url);
        setStatus('ready');

        const stamp = new Date().toISOString().slice(11, 19).replace(/:/g, '_');
        const name = buildOutputFileName(
          `screen_${stamp}.${ext}`,
          includeMicRef.current ? 'display_mic' : 'display',
          ext
        );
        const artifact: ArtifactRef = {
          id: uid('art'),
          name,
          mimeType: baseMime,
          size: blob.size,
          blob,
          toolId: tool.id,
          createdAt: Date.now(),
        };
        setResult(artifact);
        onComplete(artifact, tool);
      };

      recorder.start(250);
      setStatus('recording');
      startTimer();
    } catch {
      stopTracks();
      setError('Screen capture was cancelled or is not supported in this browser.');
    }
  };

  const togglePause = () => {
    const rec = recorderRef.current;
    if (!rec) return;
    if (rec.state === 'recording') {
      rec.pause();
      accumulatedRef.current += (Date.now() - startedAtRef.current) / 1000;
      stopTimer();
      setStatus('paused');
    } else if (rec.state === 'paused') {
      rec.resume();
      startTimer();
      setStatus('recording');
    }
  };

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  };

  return (
    <div className="space-y-5">
      <section className="space-y-3">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-accent">
          1 · Source
        </p>
        <div className="overflow-hidden rounded-2xl border border-line bg-black">
          <video
            ref={videoRef}
            src={previewUrl ?? undefined}
            controls={status === 'ready'}
            playsInline
            className="aspect-video w-full object-contain"
          />
        </div>

        <div className="flex items-center justify-between rounded-xl border border-line bg-bg/60 px-3.5 py-2.5">
          <div className="flex items-center gap-2">
            <Monitor className="h-4 w-4 text-accent" />
            <span className="font-mono text-sm font-bold text-ink">{formatTime(elapsed)}</span>
          </div>
          <span className="text-xs text-muted">
            {status === 'idle' && 'Ready to capture'}
            {status === 'recording' && 'Recording screen'}
            {status === 'paused' && 'Paused'}
            {status === 'ready' && 'Capture complete'}
          </span>
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-600 dark:text-red-300">
          {error}
        </div>
      )}

      <section className="space-y-2.5">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-muted">
          2 · Adjust
        </p>
        <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-line bg-bg/50 px-3.5 py-3 text-xs text-ink">
          <input
            type="checkbox"
            checked={includeMic}
            disabled={status === 'recording' || status === 'paused'}
            onChange={(e) => setIncludeMic(e.target.checked)}
            className="h-4 w-4 accent-accent"
          />
          Mix microphone audio with screen capture
        </label>
      </section>

      <section className="space-y-2.5">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-muted">
          3 · Export
        </p>
        <div className="flex flex-wrap gap-2">
          {(status === 'idle' || status === 'ready') && (
            <button
              type="button"
              onClick={startRecording}
              className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-on hover:opacity-95"
            >
              <Monitor className="h-4 w-4" />
              {status === 'ready' ? 'Record again' : 'Start screen recording'}
            </button>
          )}
          {(status === 'recording' || status === 'paused') && (
            <>
              <button
                type="button"
                onClick={togglePause}
                className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-semibold text-ink"
              >
                {status === 'recording' ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                {status === 'recording' ? 'Pause' : 'Resume'}
              </button>
              <button
                type="button"
                onClick={stopRecording}
                className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-on"
              >
                <Square className="h-4 w-4 fill-current" />
                Stop & save
              </button>
            </>
          )}
        </div>

        {result && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-accent/40 bg-soft/60 px-3.5 py-2.5">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-ink">{result.name}</p>
              <p className="text-[11px] text-muted">{formatBytes(result.size)} · {result.mimeType.includes('mp4') ? 'MP4' : 'WebM'}</p>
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
