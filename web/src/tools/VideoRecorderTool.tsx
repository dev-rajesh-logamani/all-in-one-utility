import { useEffect, useRef, useState } from 'react';
import { Camera, Download, FlipHorizontal, Pause, Play, Square, Video } from 'lucide-react';
import type { ArtifactRef, ToolDef } from '../types/app';
import { buildOutputFileName, downloadBlob, formatBytes, formatTime, uid } from '../engines/utils';

interface VideoRecorderToolProps {
  tool: ToolDef;
  onComplete: (artifact: ArtifactRef, tool: ToolDef) => void;
}

const RESOLUTIONS = [
  { id: '480p', label: '480p', width: 854, height: 480 },
  { id: '720p', label: '720p', width: 1280, height: 720 },
  { id: '1080p', label: '1080p', width: 1920, height: 1080 },
] as const;

export function VideoRecorderTool({ tool, onComplete }: VideoRecorderToolProps) {
  const [status, setStatus] = useState<'idle' | 'preview' | 'recording' | 'paused' | 'ready'>('idle');
  const [resId, setResId] = useState<'480p' | '720p' | '1080p'>('720p');
  const [mirror, setMirror] = useState(true);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [result, setResult] = useState<ArtifactRef | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const startedAtRef = useRef(0);
  const accumulatedRef = useRef(0);

  const stopTimer = () => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    timerRef.current = null;
  };

  const stopStream = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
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
      stopStream();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (recordedUrl) URL.revokeObjectURL(recordedUrl);
    };
  }, [recordedUrl]);

  const startTimer = () => {
    startedAtRef.current = Date.now();
    stopTimer();
    timerRef.current = window.setInterval(() => {
      setElapsed(accumulatedRef.current + (Date.now() - startedAtRef.current) / 1000);
    }, 100);
  };

  const enableCamera = async (targetRes = resId) => {
    setError(null);
    stopStream();
    if (recordedUrl) {
      URL.revokeObjectURL(recordedUrl);
      setRecordedUrl(null);
    }
    const spec = RESOLUTIONS.find((r) => r.id === targetRes) ?? RESOLUTIONS[1];
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: spec.width }, height: { ideal: spec.height } },
        audio: true,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.muted = true;
        await videoRef.current.play().catch(() => {});
      }
      setStatus('preview');
    } catch {
      setError('Camera/microphone permission denied or no webcam found.');
    }
  };

  const startRecording = async () => {
    if (!streamRef.current) {
      await enableCamera();
    }
    const stream = streamRef.current;
    if (!stream) return;

    chunksRef.current = [];
    accumulatedRef.current = 0;
    setElapsed(0);
    setResult(null);

    const preferredType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
      ? 'video/webm;codecs=vp9,opus'
      : MediaRecorder.isTypeSupported('video/webm')
      ? 'video/webm'
      : '';

    const recorder = preferredType
      ? new MediaRecorder(stream, { mimeType: preferredType })
      : new MediaRecorder(stream);
    recorderRef.current = recorder;

    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunksRef.current.push(e.data);
    };

    recorder.onstop = () => {
      stopTimer();
      stopStream();
      if (videoRef.current) videoRef.current.srcObject = null;

      const rawMime = recorder.mimeType || preferredType || 'video/webm';
      const baseMime = rawMime.split(';')[0] || 'video/webm';
      const ext = baseMime.includes('mp4') ? 'mp4' : 'webm';
      const blob = new Blob(chunksRef.current, { type: rawMime });
      setRecordedUrl(URL.createObjectURL(blob));
      setStatus('ready');

      const stamp = new Date().toISOString().slice(11, 19).replace(/:/g, '_');
      const name = buildOutputFileName(`webcam_${stamp}.${ext}`, `${resId}${mirror ? '_mirror' : ''}`, ext);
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
  };

  const takeSnapshot = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    if (mirror) {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) return;
    const stamp = new Date().toISOString().slice(11, 19).replace(/:/g, '_');
    const name = buildOutputFileName(`snapshot_${stamp}.png`, mirror ? 'mirror' : 'raw', 'png');
    downloadBlob(blob, name);
    onComplete(
      { id: uid('art'), name, mimeType: 'image/png', size: blob.size, blob, toolId: tool.id, createdAt: Date.now() },
      tool
    );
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
            src={recordedUrl ?? undefined}
            controls={status === 'ready'}
            playsInline
            style={{ transform: mirror && status !== 'ready' ? 'scaleX(-1)' : undefined }}
            className="aspect-video w-full object-cover"
          />
        </div>
        <div className="flex items-center justify-between rounded-xl border border-line bg-bg/60 px-3.5 py-2.5">
          <span className="font-mono text-sm font-bold text-ink">{formatTime(elapsed)}</span>
          <span className="text-xs text-muted">
            {status === 'idle' && 'Camera off'}
            {status === 'preview' && 'Live preview'}
            {status === 'recording' && 'Recording'}
            {status === 'paused' && 'Paused'}
            {status === 'ready' && 'Saved locally'}
          </span>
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
          <div className="grid grid-cols-3 gap-2">
            {RESOLUTIONS.map((r) => (
              <button
                key={r.id}
                type="button"
                disabled={status === 'recording' || status === 'paused'}
                onClick={() => {
                  setResId(r.id);
                  if (status === 'preview') void enableCamera(r.id);
                }}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                  resId === r.id
                    ? 'border-accent bg-soft text-accent'
                    : 'border-line bg-surface text-muted hover:text-ink'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-xs text-ink">
            <input
              type="checkbox"
              checked={mirror}
              onChange={(e) => setMirror(e.target.checked)}
              className="h-4 w-4 accent-accent"
            />
            <FlipHorizontal className="h-3.5 w-3.5 text-accent" />
            Mirror preview & snapshots
          </label>
        </div>
      </section>

      <section className="space-y-2.5">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-muted">
          3 · Export
        </p>
        <div className="flex flex-wrap gap-2">
          {status === 'idle' && (
            <button
              type="button"
              onClick={() => void enableCamera()}
              className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-on"
            >
              <Video className="h-4 w-4" /> Enable camera
            </button>
          )}
          {status === 'preview' && (
            <>
              <button
                type="button"
                onClick={() => void takeSnapshot()}
                className="flex h-12 items-center justify-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-semibold text-ink"
              >
                <Camera className="h-4 w-4" /> Photo
              </button>
              <button
                type="button"
                onClick={() => void startRecording()}
                className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-on"
              >
                <Video className="h-4 w-4" /> Record video
              </button>
            </>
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
                <Square className="h-4 w-4 fill-current" /> Stop
              </button>
            </>
          )}
          {status === 'ready' && (
            <button
              type="button"
              onClick={() => void enableCamera()}
              className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-on"
            >
              <Video className="h-4 w-4" /> Record another
            </button>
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
