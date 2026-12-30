export const EQ_FREQUENCIES = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const;

export const EQ_PRESETS: Record<string, number[]> = {
  Flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  'Bass Boost': [7, 6, 4.5, 2, 0, 0, 0, 0, 0, 0],
  'Treble Boost': [0, 0, 0, 0, 0, 1, 2.5, 4.5, 6, 7],
  Vocal: [-2, -1, 0, 2, 4, 4.5, 3, 1.5, 0, -1],
  Podcast: [-6, -3, 0, 2.5, 3.5, 3, 2, 2.5, 1, -1],
  Rock: [5, 4, 2, 0, -1.5, -1, 1.5, 3.5, 4.5, 4],
  Pop: [-1, 1.5, 3.5, 4, 2, 0, -1, 1, 2.5, 3],
};

function getAudioContext(): AudioContext {
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  return new Ctx();
}

export async function decodeAudioFile(file: Blob): Promise<AudioBuffer> {
  const ctx = getAudioContext();
  try {
    const arrayBuffer = await file.arrayBuffer();
    return await ctx.decodeAudioData(arrayBuffer);
  } finally {
    await ctx.close().catch(() => {});
  }
}

export function encodeWav(buffer: AudioBuffer): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // bits per sample
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch++) {
    channels.push(buffer.getChannelData(ch));
  }

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, channels[ch][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

export function extractPeaks(buffer: AudioBuffer, bars = 96): number[] {
  const ch0 = buffer.getChannelData(0);
  const step = Math.max(1, Math.floor(ch0.length / bars));
  const peaks: number[] = [];
  let maxPeak = 0.001;

  for (let i = 0; i < bars; i++) {
    const start = i * step;
    const end = Math.min(ch0.length, start + step);
    let max = 0;
    for (let j = start; j < end; j++) {
      const abs = Math.abs(ch0[j]);
      if (abs > max) max = abs;
    }
    peaks.push(max);
    if (max > maxPeak) maxPeak = max;
  }

  return peaks.map((p) => Math.max(0.05, p / maxPeak));
}

function createBuffer(numChannels: number, length: number, sampleRate: number): AudioBuffer {
  const safeLen = Math.max(1, length);
  return new AudioBuffer({ numberOfChannels: numChannels, length: safeLen, sampleRate });
}

export function trimAudioBuffer(
  buffer: AudioBuffer,
  startSec: number,
  endSec: number,
  fadeInSec = 0,
  fadeOutSec = 0
): AudioBuffer {
  const sr = buffer.sampleRate;
  const start = Math.max(0, Math.min(buffer.length - 1, Math.floor(startSec * sr)));
  const end = Math.max(start + 1, Math.min(buffer.length, Math.floor(endSec * sr)));
  const length = end - start;
  const out = createBuffer(buffer.numberOfChannels, length, sr);

  const fadeInSamples = Math.min(length, Math.floor(fadeInSec * sr));
  const fadeOutSamples = Math.min(length, Math.floor(fadeOutSec * sr));

  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const src = buffer.getChannelData(ch);
    const dst = out.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      let s = src[start + i];
      if (fadeInSamples > 0 && i < fadeInSamples) {
        s *= i / fadeInSamples;
      }
      if (fadeOutSamples > 0 && i >= length - fadeOutSamples) {
        s *= (length - 1 - i) / fadeOutSamples;
      }
      dst[i] = s;
    }
  }
  return out;
}

export function adjustVolumeBuffer(buffer: AudioBuffer, gain: number, normalize = false): AudioBuffer {
  const out = createBuffer(buffer.numberOfChannels, buffer.length, buffer.sampleRate);
  let effectiveGain = gain;

  if (normalize) {
    let peak = 0;
    for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
      const data = buffer.getChannelData(ch);
      for (let i = 0; i < data.length; i++) {
        const abs = Math.abs(data[i]);
        if (abs > peak) peak = abs;
      }
    }
    if (peak > 0.0001) {
      effectiveGain = 0.98 / peak;
    }
  }

  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const src = buffer.getChannelData(ch);
    const dst = out.getChannelData(ch);
    for (let i = 0; i < src.length; i++) {
      dst[i] = Math.max(-1, Math.min(1, src[i] * effectiveGain));
    }
  }
  return out;
}

export function reverseAudioBuffer(buffer: AudioBuffer): AudioBuffer {
  const out = createBuffer(buffer.numberOfChannels, buffer.length, buffer.sampleRate);
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const src = buffer.getChannelData(ch);
    const dst = out.getChannelData(ch);
    for (let i = 0, j = src.length - 1; i < src.length; i++, j--) {
      dst[i] = src[j];
    }
  }
  return out;
}

export async function changeSpeedBuffer(buffer: AudioBuffer, rate: number): Promise<AudioBuffer> {
  const clamped = Math.max(0.25, Math.min(3.0, rate));
  const outLen = Math.max(1, Math.ceil(buffer.length / clamped));
  const offline = new OfflineAudioContext(buffer.numberOfChannels, outLen, buffer.sampleRate);
  const src = offline.createBufferSource();
  src.buffer = buffer;
  src.playbackRate.value = clamped;
  src.connect(offline.destination);
  src.start(0);
  return await offline.startRendering();
}

