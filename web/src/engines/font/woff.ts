import { unzlibSync, zlibSync } from 'fflate';
import { buildOutputFileName } from '../utils';

export interface FontInfo {
  format: 'TTF' | 'OTF' | 'WOFF' | 'WOFF2' | 'UNKNOWN';
  numTables: number;
  size: number;
}

export function inspectFontBytes(bytes: Uint8Array): FontInfo {
  if (bytes.length < 12) return { format: 'UNKNOWN', numTables: 0, size: bytes.length };
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const sig = view.getUint32(0, false);

  if (sig === 0x774f4646) {
    if (bytes.length < 14) return { format: 'UNKNOWN', numTables: 0, size: bytes.length };
    return { format: 'WOFF', numTables: view.getUint16(12, false), size: bytes.length };
  }
  if (sig === 0x774f4632) {
    if (bytes.length < 14) return { format: 'UNKNOWN', numTables: 0, size: bytes.length };
    return { format: 'WOFF2', numTables: view.getUint16(12, false), size: bytes.length };
  }
  if (sig === 0x4f54544f) {
    return { format: 'OTF', numTables: view.getUint16(4, false), size: bytes.length };
  }
  if (sig === 0x00010000 || sig === 0x74727565) {
    return { format: 'TTF', numTables: view.getUint16(4, false), size: bytes.length };
  }
  return { format: 'UNKNOWN', numTables: 0, size: bytes.length };
}

function pad4(n: number): number {
  return (4 - (n % 4)) % 4;
}

/**
 * Pure-TS SFNT (TTF / OTF) -> WOFF v1 encoder per W3C WOFF 1.0 specification.
 */
export function sfntToWoff(sfntBytes: Uint8Array): Uint8Array {
  const view = new DataView(sfntBytes.buffer, sfntBytes.byteOffset, sfntBytes.byteLength);
  const flavor = view.getUint32(0, false);
  const numTables = view.getUint16(4, false);

  interface TableRec {
    tag: number;
    checksum: number;
    origOffset: number;
    origLength: number;
    compBytes: Uint8Array;
    compLength: number;
  }

  const tables: TableRec[] = [];
  for (let i = 0; i < numTables; i++) {
    const off = 12 + i * 16;
    const tag = view.getUint32(off, false);
    const checksum = view.getUint32(off + 4, false);
    const origOffset = view.getUint32(off + 8, false);
    const origLength = view.getUint32(off + 12, false);
    const raw = sfntBytes.subarray(origOffset, origOffset + origLength);
    const compressed = zlibSync(raw, { level: 6 });
    const useComp = compressed.length < raw.length;
    const compBytes = useComp ? compressed : raw;
    tables.push({
      tag,
      checksum,
      origOffset,
      origLength,
      compBytes,
      compLength: compBytes.length,
    });
  }

  const headerSize = 44;
  const dirSize = numTables * 20;
  let dataOffset = headerSize + dirSize;
  const offsets: number[] = [];

  for (const t of tables) {
    offsets.push(dataOffset);
    dataOffset += t.compLength + pad4(t.compLength);
  }

  const out = new Uint8Array(dataOffset);
  const outView = new DataView(out.buffer);

  // WOFF1 header (44 bytes)
  outView.setUint32(0, 0x774f4646, false); // 'wOFF'
  outView.setUint32(4, flavor, false);
  outView.setUint32(8, dataOffset, false);
  outView.setUint16(12, numTables, false);
  outView.setUint16(14, 0, false); // reserved
  outView.setUint32(16, sfntBytes.length, false);
  outView.setUint16(20, 1, false); // majorVersion
  outView.setUint16(22, 0, false); // minorVersion
  // meta/priv offsets remain 0

  for (let i = 0; i < numTables; i++) {
    const t = tables[i];
    const dOff = headerSize + i * 20;
    outView.setUint32(dOff, t.tag, false);
    outView.setUint32(dOff + 4, offsets[i], false);
    outView.setUint32(dOff + 8, t.compLength, false);
    outView.setUint32(dOff + 12, t.origLength, false);
    outView.setUint32(dOff + 16, t.checksum, false);
    out.set(t.compBytes, offsets[i]);
  }

  return out;
}

/**
 * Pure-TS WOFF v1 -> SFNT (TTF / OTF) decoder per W3C WOFF 1.0 specification.
 */
