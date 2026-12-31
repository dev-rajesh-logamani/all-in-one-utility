import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Play, Square } from 'lucide-react';
import type { ArtifactRef, ToolDef } from '../types/app';
import {
  EQ_FREQUENCIES,
  EQ_PRESETS,
  adjustVolumeBuffer,
  applyEqBuffer,
  changePitchBuffer,
  changeSpeedBuffer,
  decodeAudioFile,
  encodeWav,
  extractPeaks,
  reverseAudioBuffer,
  trimAudioBuffer,
} from '../engines/audio/wav';
import { buildOutputFileName, downloadBlob, formatBytes, formatTime, uid } from '../engines/utils';
import { Dropzone } from '../components/Dropzone';
import { WaveformBar } from '../components/WaveformBar';

interface AudioProcessorToolProps {
  tool: ToolDef;
  initialFiles: File[];
  onComplete: (artifact: ArtifactRef, tool: ToolDef) => void;
}

export function AudioProcessorTool({ tool, initialFiles, onComplete }: AudioProcessorToolProps) {
  const [file, setFile] = useState<File | null>(initialFiles[0] ?? null);
  const [buffer, setBuffer] = useState<AudioBuffer | null>(null);
  const [peaks, setPeaks] = useState<number[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [result, setResult] = useState<ArtifactRef | null>(null);

  // Tool-specific params
  const [startSec, setStartSec] = useState(0);
  const [endSec, setEndSec] = useState(0);
  const [fadeIn, setFadeIn] = useState(0);
  const [fadeOut, setFadeOut] = useState(0);
  const [gain, setGain] = useState(1.0);
  const [normalize, setNormalize] = useState(false);
  const [speed, setSpeed] = useState(1.0);
  const [semitones, setSemitones] = useState(0);
  const [eqGains, setEqGains] = useState<number[]>(() => [...EQ_PRESETS.Flat]);
  const [eqPreset, setEqPreset] = useState('Flat');

  // Preview playback
  const [playing, setPlaying] = useState(false);
  const [playhead, setPlayhead] = useState<number | undefined>(undefined);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const srcRef = useRef<AudioBufferSourceNode | null>(null);
  const rafRef = useRef<number | null>(null);

  const stopPreview = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    try {
      srcRef.current?.stop();
    } catch {
      // ignore
    }
    srcRef.current = null;
    audioCtxRef.current?.close().catch(() => {});
    audioCtxRef.current = null;
    setPlaying(false);
    setPlayhead(undefined);
  };

  useEffect(() => {
    return () => stopPreview();
  }, []);

  useEffect(() => {
    if (initialFiles[0] && initialFiles[0] !== file) {
      setFile(initialFiles[0]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFiles]);

  useEffect(() => {
    if (!file) {
      setBuffer(null);
      setPeaks([]);
      setError(null);
      setResult(null);
      setStartSec(0);
      setEndSec(0);
      setFadeIn(0);
      setFadeOut(0);
      return;
    }
    let cancelled = false;
    setBuffer(null);
    setPeaks([]);
    setStartSec(0);
    setEndSec(0);
    setFadeIn(0);
    setFadeOut(0);
    setError(null);
    setResult(null);
    stopPreview();

    if (file.size === 0) {
      setLoading(false);
      setError('The selected audio file is empty.');
      return;
    }

    setLoading(true);
    decodeAudioFile(file)
      .then((decoded) => {
        if (cancelled) return;
        setBuffer(decoded);
        setPeaks(extractPeaks(decoded, 96));
        setStartSec(0);
        setEndSec(decoded.duration);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Could not decode this audio file.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [file]);

  const duration = buffer?.duration ?? 0;

  const togglePreview = () => {
    if (playing) {
      stopPreview();
      return;
    }
    if (!buffer) return;
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    audioCtxRef.current = ctx;

    let previewBuf = buffer;
    if (tool.id === 'audio-reverse') {
      previewBuf = reverseAudioBuffer(buffer);
    }

    const src = ctx.createBufferSource();
    src.buffer = previewBuf;
    srcRef.current = src;

    if (tool.id === 'audio-speed') {
      src.playbackRate.value = speed;
    } else if (tool.id === 'audio-pitch') {
      src.playbackRate.value = Math.pow(2, semitones / 12);
    }

    let node: AudioNode = src;
    if (tool.id === 'audio-volume') {
      const g = ctx.createGain();
      let effectiveGain = gain;
      if (normalize) {
        let peak = 0;
        for (let ch = 0; ch < previewBuf.numberOfChannels; ch++) {
          const data = previewBuf.getChannelData(ch);
          for (let i = 0; i < data.length; i++) {
            const abs = Math.abs(data[i]);
            if (abs > peak) peak = abs;
          }
        }
        effectiveGain = peak > 0.0001 ? 0.98 / peak : gain;
      }
      g.gain.value = effectiveGain;
      node.connect(g);
      node = g;
    } else if (tool.id === 'audio-eq') {
      EQ_FREQUENCIES.forEach((freq, idx) => {
        const f = ctx.createBiquadFilter();
        f.type = idx === 0 ? 'lowshelf' : idx === EQ_FREQUENCIES.length - 1 ? 'highshelf' : 'peaking';
        f.frequency.value = freq;
        f.Q.value = idx === 0 || idx === EQ_FREQUENCIES.length - 1 ? 0.7 : 1.4;
        f.gain.value = eqGains[idx] ?? 0;
        node.connect(f);
        node = f;
      });
    }

    const offset = tool.id === 'audio-trim' ? Math.max(0, Math.min(startSec, previewBuf.duration)) : 0;
    const playDur = tool.id === 'audio-trim'
      ? Math.max(0.01, Math.min(previewBuf.duration - offset, endSec - offset))
      : previewBuf.duration;
    const startedAt = ctx.currentTime;

    if (tool.id === 'audio-trim' && (fadeIn > 0 || fadeOut > 0)) {
      const g = ctx.createGain();
      const fi = Math.min(fadeIn, playDur);
      const fo = Math.min(fadeOut, playDur);
      if (fi > 0) {
        g.gain.setValueAtTime(0, startedAt);
        g.gain.linearRampToValueAtTime(1, startedAt + fi);
      } else {
        g.gain.setValueAtTime(1, startedAt);
      }
      if (fo > 0) {
        const fadeOutStart = Math.max(startedAt, startedAt + playDur - fo);
        if (fadeOutStart > startedAt + fi) {
          g.gain.setValueAtTime(1, fadeOutStart);
        } else {
          g.gain.setValueAtTime(fi > 0 ? Math.min(1, (fadeOutStart - startedAt) / fi) : 1, fadeOutStart);
        }
        g.gain.linearRampToValueAtTime(0, startedAt + playDur);
      }
      node.connect(g);
      node = g;
    }

    node.connect(ctx.destination);
    src.start(0, offset, tool.id === 'audio-trim' ? playDur : undefined);
    setPlaying(true);

    const tick = () => {
      const elapsed = (ctx.currentTime - startedAt) * (src.playbackRate.value || 1);
      setPlayhead(offset + elapsed);
      if (elapsed < playDur) {
        rafRef.current = requestAnimationFrame(tick);
      }
    };
    rafRef.current = requestAnimationFrame(tick);

    src.onended = () => {
      stopPreview();
    };
  };

  const handleExport = async () => {
    if (!buffer || !file) return;
    stopPreview();
    setProcessing(true);
    setError(null);

    try {
      let outBuf: AudioBuffer = buffer;
      let targetConfig = 'edited';

      switch (tool.id) {
        case 'audio-trim': {
          const clipDur = Math.max(0, endSec - startSec);
          const safeFadeIn = Math.min(fadeIn, clipDur);
          const safeFadeOut = Math.min(fadeOut, clipDur);
          outBuf = trimAudioBuffer(buffer, startSec, endSec, safeFadeIn, safeFadeOut);
          const fadeParts = [
            safeFadeIn > 0 ? `fi_${safeFadeIn.toFixed(1)}s` : '',
            safeFadeOut > 0 ? `fo_${safeFadeOut.toFixed(1)}s` : '',
          ].filter(Boolean);
          targetConfig = ['trim', `${startSec.toFixed(1)}s_to_${endSec.toFixed(1)}s`, ...fadeParts].join('_');
          break;
        }
        case 'audio-volume':
          outBuf = adjustVolumeBuffer(buffer, gain, normalize);
          targetConfig = normalize ? 'vol_normalized' : `vol_${Math.round(gain * 100)}pct`;
          break;
        case 'audio-speed':
          outBuf = await changeSpeedBuffer(buffer, speed);
          targetConfig = `speed_${speed.toFixed(2)}x`;
          break;
        case 'audio-pitch':
          outBuf = await changePitchBuffer(buffer, semitones);
          targetConfig = `pitch_${semitones >= 0 ? 'plus' : 'minus'}_${Math.abs(semitones)}st`;
          break;
        case 'audio-eq':
          outBuf = await applyEqBuffer(buffer, eqGains);
          targetConfig = `eq_${eqPreset}`;
          break;
        case 'audio-reverse':
          outBuf = reverseAudioBuffer(buffer);
          targetConfig = 'reversed';
          break;
      }

      const wavBlob = encodeWav(outBuf);
      const outName = buildOutputFileName(file.name, targetConfig, 'wav');
      const artifact: ArtifactRef = {
        id: uid('art'),
        name: outName,
        mimeType: 'audio/wav',
        size: wavBlob.size,
        blob: wavBlob,
        toolId: tool.id,
        createdAt: Date.now(),
      };
      setResult(artifact);
      onComplete(artifact, tool);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setProcessing(false);
    }
  };

  const summaryMeta = useMemo(() => {
    if (!buffer) return null;
    if (tool.id === 'audio-trim') return `${formatTime(Math.max(0, endSec - startSec))} selected`;
    if (tool.id === 'audio-speed') return `${formatTime(duration / speed)} output`;
    if (tool.id === 'audio-pitch') return `${semitones > 0 ? '+' : ''}${semitones} semitones`;
    if (tool.id === 'audio-volume') return normalize ? 'Peak normalized' : `${Math.round(gain * 100)}% volume`;
    if (tool.id === 'audio-eq') return `${eqPreset} EQ curve`;
    return `${formatTime(duration)} reversed`;
  }, [buffer, duration, endSec, eqPreset, gain, normalize, semitones, speed, startSec, tool.id]);

  return (
    <div className="space-y-5">
      {/* 1 · Source */}
      <section className="space-y-2">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-accent">
          1 · Source
        </p>
        {!file ? (
          <Dropzone
            accept={tool.accept}
            label="Choose an audio or video file"
            sublabel="MP3, WAV, M4A, OGG, FLAC, AAC, WebM — decoded locally"
            onFiles={(files) => setFile(files[0])}
          />
        ) : (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-bg/60 px-3.5 py-2.5">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-ink">{file.name}</p>
              <p className="text-xs text-muted">
                {formatBytes(file.size)}
                {buffer ? ` · ${formatTime(buffer.duration)} · ${buffer.sampleRate} Hz` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                stopPreview();
                setFile(null);
                setResult(null);
              }}
              className="shrink-0 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-muted hover:text-ink"
            >
              Change
            </button>
          </div>
        )}
      </section>

      {loading && (
        <div className="rounded-xl border border-line bg-bg/60 p-4 text-center text-sm text-muted">
          Decoding audio offline...
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-600 dark:text-red-300">
          {error}
        </div>
      )}

      {/* 2 · Adjust */}
      {buffer && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="font-mono text-xs font-medium uppercase tracking-wider text-muted">
              2 · Adjust
            </p>
            <button
              type="button"
              onClick={togglePreview}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:border-accent hover:text-accent"
            >
              {playing ? <Square className="h-3.5 w-3.5 fill-current" /> : <Play className="h-3.5 w-3.5 fill-current" />}
              {playing ? 'Stop preview' : 'Preview'}
            </button>
          </div>

          <WaveformBar
            peaks={peaks}
            duration={duration}
            startSec={tool.id === 'audio-trim' ? startSec : 0}
            endSec={tool.id === 'audio-trim' ? endSec : duration}
            playheadSec={playhead}
            reversed={tool.id === 'audio-reverse'}
          />

          <div className="space-y-3 rounded-2xl border border-line bg-bg/50 p-4">
            {tool.id === 'audio-trim' && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <label className="space-y-1 text-xs">
                    <span className="text-muted">Start · {formatTime(startSec)}</span>
                    <input
                      type="range"
                      min={0}
                      max={Math.max(0, endSec - 0.1)}
                      step={0.1}
                      value={startSec}
                      onChange={(e) => setStartSec(Number(e.target.value))}
                      className="calm-range w-full"
                    />
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="text-muted">End · {formatTime(endSec)}</span>
                    <input
                      type="range"
                      min={Math.min(duration, startSec + 0.1)}
                      max={duration}
                      step={0.1}
                      value={endSec}
                      onChange={(e) => setEndSec(Number(e.target.value))}
                      className="calm-range w-full"
                    />
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label className="space-y-1 text-xs">
                    <span className="text-muted">Fade in · {Math.min(fadeIn, Math.max(0, endSec - startSec)).toFixed(1)}s</span>
                    <input
                      type="range"
                      min={0}
                      max={Math.min(5, Math.max(0, endSec - startSec))}
                      step={0.1}
                      value={Math.min(fadeIn, Math.min(5, Math.max(0, endSec - startSec)))}
                      onChange={(e) => setFadeIn(Number(e.target.value))}
                      className="calm-range w-full"
                    />
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="text-muted">Fade out · {Math.min(fadeOut, Math.max(0, endSec - startSec)).toFixed(1)}s</span>
                    <input
                      type="range"
                      min={0}
                      max={Math.min(5, Math.max(0, endSec - startSec))}
                      step={0.1}
                      value={Math.min(fadeOut, Math.min(5, Math.max(0, endSec - startSec)))}
                      onChange={(e) => setFadeOut(Number(e.target.value))}
                      className="calm-range w-full"
                    />
                  </label>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setStartSec(0);
                      setEndSec(Math.min(duration, 40));
                    }}
                    className="cell px-3 py-1.5 text-xs font-medium text-ink"
                  >
                    40s Ringtone preset
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setStartSec(0);
                      setEndSec(duration);
                      setFadeIn(0);
                      setFadeOut(0);
                    }}
                    className="cell px-3 py-1.5 text-xs font-medium text-muted"
                  >
                    Reset range
                  </button>
                </div>
              </>
            )}

            {tool.id === 'audio-volume' && (
              <div className="space-y-3">
                <label className="block space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-muted">Volume Gain</span>
                    <span className="font-mono font-semibold text-ink">{Math.round(gain * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={4}
                    step={0.05}
                    disabled={normalize}
                    value={gain}
                    onChange={(e) => setGain(Number(e.target.value))}
                    className="calm-range w-full"
                  />
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-xs text-ink">
                  <input
                    type="checkbox"
                    checked={normalize}
                    onChange={(e) => setNormalize(e.target.checked)}
                    className="h-4 w-4 rounded border-line accent-accent"
                  />
                  Auto-normalize peak loudness to 98%
                </label>
              </div>
            )}

            {tool.id === 'audio-speed' && (
              <div className="space-y-3">
                <label className="block space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-muted">Playback Speed</span>
                    <span className="font-mono font-semibold text-ink">{speed.toFixed(2)}×</span>
                  </div>
                  <input
                    type="range"
                    min={0.25}
                    max={3.0}
                    step={0.05}
                    value={speed}
                    onChange={(e) => setSpeed(Number(e.target.value))}
                    className="calm-range w-full"
                  />
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[0.5, 0.75, 1.0, 1.25, 1.5, 2.0].map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setSpeed(v)}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
                        speed === v
                          ? 'border-accent bg-soft text-accent'
                          : 'border-line bg-surface text-muted hover:text-ink'
                      }`}
                    >
                      {v}×
                    </button>
                  ))}
                </div>
              </div>
            )}

            {tool.id === 'audio-pitch' && (
              <div className="space-y-3">
                <label className="block space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-muted">Pitch Shift (Semitones)</span>
                    <span className="font-mono font-semibold text-ink">
                      {semitones > 0 ? `+${semitones}` : semitones} st
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-12}
                    max={12}
                    step={1}
                    value={semitones}
                    onChange={(e) => setSemitones(Number(e.target.value))}
                    className="calm-range w-full"
                  />
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[-6, -3, -1, 0, 1, 3, 6].map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setSemitones(v)}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
                        semitones === v
                          ? 'border-accent bg-soft text-accent'
                          : 'border-line bg-surface text-muted hover:text-ink'
                      }`}
                    >
                      {v > 0 ? `+${v}` : v}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {tool.id === 'audio-eq' && (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  {Object.keys(EQ_PRESETS).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setEqPreset(preset);
                        setEqGains([...EQ_PRESETS[preset]]);
                      }}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
                        eqPreset === preset
                          ? 'border-accent bg-soft text-accent'
                          : 'border-line bg-surface text-muted hover:text-ink'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-5 gap-2 sm:grid-cols-10">
                  {EQ_FREQUENCIES.map((freq, idx) => (
                    <div key={freq} className="flex flex-col items-center gap-1">
                      <span className="font-mono text-[10px] text-muted">
                        {eqGains[idx] > 0 ? `+${eqGains[idx]}` : eqGains[idx]}
                      </span>
                      <input
                        type="range"
                        min={-12}
                        max={12}
                        step={0.5}
                        value={eqGains[idx]}
                        onChange={(e) => {
                          const next = [...eqGains];
                          next[idx] = Number(e.target.value);
                          setEqGains(next);
                          setEqPreset('Custom');
                        }}
                        className="calm-range h-16 w-1.5 cursor-pointer"
                        style={{ writingMode: 'vertical-lr', direction: 'rtl' }}
                        aria-label={`${freq} Hz`}
                      />
                      <span className="font-mono text-[10px] text-muted">
                        {freq >= 1000 ? `${freq / 1000}k` : freq}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tool.id === 'audio-reverse' && (
              <p className="text-xs text-muted">
                All audio channels will be reversed sample-for-sample with zero quality loss. Click{' '}
                <strong className="text-ink">Preview</strong> to hear it backwards or export below.
              </p>
            )}
          </div>
        </section>
      )}

      {/* 3 · Export */}
      <section className="space-y-2.5">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-muted">
          3 · Export
        </p>
        <div className="flex items-center justify-between rounded-xl border border-line bg-bg/50 px-3.5 py-2.5 text-xs">
          <span className="text-muted">You get</span>
          <span className="font-mono font-semibold text-ink">
            WAV {summaryMeta ? `· ${summaryMeta}` : ''}
          </span>
        </div>

        <button
          type="button"
          disabled={!buffer || processing}
          onClick={handleExport}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-on transition-opacity hover:opacity-95 disabled:cursor-not-allowed disabled:bg-raise disabled:text-muted"
        >
          {processing ? 'Rendering offline...' : 'Export WAV'}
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