export async function changePitchBuffer(buffer: AudioBuffer, semitones: number): Promise<AudioBuffer> {
  const ratio = Math.pow(2, semitones / 12);
  // Resample by pitch ratio for crisp artifact-free shift offline
  const outLen = Math.max(1, Math.ceil(buffer.length / ratio));
  const offline = new OfflineAudioContext(buffer.numberOfChannels, outLen, buffer.sampleRate);
  const src = offline.createBufferSource();
  src.buffer = buffer;
  src.playbackRate.value = ratio;
  src.connect(offline.destination);
  src.start(0);
  return await offline.startRendering();
}

export async function applyEqBuffer(buffer: AudioBuffer, gains: number[]): Promise<AudioBuffer> {
  const offline = new OfflineAudioContext(buffer.numberOfChannels, buffer.length, buffer.sampleRate);
  const src = offline.createBufferSource();
  src.buffer = buffer;

  let node: AudioNode = src;
  EQ_FREQUENCIES.forEach((freq, idx) => {
    const filter = offline.createBiquadFilter();
    filter.type = idx === 0 ? 'lowshelf' : idx === EQ_FREQUENCIES.length - 1 ? 'highshelf' : 'peaking';
    filter.frequency.value = freq;
    filter.Q.value = idx === 0 || idx === EQ_FREQUENCIES.length - 1 ? 0.7 : 1.4;
    filter.gain.value = gains[idx] ?? 0;
    node.connect(filter);
    node = filter;
  });

  node.connect(offline.destination);
  src.start(0);
  return await offline.startRendering();
}

export function trimSilenceBuffer(buffer: AudioBuffer, threshold = 0.015): AudioBuffer {
  const sr = buffer.sampleRate;
  const numChannels = buffer.numberOfChannels;
  const length = buffer.length;
  const channels: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch++) {
    channels.push(buffer.getChannelData(ch));
  }

  const isSilent = (idx: number) => {
    for (let ch = 0; ch < numChannels; ch++) {
      if (Math.abs(channels[ch][idx]) >= threshold) return false;
    }
    return true;
  };

  let start = 0;
  let end = length - 1;

  while (start < end && isSilent(start)) start++;
  while (end > start && isSilent(end)) end--;

  // Keep a tiny 80ms breathing margin
  const pad = Math.floor(sr * 0.08);
  start = Math.max(0, start - pad);
  end = Math.min(length - 1, end + pad);

  if (end <= start + Math.floor(sr * 0.05)) return buffer;
  return trimAudioBuffer(buffer, start / sr, (end + 1) / sr);
}

async function resampleAudioBuffer(buffer: AudioBuffer, targetRate: number): Promise<AudioBuffer> {
  if (buffer.sampleRate === targetRate) return buffer;
  const outLen = Math.max(1, Math.round(buffer.length * (targetRate / buffer.sampleRate)));
  const offline = new OfflineAudioContext(buffer.numberOfChannels, outLen, targetRate);
  const src = offline.createBufferSource();
  src.buffer = buffer;
  src.connect(offline.destination);
  src.start(0);
  return await offline.startRendering();
}

export interface JoinTrackInput {
  buffer: AudioBuffer;
  startSec: number;
  endSec: number;
}

export async function joinAudioBuffers(
  tracks: JoinTrackInput[],
  crossfadeSec = 0
): Promise<AudioBuffer> {
  if (tracks.length === 0) throw new Error('Add at least one audio track.');
  const targetRate = tracks[0].buffer.sampleRate;
  const numChannels = Math.max(...tracks.map((t) => t.buffer.numberOfChannels));
  const trimmedRaw = tracks.map((t) => trimAudioBuffer(t.buffer, t.startSec, t.endSec));
  const trimmed = await Promise.all(trimmedRaw.map((buf) => resampleAudioBuffer(buf, targetRate)));
  const fadeSamples = Math.max(0, Math.floor(crossfadeSec * targetRate));

  let totalLength = 0;
  trimmed.forEach((buf, idx) => {
    totalLength += buf.length;
    if (idx > 0 && fadeSamples > 0) {
      totalLength -= Math.min(fadeSamples, buf.length, trimmed[idx - 1].length);
    }
  });

  const out = createBuffer(numChannels, Math.max(1, totalLength), targetRate);
  let writeCursor = 0;

  trimmed.forEach((buf, idx) => {
    const overlap =
      idx > 0 && fadeSamples > 0 ? Math.min(fadeSamples, buf.length, trimmed[idx - 1].length) : 0;
    const startWrite = Math.max(0, writeCursor - overlap);

    for (let ch = 0; ch < numChannels; ch++) {
      const src = buf.getChannelData(Math.min(ch, buf.numberOfChannels - 1));
      const dst = out.getChannelData(ch);

      for (let i = 0; i < buf.length; i++) {
        const dstIdx = startWrite + i;
        if (dstIdx >= dst.length) break;
        if (overlap > 0 && i < overlap) {
          const t = i / overlap;
          const fadeOut = Math.cos(t * Math.PI * 0.5);
          const fadeIn = Math.sin(t * Math.PI * 0.5);
          dst[dstIdx] = dst[dstIdx] * fadeOut + src[i] * fadeIn;
        } else {
          dst[dstIdx] = src[i];
        }
      }
    }

    writeCursor = startWrite + buf.length;
  });

  return out;
}
