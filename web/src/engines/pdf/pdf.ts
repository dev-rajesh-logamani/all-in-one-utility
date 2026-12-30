import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { zipSync } from 'fflate';
import { buildOutputFileName } from '../utils';

// Configure PDF.js worker strictly from local bundled asset (100% offline)
pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

export interface PdfRenderResult {
  name: string;
  blob: Blob;
  pageNumber: number;
  width: number;
  height: number;
}

export async function getPdfPageCount(file: File): Promise<number> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  return doc.getPageCount();
}

export async function inspectPdf(file: File): Promise<{ pageCount: number; encrypted: boolean }> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length === 0) {
    throw new Error('The selected PDF file is empty.');
  }
  try {
    const doc = await PDFDocument.load(bytes);
    return { pageCount: doc.getPageCount(), encrypted: false };
  } catch {
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
    return { pageCount: doc.getPageCount(), encrypted: doc.isEncrypted };
  }
}

/**
 * Parse human page range strings like "1-3, 5, 7-9" into 0-based page indices.
 */
export function parsePageRange(input: string, totalPages: number): number[] {
  const trimmed = input.trim();
  if (!trimmed) {
    return Array.from({ length: totalPages }, (_, i) => i);
  }
  const set = new Set<number>();
  for (const part of trimmed.split(',')) {
    const token = part.trim();
    if (!token) continue;
    if (token.includes('-')) {
      const [aRaw, bRaw] = token.split('-').map((s) => parseInt(s.trim(), 10));
      if (!Number.isFinite(aRaw) || !Number.isFinite(bRaw)) continue;
      const start = Math.max(1, Math.min(aRaw, bRaw));
      const end = Math.min(totalPages, Math.max(aRaw, bRaw));
      for (let p = start; p <= end; p++) set.add(p - 1);
    } else {
      const p = parseInt(token, 10);
      if (Number.isFinite(p) && p >= 1 && p <= totalPages) set.add(p - 1);
    }
  }
  return Array.from(set).sort((a, b) => a - b);
}

export async function mergePdfs(files: File[]): Promise<{ name: string; blob: Blob }> {
  if (files.length < 2) {
    throw new Error('Select at least 2 PDF files to merge.');
  }
  const merged = await PDFDocument.create();
  for (const f of files) {
    const bytes = new Uint8Array(await f.arrayBuffer());
    const src = await PDFDocument.load(bytes);
    const copied = await merged.copyPages(src, src.getPageIndices());
    copied.forEach((p) => merged.addPage(p));
  }
  const outBytes = await merged.save({ useObjectStreams: true });
  const blob = new Blob([new Uint8Array(outBytes)], { type: 'application/pdf' });
  const name = buildOutputFileName(files[0].name, `merged_${files.length}_pdfs`, 'pdf');
  return { name, blob };
}

export async function splitPdf(
  file: File,
  mode: 'range' | 'all',
  rangeText: string
): Promise<{ name: string; blob: Blob; pageCount: number }> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const src = await PDFDocument.load(bytes);
  const total = src.getPageCount();

  if (mode === 'all') {
    const zipEntries: Record<string, Uint8Array> = {};
    for (let i = 0; i < total; i++) {
      const single = await PDFDocument.create();
      const [page] = await single.copyPages(src, [i]);
      single.addPage(page);
      const pdfBytes = await single.save({ useObjectStreams: true });
      const entryName = buildOutputFileName(file.name, `page_${i + 1}`, 'pdf');
      zipEntries[entryName] = pdfBytes;
    }
    const zipped = zipSync(zipEntries, { level: 6 });
    return {
      name: buildOutputFileName(file.name, `split_all_${total}_pages`, 'zip'),
      blob: new Blob([new Uint8Array(zipped)], { type: 'application/zip' }),
      pageCount: total,
    };
  }

  const indices = parsePageRange(rangeText, total);
  if (indices.length === 0) {
    throw new Error(`No valid pages found in "${rangeText}". Document has ${total} page(s).`);
  }
  const out = await PDFDocument.create();
  const copied = await out.copyPages(src, indices);
  copied.forEach((p) => out.addPage(p));
  const outBytes = await out.save({ useObjectStreams: true });
  const slug = rangeText.trim() ? `split_${rangeText}` : `split_1_to_${total}`;
  return {
    name: buildOutputFileName(file.name, slug, 'pdf'),
    blob: new Blob([new Uint8Array(outBytes)], { type: 'application/pdf' }),
    pageCount: indices.length,
  };
}

export async function rotatePdf(
  file: File,
  angleDeg: 90 | 180 | 270,
  rangeText: string
): Promise<{ name: string; blob: Blob }> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const doc = await PDFDocument.load(bytes);
  const total = doc.getPageCount();
  const indices = parsePageRange(rangeText, total);
  if (indices.length === 0) {
    throw new Error(`No valid pages found in "${rangeText}". Document has ${total} page(s).`);
  }
  for (const idx of indices) {
    const page = doc.getPage(idx);
    const current = page.getRotation().angle;
    page.setRotation(degrees((current + angleDeg) % 360));
  }
  const outBytes = await doc.save({ useObjectStreams: true });
  const config = rangeText.trim() ? `rotated_${angleDeg}deg_${rangeText}` : `rotated_${angleDeg}deg`;
  return {
    name: buildOutputFileName(file.name, config, 'pdf'),
    blob: new Blob([new Uint8Array(outBytes)], { type: 'application/pdf' }),
  };
}

