import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { unzipSync, zipSync } from 'fflate';
import { buildOutputFileName } from '../utils';

// Configure PDF.js worker strictly from local bundled asset (100% offline)
pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

const textEnc = new TextEncoder();
const textDec = new TextDecoder();

function isZipBytes(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;
}

function isLegacyOleBytes(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0
  );
}

function assertZipOoxml(bytes: Uint8Array, fileName: string, expectedExt: string, legacyExt: string): void {
  if (bytes.length === 0) {
    throw new Error(`"${fileName}" is empty.`);
  }
  if (!isZipBytes(bytes)) {
    const lower = fileName.toLowerCase();
    if (isLegacyOleBytes(bytes) || lower.endsWith(legacyExt)) {
      throw new Error(
        `Legacy binary ${legacyExt.toUpperCase()} files are not supported offline. Please re-save as modern ${expectedExt.toUpperCase()} and try again.`
      );
    }
    throw new Error(`"${fileName}" is not a valid ${expectedExt.toUpperCase()} archive.`);
  }
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeHtml(s: string): string {
  return escapeXml(s);
}

/**
 * Strip characters outside WinAnsi / printable Latin-1 so pdf-lib's StandardFonts
 * never throw on emoji or obscure Unicode symbols.
 */
export function sanitizeForStandardFont(text: string): string {
  return text
    .replace(/\r/g, '')
    .replace(/\t/g, '  ')
    .replace(/[^\x0A\x20-\x7E\xA0-\xFF]/g, '?');
}

export interface PdfTextPage {
  pageNumber: number;
  lines: string[];
  rows: string[][];
}

export async function extractPdfTextPages(file: File): Promise<PdfTextPage[]> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length === 0) throw new Error('The selected PDF file is empty.');
  const loadingTask = pdfjsLib.getDocument({ data: bytes });
  try {
    const pdf = await loadingTask.promise;
    const pages: PdfTextPage[] = [];

    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const content = await page.getTextContent();
      // Group text items by approximate Y coordinate (rounded to 4pt buckets)
      const buckets = new Map<number, { x: number; text: string }[]>();
      for (const item of content.items) {
        if (!('str' in item) || !item.str.trim()) continue;
        const x = item.transform[4] ?? 0;
        const y = Math.round((item.transform[5] ?? 0) / 4) * 4;
        const arr = buckets.get(y) ?? [];
        arr.push({ x, text: item.str.trim() });
        buckets.set(y, arr);
      }

      const sortedYs = Array.from(buckets.keys()).sort((a, b) => b - a);
      const lines: string[] = [];
      const rows: string[][] = [];
      for (const y of sortedYs) {
        const items = (buckets.get(y) ?? []).sort((a, b) => a.x - b.x);
        rows.push(items.map((i) => i.text));
        lines.push(items.map((i) => i.text).join(' '));
      }
      pages.push({ pageNumber: p, lines, rows });
    }

    return pages;
  } finally {
    await loadingTask.destroy();
  }
}

