import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile } from '@ffmpeg/util';

let ffmpegInstance: FFmpeg | null = null;
let loadPromise: Promise<FFmpeg> | null = null;
let execQueue: Promise<void> = Promise.resolve();

export async function getFFmpeg(): Promise<FFmpeg> {
  if (ffmpegInstance && ffmpegInstance.loaded) {
    return ffmpegInstance;
  }

  if (!loadPromise) {
    loadPromise = (async () => {
      const ff = new FFmpeg();
      try {
        await ff.load({
          coreURL: '/wasm/ffmpeg-core.js',
          wasmURL: '/wasm/ffmpeg-core.wasm',
        });
        ffmpegInstance = ff;
        return ff;
      } catch (err) {
        loadPromise = null;
        throw err;
      }
    })();
  }

  return await loadPromise;
}

export interface RunFFmpegOptions {
  inputs: { name: string; file: Blob }[];
  outputName: string;
  outputMime: string;
  /** FFmpeg CLI args; callers should include `-y` for overwrite safety. */
  args: string[];
  onProgress?: (ratio: number) => void;
  onStatus?: (msg: string) => void;
}

export async function runFFmpeg(opts: RunFFmpegOptions): Promise<Blob> {
  const run = async (): Promise<Blob> => {
    opts.onStatus?.('Loading local FFmpeg engine...');
    const ff = await getFFmpeg();

    const progressHandler = opts.onProgress
      ? ({ progress }: { progress: number }) => {
          opts.onProgress?.(Math.max(0, Math.min(1, progress)));
        }
      : null;

    if (progressHandler) {
      ff.on('progress', progressHandler);
    }

    // Clean up any leftover temp names after run
    const written: string[] = [];
    try {
      opts.onStatus?.('Preparing file(s)...');
      for (const inp of opts.inputs) {
        await ff.writeFile(inp.name, await fetchFile(inp.file));
        written.push(inp.name);
      }

      opts.onStatus?.('Processing on device...');
      const code = await ff.exec(opts.args);
      if (code !== 0) {
        throw new Error(`FFmpeg exited with code ${code}. Check input format and options.`);
      }

      const outData = await ff.readFile(opts.outputName);
      const bytes =
        typeof outData === 'string' ? new TextEncoder().encode(outData) : new Uint8Array(outData);
      return new Blob([bytes], { type: opts.outputMime });
    } finally {
      if (progressHandler) {
        ff.off('progress', progressHandler);
      }
      for (const n of [...written, opts.outputName]) {
        try {
          await ff.deleteFile(n);
        } catch {
          // ignore missing temp files
        }
      }
    }
  };

  const next = execQueue.then(run, run);
  execQueue = next.then(
    () => undefined,
    () => undefined
  );
  return await next;
}

export function buildAtempoChain(speed: number): string {
  const filters: string[] = [];
  const safe = Number.isFinite(speed) ? speed : 1.0;
  let remaining = Math.max(0.25, Math.min(4.0, safe));
  while (remaining > 2.0) {
    filters.push('atempo=2.0');
    remaining /= 2.0;
  }
  while (remaining < 0.5) {
    filters.push('atempo=0.5');
    remaining /= 0.5;
  }
  filters.push(`atempo=${remaining.toFixed(3)}`);
  return filters.join(',');
}

/**
 * Renders styled text onto a transparent PNG using HTML5 Canvas so FFmpeg.wasm
 * can composite captions with zero bundled font files.
 */
export async function renderTextOverlayPng(
  text: string,
  opts: { fontSize: number; color: string; bgOpacity: number; width: number; height: number }
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = opts.width;
  canvas.height = opts.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable.');

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.font = `700 ${opts.fontSize}px ui-sans-serif, system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const maxTextWidth = Math.max(40, canvas.width - 72);
  const wrapLine = (raw: string): string[] => {
    if (ctx.measureText(raw).width <= maxTextWidth) return [raw];
    const words = raw.split(/\s+/);
    const wrapped: string[] = [];
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (!current || ctx.measureText(candidate).width <= maxTextWidth) {
        current = candidate;
      } else {
        wrapped.push(current);
        current = word;
      }
    }
    if (current) wrapped.push(current);
    return wrapped;
  };

  const lines = text.split('\n').flatMap(wrapLine);
  const lineHeight = opts.fontSize * 1.25;
  const maxWidth = Math.max(
    ...lines.map((l) => Math.min(ctx.measureText(l).width, maxTextWidth)),
    40
  );
  const boxW = Math.min(canvas.width - 32, maxWidth + 40);
  const boxH = Math.min(canvas.height, lines.length * lineHeight + 24);
  const boxX = (canvas.width - boxW) / 2;
  const boxY = Math.max(0, (canvas.height - boxH) / 2);

  if (opts.bgOpacity > 0) {
    ctx.fillStyle = `rgba(0,0,0,${opts.bgOpacity})`;
    ctx.fillRect(boxX, boxY, boxW, boxH);
  }

  ctx.fillStyle = opts.color;
  lines.forEach((line, idx) => {
    const y = boxY + 12 + lineHeight * (idx + 0.5);
    ctx.fillText(line, canvas.width / 2, y, maxTextWidth);
  });

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Text overlay PNG generation failed.'))),
      'image/png'
    );
  });
}