export type PageNumberPosition =
  | 'bottom-center'
  | 'bottom-right'
  | 'bottom-left'
  | 'top-center'
  | 'top-right';

export type PageNumberFormat = 'number' | 'page-n' | 'n-of-total';

export async function addPageNumbers(
  file: File,
  opts: {
    position: PageNumberPosition;
    format: PageNumberFormat;
    startNumber: number;
    fontSize: number;
    margin: number;
  }
): Promise<{ name: string; blob: Blob }> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const doc = await PDFDocument.load(bytes);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();
  const total = pages.length;

  pages.forEach((page, i) => {
    const { width, height } = page.getSize();
    const num = opts.startNumber + i;
    const text =
      opts.format === 'page-n'
        ? `Page ${num}`
        : opts.format === 'n-of-total'
        ? `${num} / ${opts.startNumber + total - 1}`
        : `${num}`;

    const textWidth = font.widthOfTextAtSize(text, opts.fontSize);
    let x = (width - textWidth) / 2;
    let y = opts.margin;

    if (opts.position.includes('right')) x = width - textWidth - opts.margin;
    if (opts.position.includes('left')) x = opts.margin;
    if (opts.position.startsWith('top')) y = height - opts.margin - opts.fontSize;

    page.drawText(text, {
      x,
      y,
      size: opts.fontSize,
      font,
      color: rgb(0.25, 0.25, 0.25),
    });
  });

  const outBytes = await doc.save({ useObjectStreams: true });
  return {
    name: buildOutputFileName(file.name, `numbered_${opts.position}`, 'pdf'),
    blob: new Blob([new Uint8Array(outBytes)], { type: 'application/pdf' }),
  };
}

export async function compressPdf(
  file: File,
  level: 'low' | 'medium' | 'high'
): Promise<{ name: string; blob: Blob }> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length === 0) {
    throw new Error('The selected PDF file is empty.');
  }

  // Low: lossless structural optimization via object streams
  if (level === 'low') {
    const doc = await PDFDocument.load(bytes);
    const outBytes = await doc.save({ useObjectStreams: true, addDefaultPage: false });
    return {
      name: buildOutputFileName(file.name, 'compressed_low', 'pdf'),
      blob: new Blob([new Uint8Array(outBytes)], { type: 'application/pdf' }),
    };
  }

  // Medium/High: rasterize pages via PDF.js and re-embed compressed JPEGs
  const scale = level === 'medium' ? 1.4 : 1.0;
  const quality = level === 'medium' ? 0.72 : 0.5;
  const loadingTask = pdfjsLib.getDocument({ data: bytes });
  const outDoc = await PDFDocument.create();
  try {
    const pdf = await loadingTask.promise;
    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const origViewport = page.getViewport({ scale: 1 });
      const renderViewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(renderViewport.width));
      canvas.height = Math.max(1, Math.floor(renderViewport.height));
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) throw new Error('Canvas 2D context unavailable.');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvas, viewport: renderViewport }).promise;
      const jpgBlob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('JPEG compression failed.'))),
          'image/jpeg',
          quality
        );
      });
      const jpgBytes = new Uint8Array(await jpgBlob.arrayBuffer());
      const embedded = await outDoc.embedJpg(jpgBytes);
      const newPage = outDoc.addPage([origViewport.width, origViewport.height]);
      newPage.drawImage(embedded, {
        x: 0,
        y: 0,
        width: origViewport.width,
        height: origViewport.height,
      });
    }
  } finally {
    await loadingTask.destroy();
  }

  const outBytes = await outDoc.save({ useObjectStreams: true });
  return {
    name: buildOutputFileName(file.name, `compressed_${level}`, 'pdf'),
    blob: new Blob([new Uint8Array(outBytes)], { type: 'application/pdf' }),
  };
}