export function buildDocxFromLines(title: string, paragraphs: string[]): Blob {
  const bodyParas = paragraphs
    .map(
      (p) =>
        `<w:p><w:r><w:t xml:space="preserve">${escapeXml(p)}</w:t></w:r></w:p>`
    )
    .join('');

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:r><w:rPr><w:b/><w:sz w:val="32"/></w:rPr><w:t>${escapeXml(title)}</w:t></w:r></w:p>
    ${bodyParas}
    <w:sectPr><w:pgSz w:w="12240" w:h="15840"/></w:sectPr>
  </w:body>
</w:document>`;

  const zipped = zipSync({
    '[Content_Types].xml': textEnc.encode(contentTypes),
    '_rels/.rels': textEnc.encode(rels),
    'word/document.xml': textEnc.encode(documentXml),
  });
  return new Blob([new Uint8Array(zipped)], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}

function colIndexToLetter(col: number): string {
  let n = col + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

export function buildXlsxFromRows(rows: string[][]): Blob {
  const sheetRows = rows
    .map((cells, rIdx) => {
      const cellXml = cells
        .map(
          (val, cIdx) =>
            `<c r="${colIndexToLetter(cIdx)}${rIdx + 1}" t="inlineStr"><is><t>${escapeXml(val)}</t></is></c>`
        )
        .join('');
      return `<row r="${rIdx + 1}">${cellXml}</row>`;
    })
    .join('');

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`;

  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const wbRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`;

  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets>
</workbook>`;

  const sheet1 = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>${sheetRows}</sheetData>
</worksheet>`;

  const zipped = zipSync({
    '[Content_Types].xml': textEnc.encode(contentTypes),
    '_rels/.rels': textEnc.encode(rels),
    'xl/workbook.xml': textEnc.encode(workbook),
    'xl/_rels/workbook.xml.rels': textEnc.encode(wbRels),
    'xl/worksheets/sheet1.xml': textEnc.encode(sheet1),
  });

  return new Blob([new Uint8Array(zipped)], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

export async function renderLinesToPdf(
  lines: string[],
  opts: { landscape?: boolean; fontSize?: number; title?: string } = {}
): Promise<Blob> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontSize = opts.fontSize ?? 11;
  const lineHeight = fontSize * 1.4;
  const pageW = opts.landscape ? 841.89 : 595.28;
  const pageH = opts.landscape ? 595.28 : 841.89;
  const margin = 48;
  const maxWidth = pageW - margin * 2;

  let page = doc.addPage([pageW, pageH]);
  let y = pageH - margin;

  if (opts.title) {
    page.drawText(sanitizeForStandardFont(opts.title), {
      x: margin,
      y,
      size: fontSize + 5,
      font: bold,
      color: rgb(0.05, 0.35, 0.27),
    });
    y -= (fontSize + 5) * 1.8;
  }

  for (const rawLine of lines) {
    const clean = sanitizeForStandardFont(rawLine);
    const words = clean.split(' ');
    let current = '';

    const flush = (txt: string) => {
      if (y < margin + lineHeight) {
        page = doc.addPage([pageW, pageH]);
        y = pageH - margin;
      }
      if (txt) {
        page.drawText(txt, { x: margin, y, size: fontSize, font, color: rgb(0.1, 0.14, 0.12) });
      }
      y -= lineHeight;
    };

    if (!clean.trim()) {
      flush('');
      continue;
    }

    for (const w of words) {
      const candidate = current ? `${current} ${w}` : w;
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
        current = candidate;
      } else {
        if (current) flush(current);
        if (font.widthOfTextAtSize(w, fontSize) <= maxWidth) {
          current = w;
        } else {
          // Character-level wrap for tokens wider than the page margin
          let chunk = '';
          for (const ch of w) {
            const nextChunk = chunk + ch;
            if (chunk && font.widthOfTextAtSize(nextChunk, fontSize) > maxWidth) {
              flush(chunk);
              chunk = ch;
            } else {
              chunk = nextChunk;
            }
          }
          current = chunk;
        }
      }
    }
    if (current) flush(current);
  }

  const outBytes = await doc.save({ useObjectStreams: true });
  return new Blob([new Uint8Array(outBytes)], { type: 'application/pdf' });
}

export async function pdfToWord(file: File): Promise<{ name: string; blob: Blob }> {
  const pages = await extractPdfTextPages(file);
  const paragraphs = pages.flatMap((p) => [`--- Page ${p.pageNumber} ---`, ...p.lines, '']);
  const blob = buildDocxFromLines(file.name.replace(/\.pdf$/i, ''), paragraphs);
  return { name: buildOutputFileName(file.name, 'pdf_to_docx', 'docx'), blob };
}

export async function pdfToExcel(file: File): Promise<{ name: string; blob: Blob }> {
  const pages = await extractPdfTextPages(file);
  const rows: string[][] = [];
  for (const p of pages) {
    rows.push([`Page ${p.pageNumber}`]);
    for (const row of p.rows) rows.push(row);
    rows.push([]);
  }
  const blob = buildXlsxFromRows(rows);
  return { name: buildOutputFileName(file.name, 'pdf_to_xlsx', 'xlsx'), blob };
}

export async function pdfToHtml(file: File): Promise<{ name: string; blob: Blob }> {
  const pages = await extractPdfTextPages(file);
  const sections = pages
    .map(
      (p) =>
        `<section class="page"><h2>Page ${p.pageNumber}</h2>${p.lines
          .map((l) => `<p>${escapeHtml(l)}</p>`)
          .join('\n')}</section>`
    )
    .join('\n');

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"/><title>${escapeHtml(file.name)}</title>
<style>body{font-family:system-ui,sans-serif;max-width:820px;margin:2rem auto;padding:0 1rem;background:#f4f5f1;color:#13201b;line-height:1.55}
.page{background:#fdfefb;border:1px solid #d8dfd4;border-radius:12px;padding:1.5rem;margin-bottom:1.5rem}
h2{margin:0 0 1rem;font-size:.85rem;color:#0e694f;text-transform:uppercase;letter-spacing:.06em}</style>
</head><body><h1>${escapeHtml(file.name)}</h1>${sections}</body></html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  return { name: buildOutputFileName(file.name, 'pdf_to_html', 'html'), blob };
}

export async function extractDocxParagraphs(file: File): Promise<string[]> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  assertZipOoxml(bytes, file.name, '.docx', '.doc');
  const unzipped = unzipSync(bytes);
  const xmlBytes = unzipped['word/document.xml'];
  if (!xmlBytes) throw new Error('Invalid DOCX file (missing word/document.xml).');
  const doc = new DOMParser().parseFromString(textDec.decode(xmlBytes), 'application/xml');
  const pNodes = Array.from(doc.getElementsByTagName('w:p'));
  return pNodes.map((p) => {
    const tNodes = Array.from(p.getElementsByTagName('w:t'));
    return tNodes.map((t) => t.textContent ?? '').join('');
  });
}

export async function wordToPdf(file: File): Promise<{ name: string; blob: Blob }> {
  const lines = await extractDocxParagraphs(file);
  const blob = await renderLinesToPdf(lines, { title: file.name.replace(/\.docx?$/i, '') });
  return { name: buildOutputFileName(file.name, 'docx_to_pdf', 'pdf'), blob };
}

export async function excelToPdf(file: File): Promise<{ name: string; blob: Blob }> {
  const lower = file.name.toLowerCase();
  const rows: string[][] = [];

  if (lower.endsWith('.csv')) {
    const text = await file.text();
    for (const line of text.split(/\r?\n/)) {
      if (line.trim()) rows.push(line.split(',').map((c) => c.trim()));
    }
  } else {
    const bytes = new Uint8Array(await file.arrayBuffer());
    assertZipOoxml(bytes, file.name, '.xlsx', '.xls');
    const unzipped = unzipSync(bytes);
    const sharedStrings: string[] = [];
    if (unzipped['xl/sharedStrings.xml']) {
      const sDoc = new DOMParser().parseFromString(
        textDec.decode(unzipped['xl/sharedStrings.xml']),
        'application/xml'
      );
      for (const si of Array.from(sDoc.getElementsByTagName('si'))) {
        sharedStrings.push(
          Array.from(si.getElementsByTagName('t'))
            .map((t) => t.textContent ?? '')
            .join('')
        );
      }
    }

    const sheetKey = Object.keys(unzipped).find((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k));
    if (!sheetKey) throw new Error('Invalid XLSX file (no worksheet found).');
    const doc = new DOMParser().parseFromString(textDec.decode(unzipped[sheetKey]), 'application/xml');
    for (const r of Array.from(doc.getElementsByTagName('row'))) {
      const cells: string[] = [];
      for (const c of Array.from(r.getElementsByTagName('c'))) {
        const type = c.getAttribute('t');
        if (type === 's') {
          const idx = parseInt(c.getElementsByTagName('v')[0]?.textContent ?? '-1', 10);
          cells.push(sharedStrings[idx] ?? '');
        } else if (type === 'inlineStr') {
          cells.push(c.getElementsByTagName('t')[0]?.textContent ?? '');
        } else {
          cells.push(c.getElementsByTagName('v')[0]?.textContent ?? '');
        }
      }
      rows.push(cells);
    }
  }

  const lines = rows.map((r) => r.join('   |   '));
  const blob = await renderLinesToPdf(lines, {
    landscape: true,
    fontSize: 9.5,
    title: file.name,
  });
  return { name: buildOutputFileName(file.name, 'sheet_to_pdf', 'pdf'), blob };
}

export async function pptToPdf(file: File): Promise<{ name: string; blob: Blob }> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  assertZipOoxml(bytes, file.name, '.pptx', '.ppt');
  const unzipped = unzipSync(bytes);
  const slideKeys = Object.keys(unzipped)
    .filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k))
    .sort((a, b) => {
      const na = parseInt(a.match(/slide(\d+)/i)?.[1] ?? '0', 10);
      const nb = parseInt(b.match(/slide(\d+)/i)?.[1] ?? '0', 10);
      return na - nb;
    });

  if (slideKeys.length === 0) throw new Error('Invalid PPTX file (no slides found).');

  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const pageW = 960;
  const pageH = 540;

  slideKeys.forEach((key, idx) => {
    const sDoc = new DOMParser().parseFromString(textDec.decode(unzipped[key]), 'application/xml');
    const texts = Array.from(sDoc.getElementsByTagName('a:t'))
      .map((t) => sanitizeForStandardFont(t.textContent?.trim() ?? ''))
      .filter(Boolean);

    const page = doc.addPage([pageW, pageH]);
    page.drawRectangle({ x: 0, y: 0, width: pageW, height: pageH, color: rgb(0.96, 0.96, 0.95) });
    page.drawText(`Slide ${idx + 1}`, {
      x: 48,
      y: pageH - 42,
      size: 11,
      font: bold,
      color: rgb(0.05, 0.41, 0.31),
    });

    let y = pageH - 96;
    texts.forEach((t, tIdx) => {
      if (y < 40) return;
      const sz = tIdx === 0 ? 22 : 14;
      page.drawText(t.slice(0, 90), {
        x: 48,
        y,
        size: sz,
        font: tIdx === 0 ? bold : font,
        color: rgb(0.08, 0.13, 0.11),
      });
      y -= sz * 1.65;
    });
  });

  const outBytes = await doc.save({ useObjectStreams: true });
  return {
    name: buildOutputFileName(file.name, 'slides_to_pdf', 'pdf'),
    blob: new Blob([new Uint8Array(outBytes)], { type: 'application/pdf' }),
  };
}

export type DocTargetFormat = 'txt' | 'html' | 'md' | 'docx' | 'pdf';

export async function convertDocumentGeneric(
  file: File,
  target: DocTargetFormat
): Promise<{ name: string; blob: Blob }> {
  const lower = file.name.toLowerCase();
  let lines: string[] = [];

  if (lower.endsWith('.pdf')) {
    const pages = await extractPdfTextPages(file);
    lines = pages.flatMap((p) => p.lines);
  } else if (lower.endsWith('.docx')) {
    lines = await extractDocxParagraphs(file);
  } else if (lower.endsWith('.doc') || lower.endsWith('.xls') || lower.endsWith('.ppt')) {
    throw new Error(
      'Legacy binary Office files (.doc/.xls/.ppt) are not supported offline. Please re-save as modern .docx/.xlsx/.pptx and try again.'
    );
  } else if (lower.endsWith('.html') || lower.endsWith('.htm')) {
    const doc = new DOMParser().parseFromString(await file.text(), 'text/html');
    lines = (doc.body.textContent ?? '').split(/\r?\n/).map((l) => l.trim());
  } else {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.length === 0) throw new Error(`"${file.name}" is empty.`);
    if (isLegacyOleBytes(bytes)) {
      throw new Error(
        'Legacy binary Office files are not supported offline. Please re-save as modern .docx/.xlsx/.pptx and try again.'
      );
    }
    lines = textDec.decode(bytes).split(/\r?\n/);
  }

  if (target === 'txt') {
    return {
      name: buildOutputFileName(file.name, 'converted_txt', 'txt'),
      blob: new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' }),
    };
  }
  if (target === 'md') {
    return {
      name: buildOutputFileName(file.name, 'converted_md', 'md'),
      blob: new Blob([lines.join('\n\n')], { type: 'text/markdown;charset=utf-8' }),
    };
  }
  if (target === 'html') {
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"/><title>${escapeHtml(file.name)}</title></head><body style="font-family:system-ui,sans-serif;max-width:800px;margin:2rem auto;line-height:1.6">${lines
      .map((l) => `<p>${escapeHtml(l)}</p>`)
      .join('\n')}</body></html>`;
    return {
      name: buildOutputFileName(file.name, 'converted_html', 'html'),
      blob: new Blob([html], { type: 'text/html;charset=utf-8' }),
    };
  }
  if (target === 'docx') {
    return {
      name: buildOutputFileName(file.name, 'converted_docx', 'docx'),
      blob: buildDocxFromLines(file.name, lines),
    };
  }
  return {
    name: buildOutputFileName(file.name, 'converted_pdf', 'pdf'),
    blob: await renderLinesToPdf(lines, { title: file.name }),
  };
}
