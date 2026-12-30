import { unzipSync, zipSync } from 'fflate';
import { renderLinesToPdf } from '../office/office';
import { buildOutputFileName } from '../utils';

const textEnc = new TextEncoder();
const textDec = new TextDecoder();

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function resolveEpubPath(baseDir: string, href: string): string {
  const cleanHref = href.split('#')[0].trim();
  let decoded = cleanHref;
  try {
    decoded = decodeURIComponent(cleanHref);
  } catch {
    // keep raw href if percent-encoding is malformed
  }
  const parts = `${baseDir ? `${baseDir}/` : ''}${decoded}`.split('/');
  const resolved: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') resolved.pop();
    else resolved.push(part);
  }
  return resolved.join('/');
}

function getSpineChapterKeys(unzipped: Record<string, Uint8Array>): string[] {
  const containerData = unzipped['META-INF/container.xml'];
  if (!containerData) return [];

  const containerXml = textDec.decode(containerData);
  const containerDoc = new DOMParser().parseFromString(containerXml, 'application/xml');
  const opfPath = containerDoc.getElementsByTagName('rootfile')[0]?.getAttribute('full-path')?.trim();
  if (!opfPath || !unzipped[opfPath]) return [];

  const opfDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/')) : '';
  const opfXml = textDec.decode(unzipped[opfPath]);
  const opfDoc = new DOMParser().parseFromString(opfXml, 'application/xml');

  const manifest = new Map<string, string>();
  const items = opfDoc.getElementsByTagName('item');
  for (let i = 0; i < items.length; i++) {
    const id = items[i].getAttribute('id');
    const href = items[i].getAttribute('href');
    if (id && href) {
      manifest.set(id, resolveEpubPath(opfDir, href));
    }
  }

  const ordered: string[] = [];
  const itemrefs = opfDoc.getElementsByTagName('itemref');
  for (let i = 0; i < itemrefs.length; i++) {
    const idref = itemrefs[i].getAttribute('idref');
    if (!idref) continue;
    const resolved = manifest.get(idref);
    if (resolved && unzipped[resolved] && /\.x?html?$/i.test(resolved)) {
      ordered.push(resolved);
    }
  }
  return ordered;
}

export async function extractEbookText(file: File): Promise<{ title: string; chapters: string[] }> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.mobi') || lower.endsWith('.azw3') || lower.endsWith('.pdf')) {
    const ext = lower.slice(lower.lastIndexOf('.'));
    throw new Error(
      `Unsupported binary ebook format (${ext}). Offline ebook conversion supports .epub and plain text files.`
    );
  }
  if (!lower.endsWith('.epub')) {
    const raw = await file.text();
    return {
      title: file.name.replace(/\.[^.]+$/, ''),
      chapters: [raw],
    };
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const unzipped = unzipSync(bytes);
  const spineKeys = getSpineChapterKeys(unzipped);
  const htmlKeys =
    spineKeys.length > 0
      ? spineKeys
      : Object.keys(unzipped)
          .filter((k) => !/^META-INF\//i.test(k) && /\.x?html?$/i.test(k))
          .sort();

  const chapters: string[] = [];
  for (const key of htmlKeys) {
    const html = textDec.decode(unzipped[key]);
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const txt = (doc.body?.textContent ?? '').trim();
    if (txt) chapters.push(txt);
  }

  if (chapters.length === 0) {
    throw new Error('Could not extract readable chapter text from this EPUB.');
  }
  return { title: file.name.replace(/\.epub$/i, ''), chapters };
}

export function buildEpubFromChapters(title: string, chapters: string[]): Blob {
  const containerXml = `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`;

  const manifestItems = chapters
    .map(
      (_, i) =>
        `<item id="chap${i + 1}" href="chap${i + 1}.xhtml" media-type="application/xhtml+xml"/>`
    )
    .join('\n');
  const spineItems = chapters.map((_, i) => `<itemref idref="chap${i + 1}"/>`).join('\n');

  const opf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="uid">urn:calmtools:${Date.now()}</dc:identifier>
    <dc:title>${escapeXml(title)}</dc:title>
    <dc:language>en</dc:language>
  </metadata>
  <manifest>${manifestItems}</manifest>
  <spine>${spineItems}</spine>
</package>`;

  const files: Record<string, Uint8Array | [Uint8Array, { level: 0 }]> = {
    mimetype: [textEnc.encode('application/epub+zip'), { level: 0 }],
    'META-INF/container.xml': textEnc.encode(containerXml),
    'OEBPS/content.opf': textEnc.encode(opf),
  };

  chapters.forEach((chap, i) => {
    const body = chap
      .split(/\r?\n+/)
      .map((p) => `<p>${escapeXml(p)}</p>`)
      .join('\n');
    const xhtml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml"><head><title>${escapeXml(title)}</title></head><body>${body}</body></html>`;
    files[`OEBPS/chap${i + 1}.xhtml`] = textEnc.encode(xhtml);
  });

  const zipped = zipSync(files, { level: 6 });
  return new Blob([new Uint8Array(zipped)], { type: 'application/epub+zip' });
}

export async function convertEbookFile(
  file: File,
  target: 'html' | 'txt' | 'pdf' | 'epub'
): Promise<{ name: string; blob: Blob }> {
  const { title, chapters } = await extractEbookText(file);
  const fullText = chapters.join('\n\n---\n\n');

  if (target === 'txt') {
    return {
      name: buildOutputFileName(file.name, 'ebook_txt', 'txt'),
      blob: new Blob([fullText], { type: 'text/plain;charset=utf-8' }),
    };
  }
  if (target === 'html') {
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"/><title>${escapeXml(title)}</title>
<style>body{font-family:Georgia,serif;max-width:720px;margin:2rem auto;padding:0 1.25rem;background:#f4f5f1;color:#13201b;line-height:1.7}h1{color:#0e694f}p{margin:0 0 1em}</style>
</head><body><h1>${escapeXml(title)}</h1>${chapters
      .map((c) => c.split(/\r?\n+/).map((p) => `<p>${escapeXml(p)}</p>`).join('\n'))
      .join('<hr/>')}</body></html>`;
    return {
      name: buildOutputFileName(file.name, 'ebook_html', 'html'),
      blob: new Blob([html], { type: 'text/html;charset=utf-8' }),
    };
  }
  if (target === 'epub') {
    return {
      name: buildOutputFileName(file.name, 'ebook_epub', 'epub'),
      blob: buildEpubFromChapters(title, chapters),
    };
  }

  const lines = fullText.split(/\r?\n/);
  const pdfBlob = await renderLinesToPdf(lines, { title, fontSize: 10.5 });
  return {
    name: buildOutputFileName(file.name, 'ebook_pdf', 'pdf'),
    blob: pdfBlob,
  };
}