export async function renderPdfToImages(
  file: File,
  format: 'jpg' | 'png',
  opts: { scale: number; quality: number; rangeText: string }
): Promise<{ items: PdfRenderResult[]; zipOrSingleName: string; zipOrSingleBlob: Blob }> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjsLib.getDocument({ data: bytes });
  const mime = format === 'jpg' ? 'image/jpeg' : 'image/png';
  const items: PdfRenderResult[] = [];

  try {
    const pdf = await loadingTask.promise;
    const indices = parsePageRange(opts.rangeText, pdf.numPages);
    if (indices.length === 0) {
      throw new Error(`No valid pages found in "${opts.rangeText}".`);
    }

    for (const zeroIdx of indices) {
      const pNum = zeroIdx + 1;
      const page = await pdf.getPage(pNum);
      const viewport = page.getViewport({ scale: opts.scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const ctx = canvas.getContext('2d', { alpha: format === 'png' });
      if (!ctx) throw new Error('Canvas 2D context unavailable.');
      if (format === 'jpg') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      await page.render({ canvas, viewport }).promise;
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Image render failed.'))),
          mime,
          format === 'jpg' ? opts.quality : undefined
        );
      });
      const config = format === 'jpg'
        ? `page_${pNum}_${opts.scale}x_q${Math.round(opts.quality * 100)}`
        : `page_${pNum}_${opts.scale}x`;
      items.push({
        name: buildOutputFileName(file.name, config, format),
        blob,
        pageNumber: pNum,
        width: canvas.width,
        height: canvas.height,
      });
    }
  } finally {
    await loadingTask.destroy();
  }

  if (items.length === 1) {
    return { items, zipOrSingleName: items[0].name, zipOrSingleBlob: items[0].blob };
  }

  const entries: Record<string, Uint8Array> = {};
  for (const item of items) {
    entries[item.name] = new Uint8Array(await item.blob.arrayBuffer());
  }
  const zipped = zipSync(entries, { level: 6 });
  const zipConfig = format === 'jpg'
    ? `pages_jpg_${opts.scale}x_q${Math.round(opts.quality * 100)}`
    : `pages_png_${opts.scale}x`;
  return {
    items,
    zipOrSingleName: buildOutputFileName(file.name, zipConfig, 'zip'),
    zipOrSingleBlob: new Blob([new Uint8Array(zipped)], { type: 'application/zip' }),
  };
}

export async function unlockPdfWithPassword(
  file: File,
  password: string
): Promise<{ name: string; blob: Blob }> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjsLib.getDocument({ data: bytes, password });
  const outDoc = await PDFDocument.create();

  try {
    let pdf;
    try {
      pdf = await loadingTask.promise;
    } catch {
      throw new Error('Incorrect password or unsupported PDF encryption.');
    }

    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const orig = page.getViewport({ scale: 1 });
      const renderVp = page.getViewport({ scale: 2.0 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(renderVp.width));
      canvas.height = Math.max(1, Math.floor(renderVp.height));
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) throw new Error('Canvas 2D context unavailable.');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, viewport: renderVp }).promise;

      const jpgBlob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Failed to render unlocked page.'))),
          'image/jpeg',
          0.92
        );
      });
      const embedded = await outDoc.embedJpg(new Uint8Array(await jpgBlob.arrayBuffer()));
      const newPage = outDoc.addPage([orig.width, orig.height]);
      newPage.drawImage(embedded, { x: 0, y: 0, width: orig.width, height: orig.height });
    }
  } finally {
    await loadingTask.destroy();
  }

  const outBytes = await outDoc.save({ useObjectStreams: true });
  return {
    name: buildOutputFileName(file.name, 'unlocked', 'pdf'),
    blob: new Blob([new Uint8Array(outBytes)], { type: 'application/pdf' }),
  };
}

export type ImagesToPdfPageSize = 'fit' | 'a4' | 'letter';

export async function imagesToPdf(
  files: File[],
  sourceFormat: 'jpg' | 'png',
  opts: { pageSize: ImagesToPdfPageSize; marginPt: number }
): Promise<{ name: string; blob: Blob }> {
  if (files.length === 0) throw new Error('Add at least one image.');
  const doc = await PDFDocument.create();

  for (const f of files) {
    const bytes = new Uint8Array(await f.arrayBuffer());
    const isPng = f.type === 'image/png' || f.name.toLowerCase().endsWith('.png');
    const embedded = isPng ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);

    if (opts.pageSize === 'fit') {
      const m = opts.marginPt;
      const page = doc.addPage([embedded.width + m * 2, embedded.height + m * 2]);
      page.drawImage(embedded, { x: m, y: m, width: embedded.width, height: embedded.height });
    } else {
      const isLandscape = embedded.width > embedded.height;
      const baseW = opts.pageSize === 'a4' ? 595.28 : 612;
      const baseH = opts.pageSize === 'a4' ? 841.89 : 792;
      const pageW = isLandscape ? baseH : baseW;
      const pageH = isLandscape ? baseW : baseH;
      const availW = Math.max(10, pageW - opts.marginPt * 2);
      const availH = Math.max(10, pageH - opts.marginPt * 2);
      const scale = Math.min(availW / embedded.width, availH / embedded.height);
      const drawW = embedded.width * scale;
      const drawH = embedded.height * scale;

      const page = doc.addPage([pageW, pageH]);
      page.drawImage(embedded, {
        x: (pageW - drawW) / 2,
        y: (pageH - drawH) / 2,
        width: drawW,
        height: drawH,
      });
    }
  }

  const outBytes = await doc.save({ useObjectStreams: true });
  const config = `${sourceFormat}_to_pdf_${opts.pageSize}${files.length > 1 ? `_${files.length}_pages` : ''}`;
  return {
    name: buildOutputFileName(files[0].name, config, 'pdf'),
    blob: new Blob([new Uint8Array(outBytes)], { type: 'application/pdf' }),
  };
}
