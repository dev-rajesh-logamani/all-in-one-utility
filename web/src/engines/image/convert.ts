import { zipSync } from 'fflate';
import { buildOutputFileName } from '../utils';

export type ImageOutputFormat = 'image/webp' | 'image/jpeg' | 'image/png' | 'image/bmp';

export const IMAGE_FORMATS: { mime: ImageOutputFormat; ext: string; label: string }[] = [
  { mime: 'image/webp', ext: 'webp', label: 'WebP (Smallest)' },
  { mime: 'image/jpeg', ext: 'jpg', label: 'JPG (Universal)' },
  { mime: 'image/png', ext: 'png', label: 'PNG (Lossless)' },
  { mime: 'image/bmp', ext: 'bmp', label: 'BMP (Uncompressed)' },
];

export interface ImageConvertOptions {
  format: ImageOutputFormat;
  quality: number;
  scalePercent: number;
  maxWidth: number | null;
  bgColor: string;
}

export interface ConvertedImageResult {
  name: string;
  blob: Blob;
  width: number;
  height: number;
  originalSize: number;
}

function encodeBmp(imageData: ImageData): Blob {
  const { width, height, data } = imageData;
  const rowSize = Math.floor((24 * width + 31) / 32) * 4;
  const pixelArraySize = rowSize * height;
  const buffer = new ArrayBuffer(54 + pixelArraySize);
  const view = new DataView(buffer);

  // BMP header
  view.setUint8(0, 0x42); // B
  view.setUint8(1, 0x4d); // M
  view.setUint32(2, 54 + pixelArraySize, true);
  view.setUint32(10, 54, true);

  // DIB header (BITMAPINFOHEADER)
  view.setUint32(14, 40, true);
  view.setInt32(18, width, true);
  view.setInt32(22, -height, true); // top-down
  view.setUint16(26, 1, true);
  view.setUint16(28, 24, true);
  view.setUint32(34, pixelArraySize, true);

  for (let y = 0; y < height; y++) {
    const rowStart = 54 + y * rowSize;
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const outIdx = rowStart + x * 3;
      view.setUint8(outIdx, data[idx + 2]); // B
      view.setUint8(outIdx + 1, data[idx + 1]); // G
      view.setUint8(outIdx + 2, data[idx]); // R
    }
  }

  return new Blob([buffer], { type: 'image/bmp' });
}

export async function convertImageFile(
  file: File,
  opts: ImageConvertOptions
): Promise<ConvertedImageResult> {
  const bitmap = await createImageBitmap(file);
  try {
    let targetW = Math.max(1, Math.round((bitmap.width * opts.scalePercent) / 100));
    let targetH = Math.max(1, Math.round((bitmap.height * opts.scalePercent) / 100));

    if (opts.maxWidth && opts.maxWidth > 0 && targetW > opts.maxWidth) {
      const ratio = opts.maxWidth / targetW;
      targetW = opts.maxWidth;
      targetH = Math.max(1, Math.round(targetH * ratio));
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not initialize 2D canvas context.');

    if (opts.format === 'image/jpeg' || opts.format === 'image/bmp') {
      ctx.fillStyle = opts.bgColor || '#ffffff';
      ctx.fillRect(0, 0, targetW, targetH);
    }

    ctx.drawImage(bitmap, 0, 0, targetW, targetH);

    const ext = IMAGE_FORMATS.find((f) => f.mime === opts.format)?.ext ?? 'webp';
    const qualityTag = opts.format === 'image/png' || opts.format === 'image/bmp'
      ? ''
      : `q${Math.round(opts.quality * 100)}`;
    const sizeTag = opts.maxWidth && opts.maxWidth > 0 ? `w${opts.maxWidth}` : `${opts.scalePercent}pct`;
    const targetConfig = [ext, qualityTag, sizeTag].filter(Boolean).join('_');
    const outName = buildOutputFileName(file.name, targetConfig, ext);

    let blob: Blob;
    if (opts.format === 'image/bmp') {
      blob = encodeBmp(ctx.getImageData(0, 0, targetW, targetH));
    } else {
      blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Image encoding failed.'))),
          opts.format,
          opts.format === 'image/png' ? undefined : opts.quality
        );
      });
    }

    return { name: outName, blob, width: targetW, height: targetH, originalSize: file.size };
  } finally {
    bitmap.close();
  }
}

export function deduplicateFileName(name: string, used: Set<string>): string {
  if (!used.has(name)) return name;
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : '';
  let n = 2;
  while (used.has(`${stem}_${n}${ext}`)) {
    n++;
  }
  return `${stem}_${n}${ext}`;
}

export async function bundleImagesZip(items: ConvertedImageResult[]): Promise<Blob> {
  const entries: Record<string, Uint8Array> = {};
  const used = new Set<string>();
  for (const item of items) {
    const uniqueName = deduplicateFileName(item.name, used);
    used.add(uniqueName);
    entries[uniqueName] = new Uint8Array(await item.blob.arrayBuffer());
  }
  const zipped = zipSync(entries, { level: 6 });
  return new Blob([new Uint8Array(zipped)], { type: 'application/zip' });
}