export function woffToSfnt(woffBytes: Uint8Array): { bytes: Uint8Array; ext: 'ttf' | 'otf' } {
  if (woffBytes.length < 44) {
    throw new Error('File is too small to be a valid WOFF v1 font.');
  }
  const view = new DataView(woffBytes.buffer, woffBytes.byteOffset, woffBytes.byteLength);
  const sig = view.getUint32(0, false);
  if (sig !== 0x774f4646) {
    throw new Error('File is not a valid WOFF v1 font.');
  }
  const flavor = view.getUint32(4, false);
  const numTables = view.getUint16(12, false);
  if (44 + numTables * 20 > woffBytes.length) {
    throw new Error('Malformed WOFF table directory: exceeds file length.');
  }
  const ext: 'ttf' | 'otf' = flavor === 0x4f54544f ? 'otf' : 'ttf';

  interface WoffTable {
    tag: number;
    offset: number;
    compLength: number;
    origLength: number;
    checksum: number;
    raw: Uint8Array;
  }

  const tables: WoffTable[] = [];
  for (let i = 0; i < numTables; i++) {
    const dOff = 44 + i * 20;
    const tag = view.getUint32(dOff, false);
    const offset = view.getUint32(dOff + 4, false);
    const compLength = view.getUint32(dOff + 8, false);
    const origLength = view.getUint32(dOff + 12, false);
    const checksum = view.getUint32(dOff + 16, false);
    if (offset + compLength > woffBytes.length || compLength > origLength) {
      throw new Error('Malformed WOFF table entry: out-of-bounds slice.');
    }
    const slice = woffBytes.subarray(offset, offset + compLength);
    let raw: Uint8Array;
    if (compLength < origLength) {
      try {
        raw = unzlibSync(slice);
      } catch {
        throw new Error('Failed to decompress WOFF table data.');
      }
    } else {
      raw = slice;
    }
    tables.push({ tag, offset, compLength, origLength, checksum, raw });
  }

  const headerSize = 12 + numTables * 16;
  let total = headerSize;
  const outOffsets: number[] = [];
  for (const t of tables) {
    outOffsets.push(total);
    total += t.raw.length + pad4(t.raw.length);
  }

  const out = new Uint8Array(total);
  const outView = new DataView(out.buffer);
  const maxPow2 = Math.pow(2, Math.floor(Math.log2(Math.max(1, numTables))));
  const searchRange = maxPow2 * 16;
  const entrySelector = Math.floor(Math.log2(Math.max(1, numTables)));
  const rangeShift = numTables * 16 - searchRange;

  outView.setUint32(0, flavor, false);
  outView.setUint16(4, numTables, false);
  outView.setUint16(6, searchRange, false);
  outView.setUint16(8, entrySelector, false);
  outView.setUint16(10, rangeShift, false);

  for (let i = 0; i < numTables; i++) {
    const t = tables[i];
    const off = 12 + i * 16;
    outView.setUint32(off, t.tag, false);
    outView.setUint32(off + 4, t.checksum, false);
    outView.setUint32(off + 8, outOffsets[i], false);
    outView.setUint32(off + 12, t.raw.length, false);
    out.set(t.raw, outOffsets[i]);
  }

  return { bytes: out, ext };
}

export async function convertFontFile(
  file: File,
  target: 'woff' | 'ttf' | 'otf'
): Promise<{ name: string; blob: Blob }> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const info = inspectFontBytes(bytes);

  if (info.format === 'WOFF2') {
    throw new Error('WOFF2 uses Brotli compression which requires an optional Brotli WASM pack. Supported offline: TTF / OTF ↔ WOFF v1.');
  }

  if (target === 'woff') {
    if (info.format !== 'TTF' && info.format !== 'OTF') {
      throw new Error('Select a TTF or OTF font to convert to WOFF.');
    }
    const woff = sfntToWoff(bytes);
    return {
      name: buildOutputFileName(file.name, 'font_woff', 'woff'),
      blob: new Blob([new Uint8Array(woff)], { type: 'font/woff' }),
    };
  }

  if (info.format !== 'WOFF') {
    throw new Error(`Select a WOFF v1 font to convert to ${target.toUpperCase()}.`);
  }
  const { bytes: sfnt, ext } = woffToSfnt(bytes);
  return {
    name: buildOutputFileName(file.name, `font_${ext}`, ext),
    blob: new Blob([new Uint8Array(sfnt)], { type: ext === 'otf' ? 'font/otf' : 'font/ttf' }),
  };
}
