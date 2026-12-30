export function uid(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, exp);
  return `${val >= 100 || exp === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[exp]}`;
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00.0';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const tenths = Math.floor((seconds - Math.floor(seconds)) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function toSnakeCase(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/**
 * Formats output filenames as `<filename>_<target_config_in_snake_case>.<ext>`.
 * Example: buildOutputFileName("song.mp3", "trim 0s to 40s", "wav") -> "song_trim_0s_to_40s.wav"
 */
export function buildOutputFileName(fileName: string, targetConfig: string, newExt: string): string {
  const cleanExt = newExt.replace(/^\./, '').toLowerCase();
  const idx = fileName.lastIndexOf('.');
  const rawBase = idx > 0 ? fileName.slice(0, idx) : fileName;
  const base = rawBase.trim() || 'output';
  const configSlug = toSnakeCase(targetConfig);
  return configSlug ? `${base}_${configSlug}.${cleanExt}` : `${base}.${cleanExt}`;
}

export function replaceExtension(fileName: string, newExt: string, suffix = ''): string {
  return buildOutputFileName(fileName, suffix, newExt);
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
