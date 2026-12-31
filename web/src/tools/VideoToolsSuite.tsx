import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import type { ArtifactRef, ToolDef } from '../types/app';
import { buildAtempoChain, renderTextOverlayPng, runFFmpeg } from '../engines/media/ffmpeg';
import { buildOutputFileName, downloadBlob, formatBytes, uid } from '../engines/utils';
import { Dropzone } from '../components/Dropzone';

interface VideoToolsSuiteProps {
  tool: ToolDef;
  initialFiles: File[];
  onComplete: (artifact: ArtifactRef, tool: ToolDef) => void;
}

const CROP_RATIOS = [
  { id: '16:9', label: '16:9', expr: 'min(iw,ih*16/9):min(ih,iw*9/16)' },
  { id: '9:16', label: '9:16', expr: 'min(iw,ih*9/16):min(ih,iw*16/9)' },
  { id: '1:1', label: '1:1', expr: 'min(iw,ih):min(iw,ih)' },
  { id: '4:5', label: '4:5', expr: 'min(iw,ih*4/5):min(ih,iw*5/4)' },
  { id: '4:3', label: '4:3', expr: 'min(iw,ih*4/3):min(ih,iw*3/4)' },
] as const;

export function VideoToolsSuite({ tool, initialFiles, onComplete }: VideoToolsSuiteProps) {
  const [file, setFile] = useState<File | null>(initialFiles[0] ?? null);
  const [overlayFile, setOverlayFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [duration, setDuration] = useState(0);

  // Params
  const [startSec, setStartSec] = useState(0);
  const [endSec, setEndSec] = useState(10);
  const [cropId, setCropId] = useState('16:9');
  const [rotateDeg, setRotateDeg] = useState<90 | 180 | 270>(90);
  const [flipMode, setFlipMode] = useState<'hflip' | 'vflip' | 'both'>('hflip');
  const [resizeWidth, setResizeWidth] = useState(1280);
  const [loopCount, setLoopCount] = useState(2);
  const [volume, setVolume] = useState(1.5);
  const [mute, setMute] = useState(false);
  const [speed, setSpeed] = useState(1.5);
  const [mixAudio, setMixAudio] = useState(false);
  const [audioGain, setAudioGain] = useState(1.0);
  const [imgPos, setImgPos] = useState<'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'center'>('bottom-right');
  const [imgWidth, setImgWidth] = useState(180);
  const [captionText, setCaptionText] = useState('CalmTools');
  const [captionSize, setCaptionSize] = useState(42);
  const [captionColor, setCaptionColor] = useState('#ffffff');
  const [captionBg, setCaptionBg] = useState(0.5);
  const [captionY, setCaptionY] = useState<'top' | 'center' | 'bottom'>('bottom');

  // Job state
  const [working, setWorking] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ArtifactRef | null>(null);

  useEffect(() => {
    if (initialFiles[0] && initialFiles[0] !== file) {
      setFile(initialFiles[0]);
    }
    if (initialFiles[1]) setOverlayFile(initialFiles[1]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFiles]);

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      setDuration(0);
      setStartSec(0);
      setEndSec(10);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    setDuration(0);
    setStartSec(0);
    setEndSec(10);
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
      const getExt = (name: string, fallback: string) => {
        const dotIdx = name.lastIndexOf('.');
        return dotIdx >= 0 && dotIdx < name.length - 1 ? name.slice(dotIdx + 1).toLowerCase() : fallback;
      };
      const ext = getExt(file.name, 'mp4');
      const inName = `input.${ext}`;
      const outName = 'output.mp4';
      const inputs: { name: string; file: Blob }[] = [{ name: inName, file }];
      let args: string[] = [];
      let config = 'edited';

      switch (tool.id) {
        case 'video-trim': {
          const effectiveStart = duration > 0 ? Math.min(Math.max(0, startSec), duration) : Math.max(0, startSec);
          const effectiveEnd = duration > 0 ? Math.min(Math.max(0, endSec), duration) : Math.max(0, endSec);
          if (effectiveEnd <= effectiveStart) {
            throw new Error('End time must be greater than start time.');
          }
          if (duration > 0 && effectiveStart >= duration) {
            throw new Error('Start time must be shorter than the video duration.');
          }
          config = `trim_${effectiveStart.toFixed(1)}s_to_${effectiveEnd.toFixed(1)}s`;
          args = [
            '-y',
            '-ss', effectiveStart.toFixed(2),
            '-to', effectiveEnd.toFixed(2),
            '-i', inName,
            '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
            '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac',
            '-movflags', '+faststart',
            outName,
          ];
          break;
        }
        case 'crop-video': {
          const ratio = CROP_RATIOS.find((r) => r.id === cropId) ?? CROP_RATIOS[0];
          config = `crop_${cropId.replace(':', 'x')}`;
          args = [
            '-y',
            '-i', inName,
            '-vf', `crop=${ratio.expr},scale=trunc(iw/2)*2:trunc(ih/2)*2`,
            '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'copy',
            outName,
          ];
          break;
        }
        case 'rotate-video': {
          const vf =
            rotateDeg === 90
              ? 'transpose=1'
              : rotateDeg === 270
              ? 'transpose=2'
              : 'transpose=1,transpose=1';
          config = `rotated_${rotateDeg}deg`;
          args = [
            '-y',
            '-i', inName,
            '-vf', `${vf},scale=trunc(iw/2)*2:trunc(ih/2)*2`,
            '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'copy',
            outName,
          ];
          break;
        }
        case 'flip-video': {
          const vf = flipMode === 'both' ? 'hflip,vflip' : flipMode;
          config = flipMode === 'both' ? 'flip_both' : flipMode === 'hflip' ? 'flip_h' : 'flip_v';
          args = [
            '-y',
            '-i', inName,
            '-vf', `${vf},scale=trunc(iw/2)*2:trunc(ih/2)*2`,
            '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'copy',
            outName,
          ];
          break;
        }
        case 'video-resize': {
          const evenWidth = Math.max(160, Math.floor(resizeWidth / 2) * 2);
          config = `resized_w${evenWidth}`;
          args = [
            '-y',
            '-i', inName,
            '-vf', `scale=${evenWidth}:-2`,
            '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'copy',
            outName,
          ];
          break;
        }
        case 'loop-video':
          config = `loop_${loopCount}x`;
          args = [
            '-y',
            '-stream_loop', String(Math.max(0, loopCount - 1)),
            '-i', inName,
            '-c', 'copy',
            outName,
          ];
          break;
        case 'video-volume':
          config = mute ? 'muted' : `vol_${Math.round(volume * 100)}pct`;
          args = mute
            ? ['-y', '-i', inName, '-an', '-c:v', 'copy', outName]
            : ['-y', '-i', inName, '-af', `volume=${volume.toFixed(2)}`, '-c:v', 'copy', '-c:a', 'aac', outName];
          break;
        case 'video-speed':
          config = `speed_${speed.toFixed(2)}x`;
          args = [
            '-y',
            '-i', inName,
            '-filter_complex', `[0:v]setpts=${(1 / speed).toFixed(4)}*PTS,scale=trunc(iw/2)*2:trunc(ih/2)*2[v];[0:a]${buildAtempoChain(speed)}[a]`,
            '-map', '[v]', '-map', '[a]',
            '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac',
            outName,
          ];
          break;
        case 'add-audio-video': {
          if (!overlayFile) throw new Error('Please choose an audio file to add.');
          if (overlayFile.size === 0) throw new Error(`"${overlayFile.name}" is empty.`);
          const aExt = getExt(overlayFile.name, 'mp3');
          const aName = `track.${aExt}`;
          inputs.push({ name: aName, file: overlayFile });
          config = mixAudio ? 'audio_mixed' : 'audio_replaced';
          args = mixAudio
            ? [
                '-y',
                '-i', inName, '-i', aName,
                '-filter_complex', `[1:a]volume=${audioGain.toFixed(2)}[a2];[0:a][a2]amix=inputs=2:duration=first[aout]`,
                '-map', '0:v', '-map', '[aout]',
                '-c:v', 'copy', '-c:a', 'aac', '-shortest',
                outName,
              ]
            : [
                '-y',
                '-i', inName, '-i', aName,
                '-map', '0:v', '-map', '1:a',
                '-af', `volume=${audioGain.toFixed(2)}`,
                '-c:v', 'copy', '-c:a', 'aac', '-shortest',
                outName,
              ];
          break;
        }
        case 'add-image-video': {
          if (!overlayFile) throw new Error('Please choose an image overlay.');
          if (overlayFile.size === 0) throw new Error(`"${overlayFile.name}" is empty.`);
          const iExt = getExt(overlayFile.name, 'png');
          const iName = `overlay.${iExt}`;
          inputs.push({ name: iName, file: overlayFile });
          const posMap = {
            'top-left': '20:20',
            'top-right': 'W-w-20:20',
            'bottom-left': '20:H-h-20',
            'bottom-right': 'W-w-20:H-h-20',
            center: '(W-w)/2:(H-h)/2',
          };
          config = `overlay_${imgPos}`;
          args = [
            '-y',
            '-i', inName, '-i', iName,
            '-filter_complex', `[1:v]scale=${imgWidth}:-1[ov];[0:v][ov]overlay=${posMap[imgPos]},scale=trunc(iw/2)*2:trunc(ih/2)*2[v]`,
            '-map', '[v]', '-map', '0:a?',
            '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'copy',
            outName,
          ];
          break;
        }
        case 'add-text-video': {
          if (!captionText.trim()) throw new Error('Enter text to overlay.');
          const pngBlob = await renderTextOverlayPng(captionText, {
            fontSize: captionSize,
            color: captionColor,
            bgOpacity: captionBg,
            width: 960,
            height: 220,
          });
          inputs.push({ name: 'caption.png', file: pngBlob });
          const yExpr = captionY === 'top' ? '24' : captionY === 'center' ? '(H-h)/2' : 'H-h-24';
          config = `text_${captionY}`;
          args = [
            '-y',
            '-i', inName, '-i', 'caption.png',
            '-filter_complex', `[1:v][0:v]scale2ref=w=min(iw\\,main_w*0.9):h=ow/mdar[txt][base];[base][txt]overlay=(W-w)/2:${yExpr},scale=trunc(iw/2)*2:trunc(ih/2)*2[v]`,
            '-map', '[v]', '-map', '0:a?',
            '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'copy',
            outName,
          ];
          break;
        }
        default:
          throw new Error('Unsupported video tool.');
      }

      let blob: Blob;
      try {
        blob = await runFFmpeg({
          inputs,
          outputName: outName,
          outputMime: 'video/mp4',
          args,
          onProgress: setProgress,
          onStatus: setStatusMsg,
        });
      } catch (runErr) {
        if (tool.id === 'video-speed') {
          setStatusMsg('No audio stream detected — retrying video only...');
          blob = await runFFmpeg({
            inputs,
            outputName: outName,
            outputMime: 'video/mp4',
            args: [
              '-y',
              '-i', inName,
              '-vf', `setpts=${(1 / speed).toFixed(4)}*PTS,scale=trunc(iw/2)*2:trunc(ih/2)*2`,
              '-an',
              '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
              outName,
            ],
            onProgress: setProgress,
            onStatus: setStatusMsg,
          });
        } else if (tool.id === 'add-audio-video' && mixAudio) {
          const aDot = overlayFile!.name.lastIndexOf('.');
          const aExt = aDot >= 0 && aDot < overlayFile!.name.length - 1 ? overlayFile!.name.slice(aDot + 1).toLowerCase() : 'mp3';
          const aName = `track.${aExt}`;
          setStatusMsg('Original video is silent — adding new audio track...');
          blob = await runFFmpeg({
            inputs,
            outputName: outName,
            outputMime: 'video/mp4',
            args: [
              '-y',
              '-i', inName, '-i', aName,
              '-map', '0:v', '-map', '1:a',
              '-af', `volume=${audioGain.toFixed(2)}`,
              '-c:v', 'copy', '-c:a', 'aac', '-shortest',
              outName,
            ],
            onProgress: setProgress,
            onStatus: setStatusMsg,
          });
        } else {
          throw runErr;
        }
      }

      const finalName = buildOutputFileName(file.name, config, 'mp4');
      const art: ArtifactRef = {
        id: uid('art'),
        name: finalName,
        mimeType: 'video/mp4',
        size: blob.size,
        blob,
        toolId: tool.id,
        createdAt: Date.now(),
      };
      setResult(art);
      onComplete(art, tool);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Video processing failed.');
    } finally {
      setWorking(false);
      setStatusMsg('');
    }
  };

  return (
    <div className="space-y-5">
      {/* 1 · Source */}
      <section className="space-y-2.5">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-accent">
          1 · Source
        </p>
        {!file ? (
          <Dropzone
            accept="video/*"
            label="Drop a video file"
            sublabel="MP4, MOV, WebM, MKV, AVI — processed locally via FFmpeg.wasm"
            onFiles={(files) => setFile(files[0])}
          />
        ) : (
          <div className="space-y-2">
            {previewUrl && (
              <div className="overflow-hidden rounded-2xl border border-line bg-black">
                <video
                  src={previewUrl}
                  controls
                  playsInline
                  onLoadedMetadata={(e) => {
                    const dur = e.currentTarget.duration;
                    if (Number.isFinite(dur) && dur > 0) {
                      setDuration(dur);
                      setEndSec(dur);
                    }
                  }}
                  className="max-h-48 w-full object-contain"
                />
              </div>
            )}
            <div className="flex items-center justify-between gap-2 rounded-xl border border-line bg-bg/60 px-3 py-2 text-xs">
              <span className="truncate font-semibold text-ink">{file.name}</span>
              <button
                type="button"
                onClick={() => setFile(null)}
                className="shrink-0 rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] font-medium text-muted hover:text-ink"
              >
                Change
              </button>
            </div>
          </div>
        )}

        {(tool.id === 'add-audio-video' || tool.id === 'add-image-video') && (
          <div className="pt-1">
            {!overlayFile ? (
              <Dropzone
                compact
                accept={tool.id === 'add-audio-video' ? 'audio/*' : 'image/*'}
                label={tool.id === 'add-audio-video' ? 'Choose audio track' : 'Choose image / watermark'}
                sublabel={tool.id === 'add-audio-video' ? 'MP3, WAV, M4A, OGG' : 'PNG, JPG, WebP'}
                onFiles={(files) => setOverlayFile(files[0])}
              />
            ) : (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-line bg-soft/40 px-3 py-2 text-xs">
                <span className="truncate font-medium text-ink">{overlayFile.name}</span>
                <button
                  type="button"
                  onClick={() => setOverlayFile(null)}
                  className="text-[11px] font-semibold text-accent hover:underline"
                >
                  Change
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-600 dark:text-red-300">
          {error}
        </div>
      )}

      {/* 2 · Adjust */}
      <section className="space-y-3">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-muted">
          2 · Adjust
        </p>
        <div className="space-y-3 rounded-2xl border border-line bg-bg/50 p-4 text-xs">
          {tool.id === 'video-trim' && (
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="text-muted">Start (sec)</span>
                <input
                  type="number"
                  min={0}
                  max={duration || undefined}
                  step={0.1}
                  value={startSec}
                  onChange={(e) => {
                    const v = Math.max(0, Number(e.target.value) || 0);
                    setStartSec(duration > 0 ? Math.min(v, duration) : v);
                  }}
                  className="h-9 w-full rounded-lg border border-line bg-surface px-2.5 text-ink"
                />
              </label>
              <label className="space-y-1">
                <span className="text-muted">End (sec)</span>
                <input
                  type="number"
                  min={0.1}
                  max={duration || undefined}
                  step={0.1}
                  value={Number(endSec.toFixed(1))}
                  onChange={(e) => {
                    const v = Math.max(0.1, Number(e.target.value) || 0.1);
                    setEndSec(duration > 0 ? Math.min(v, duration) : v);
                  }}
                  className="h-9 w-full rounded-lg border border-line bg-surface px-2.5 text-ink"
                />
              </label>
            </div>
          )}

          {tool.id === 'crop-video' && (
            <div className="grid grid-cols-5 gap-1.5">
              {CROP_RATIOS.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setCropId(r.id)}
                  className={`rounded-xl border py-2 font-semibold ${
                    cropId === r.id ? 'border-accent bg-soft text-accent' : 'border-line bg-surface text-muted'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          )}

          {tool.id === 'rotate-video' && (
            <div className="grid grid-cols-3 gap-2">
              {([90, 180, 270] as const).map((a) => (
                <button
                  key={a}
                  type="button"
                  onClick={() => setRotateDeg(a)}
                  className={`rounded-xl border py-2 font-semibold ${
                    rotateDeg === a ? 'border-accent bg-soft text-accent' : 'border-line bg-surface text-muted'
                  }`}
                >
                  {a}° CW
                </button>
              ))}
            </div>
          )}

          {tool.id === 'flip-video' && (
            <div className="grid grid-cols-3 gap-2">
              {([
                { id: 'hflip', label: 'Horizontal' },
                { id: 'vflip', label: 'Vertical' },
                { id: 'both', label: 'Both' },
              ] as const).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFlipMode(opt.id)}
                  className={`rounded-xl border py-2 font-semibold ${
                    flipMode === opt.id ? 'border-accent bg-soft text-accent' : 'border-line bg-surface text-muted'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          {tool.id === 'video-resize' && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-4 gap-1.5">
                {[1920, 1280, 854, 640].map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => setResizeWidth(w)}
                    className={`rounded-xl border py-2 font-semibold ${
                      resizeWidth === w ? 'border-accent bg-soft text-accent' : 'border-line bg-surface text-muted'
                    }`}
                  >
                    {w}w
                  </button>
                ))}
              </div>
              <label className="block space-y-1">
                <span className="text-muted">Custom width (px, height auto)</span>
                <input
                  type="number"
                  min={160}
                  max={3840}
                  step={2}
                  value={resizeWidth}
                  onChange={(e) => setResizeWidth(Math.max(160, Number(e.target.value) || 1280))}
                  className="h-9 w-full rounded-lg border border-line bg-surface px-2.5 text-ink"
                />
              </label>
            </div>
          )}

          {tool.id === 'loop-video' && (
            <label className="block space-y-1.5">
              <div className="flex justify-between">
                <span className="text-muted">Repeat count</span>
                <span className="font-mono font-semibold text-ink">{loopCount}×</span>
              </div>
              <input
                type="range"
                min={2}
                max={10}
                value={loopCount}
                onChange={(e) => setLoopCount(Number(e.target.value))}
                className="calm-range w-full"
              />
            </label>
          )}

          {tool.id === 'video-volume' && (
            <div className="space-y-2.5">
              <label className="block space-y-1">
                <div className="flex justify-between">
                  <span className="text-muted">Volume Gain</span>
                  <span className="font-mono font-semibold text-ink">{Math.round(volume * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={4}
                  step={0.05}
                  disabled={mute}
                  value={volume}
                  onChange={(e) => setVolume(Number(e.target.value))}
                  className="calm-range w-full"
                />
              </label>
              <label className="flex items-center gap-2 text-ink">
                <input type="checkbox" checked={mute} onChange={(e) => setMute(e.target.checked)} className="h-4 w-4 accent-accent" />
                Mute / remove audio track completely
              </label>
            </div>
          )}

          {tool.id === 'video-speed' && (
            <label className="block space-y-1.5">
              <div className="flex justify-between">
                <span className="text-muted">Playback Speed</span>
                <span className="font-mono font-semibold text-ink">{speed.toFixed(2)}×</span>
              </div>
              <input
                type="range"
                min={0.25}
                max={4.0}
                step={0.05}
                value={speed}
                onChange={(e) => setSpeed(Number(e.target.value))}
                className="calm-range w-full"
              />
            </label>
          )}

          {tool.id === 'add-audio-video' && (
            <div className="space-y-2.5">
              <label className="flex items-center gap-2 text-ink">
                <input type="checkbox" checked={mixAudio} onChange={(e) => setMixAudio(e.target.checked)} className="h-4 w-4 accent-accent" />
                Mix with original video audio (unchecked = replace)
              </label>
              <label className="block space-y-1">
                <div className="flex justify-between">
                  <span className="text-muted">Added Audio Volume</span>
                  <span className="font-mono font-semibold text-ink">{Math.round(audioGain * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={3}
                  step={0.1}
                  value={audioGain}
                  onChange={(e) => setAudioGain(Number(e.target.value))}
                  className="calm-range w-full"
                />
              </label>
            </div>
          )}

          {tool.id === 'add-image-video' && (
            <div className="space-y-2.5">
              <label className="block space-y-1">
                <span className="text-muted">Position</span>
                <select
                  value={imgPos}
                  onChange={(e) => setImgPos(e.target.value as typeof imgPos)}
                  className="h-9 w-full rounded-lg border border-line bg-surface px-2.5 text-ink"
                >
                  <option value="bottom-right">Bottom Right</option>
                  <option value="bottom-left">Bottom Left</option>
                  <option value="top-right">Top Right</option>
                  <option value="top-left">Top Left</option>
                  <option value="center">Center</option>
                </select>
              </label>
              <label className="block space-y-1">
                <div className="flex justify-between">
                  <span className="text-muted">Overlay Width</span>
                  <span className="font-mono font-semibold text-ink">{imgWidth}px</span>
                </div>
                <input
                  type="range"
                  min={48}
                  max={640}
                  step={8}
                  value={imgWidth}
                  onChange={(e) => setImgWidth(Number(e.target.value))}
                  className="calm-range w-full"
                />
              </label>
            </div>
          )}

          {tool.id === 'add-text-video' && (
            <div className="space-y-2.5">
              <input
                type="text"
                value={captionText}
                onChange={(e) => setCaptionText(e.target.value)}
                placeholder="Text overlay..."
                className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-ink"
              />
              <div className="grid grid-cols-3 gap-2">
                {(['top', 'center', 'bottom'] as const).map((pos) => (
                  <button
                    key={pos}
                    type="button"
                    onClick={() => setCaptionY(pos)}
                    className={`rounded-xl border py-1.5 font-semibold capitalize ${
                      captionY === pos ? 'border-accent bg-soft text-accent' : 'border-line bg-surface text-muted'
                    }`}
                  >
                    {pos}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-muted">Size · {captionSize}px</span>
                  <input type="range" min={18} max={96} value={captionSize} onChange={(e) => setCaptionSize(Number(e.target.value))} className="calm-range w-full" />
                </label>
                <label className="space-y-1">
                  <span className="text-muted">Backdrop · {Math.round(captionBg * 100)}%</span>
                  <input type="range" min={0} max={1} step={0.1} value={captionBg} onChange={(e) => setCaptionBg(Number(e.target.value))} className="calm-range w-full" />
                </label>
              </div>
              <label className="flex items-center justify-between">
                <span className="text-muted">Text Color</span>
                <input type="color" value={captionColor} onChange={(e) => setCaptionColor(e.target.value)} className="h-7 w-10 rounded border border-line bg-surface" />
              </label>
            </div>
          )}
        </div>
      </section>

      {/* 3 · Export */}
      <section className="space-y-2.5">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-muted">
          3 · Export
        </p>

        {working && (
          <div className="space-y-1.5 rounded-xl border border-line bg-bg/60 p-3">
            <div className="flex justify-between text-[11px]">
              <span className="text-muted">{statusMsg || 'Processing...'}</span>
              <span className="font-mono font-semibold text-accent">{Math.round(progress * 100)}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-raise">
              <div
                style={{ width: `${Math.round(progress * 100)}%` }}
                className="h-full rounded-full bg-accent transition-all"
              />
            </div>
          </div>
        )}

        <button
          type="button"
          disabled={!file || working}
          onClick={handleRun}
          className="flex h-12 w-full items-center justify-center rounded-xl bg-accent px-4 text-sm font-semibold text-on hover:opacity-95 disabled:cursor-not-allowed disabled:bg-raise disabled:text-muted"
        >
          {working ? 'Processing on device...' : `Run ${tool.title}`}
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
