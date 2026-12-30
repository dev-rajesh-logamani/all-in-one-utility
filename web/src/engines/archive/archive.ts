import { gunzipSync, gzipSync, unzipSync, zipSync } from 'fflate';

export interface ArchiveEntry {
  path: string;
  size: number;
  data: Uint8Array;
}

export type ArchiveFormat = 'zip' | 'tar' | 'tar.gz';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function writeAscii(buf: Uint8Array, offset: number, str: string, length: number): void {
  const bytes = encoder.encode(str);
  buf.set(bytes.subarray(0, length), offset);
}

function writeOctal(buf: Uint8Array, offset: number, val: number, length: number): void {
  const str = val.toString(8).padStart(length - 1, '0') + '\0';
  writeAscii(buf, offset, str, length);
}

function splitTarPath(cleanPath: string): { name: string; prefix: string } {
  if (encoder.encode(cleanPath).length <= 100) {
    return { name: cleanPath, prefix: '' };
  }

  for (let i = cleanPath.length - 1; i >= 0; i--) {
    if (cleanPath[i] !== '/') continue;
    const prefix = cleanPath.slice(0, i);
    const name = cleanPath.slice(i + 1);
    const nameLen = encoder.encode(name).length;
    if (nameLen > 100) break;
    if (name.length > 0 && encoder.encode(prefix).length <= 155) {
      return { name, prefix };
    }
  }

  return { name: cleanPath, prefix: '' };
}

export function readTar(data: Uint8Array): ArchiveEntry[] {
  const entries: ArchiveEntry[] = [];
  let offset = 0;

  while (offset + 512 <= data.length) {
    const header = data.subarray(offset, offset + 512);
    // Empty block signals end of tar
    if (header.every((b) => b === 0)) break;

    const nameRaw = decoder.decode(header.subarray(0, 100)).replace(/\0.*$/, '');
    const prefixRaw = decoder.decode(header.subarray(345, 500)).replace(/\0.*$/, '');
    const sizeStr = decoder.decode(header.subarray(124, 136)).replace(/\0.*$/, '').trim();
    const typeFlag = header[156];
    const size = parseInt(sizeStr || '0', 8) || 0;

    offset += 512;
    const isDir = typeFlag === 53 || nameRaw.endsWith('/'); // '5' = directory
    const fullName = prefixRaw ? `${prefixRaw}/${nameRaw}` : nameRaw;

    if (!isDir && fullName) {
      const avail = Math.max(0, Math.min(size, data.length - offset));
      entries.push({
        path: fullName,
        size: avail,
        data: data.slice(offset, offset + avail),
      });
    }

    offset += Math.ceil(size / 512) * 512;
  }

  return entries;
}

export function createTar(entries: ArchiveEntry[]): Uint8Array {
  let totalSize = 1024; // 2 terminating empty blocks
  for (const e of entries) {
    totalSize += 512 + Math.ceil(e.data.length / 512) * 512;
  }

  const out = new Uint8Array(totalSize);
  let offset = 0;

  for (const entry of entries) {
    const cleanPath = entry.path.replace(/^\/+/, '');
    const { name, prefix } = splitTarPath(cleanPath);
    const header = new Uint8Array(512);

    writeAscii(header, 0, name, 100);
    if (prefix) {
      writeAscii(header, 345, prefix, 155);
    }
    writeOctal(header, 100, 0o644, 8);
    writeOctal(header, 108, 0, 8);
    writeOctal(header, 116, 0, 8);
    writeOctal(header, 124, entry.data.length, 12);
    writeOctal(header, 136, Math.floor(Date.now() / 1000), 12);
    // Checksum placeholder (8 spaces)
    header.fill(0x20, 148, 156);
    header[156] = 48; // '0' regular file
    writeAscii(header, 257, 'ustar\0', 6);
    writeAscii(header, 263, '00', 2);

    let sum = 0;
    for (let i = 0; i < 512; i++) sum += header[i];
    writeAscii(header, 148, sum.toString(8).padStart(6, '0') + '\0 ', 8);

    out.set(header, offset);
    offset += 512;
    out.set(entry.data, offset);
    offset += Math.ceil(entry.data.length / 512) * 512;
  }

  return out;
}

export async function extractArchiveFile(file: File): Promise<ArchiveEntry[]> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const lower = file.name.toLowerCase();

  if (lower.endsWith('.zip')) {
    const unpacked = unzipSync(bytes);
    return Object.entries(unpacked)
      .filter(([name]) => !name.endsWith('/'))
      .map(([path, data]) => ({ path, size: data.length, data }));
  }

  if (lower.endsWith('.tar.gz') || lower.endsWith('.tgz')) {
    const inflated = gunzipSync(bytes);
    return readTar(inflated);
  }

  if (lower.endsWith('.tar')) {
    return readTar(bytes);
  }

  if (lower.endsWith('.gz')) {
    const inflated = gunzipSync(bytes);
    const outName = file.name.replace(/\.gz$/i, '') || 'extracted.bin';
    return [{ path: outName, size: inflated.length, data: inflated }];
  }

  // Fallback magic-byte check for ZIP (PK\x03\x04) and GZIP (\x1f\x8b)
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const unpacked = unzipSync(bytes);
    return Object.entries(unpacked)
      .filter(([name]) => !name.endsWith('/'))
      .map(([path, data]) => ({ path, size: data.length, data }));
  }

  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    const inflated = gunzipSync(bytes);
    if (inflated.length >= 512 && decoder.decode(inflated.subarray(257, 262)) === 'ustar') {
      return readTar(inflated);
    }
    return [{ path: `${file.name}.extracted`, size: inflated.length, data: inflated }];
  }

  throw new Error(
    'Unsupported archive format in offline lite mode. Supported: .zip, .tar, .tar.gz, .tgz, .gz (7z/RAR/BZ2 pack coming in a later update).'
  );
}

export function packEntries(entries: ArchiveEntry[], format: ArchiveFormat): Blob {
  if (format === 'zip') {
    const record: Record<string, Uint8Array> = {};
    for (const e of entries) record[e.path] = e.data;
    const zipped = zipSync(record, { level: 6 });
    return new Blob([new Uint8Array(zipped)], { type: 'application/zip' });
  }

  const tarBytes = createTar(entries);
  if (format === 'tar') {
    return new Blob([new Uint8Array(tarBytes)], { type: 'application/x-tar' });
  }

  const gz = gzipSync(tarBytes, { level: 6 });
  return new Blob([new Uint8Array(gz)], { type: 'application/gzip' });
}

export async function filesToEntries(files: File[]): Promise<ArchiveEntry[]> {
  const entries: ArchiveEntry[] = [];
  for (const f of files) {
    const data = new Uint8Array(await f.arrayBuffer());
    entries.push({ path: f.name, size: data.length, data });
  }
  return entries;
}
