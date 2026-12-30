package com.calmtools.app.engines

import android.content.Context
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaCodec
import android.net.Uri
import com.calmtools.app.core.OutputNaming
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

data class PcmData(
    val samples: ShortArray,
    val sampleRate: Int,
    val channels: Int
)

/**
 * Pure on-device audio DSP engine (decodes MP3/M4A/AAC/OGG/WAV via MediaCodec,
 * processes PCM samples natively, and writes 16-bit PCM WAV).
 */
object AudioEngine {
    fun decodeToPcm(context: Context, uri: Uri): PcmData {
        val extractor = MediaExtractor()
        extractor.setDataSource(context, uri, null)
        var trackIndex = -1
        var format: MediaFormat? = null
        for (i in 0 until extractor.trackCount) {
            val f = extractor.getTrackFormat(i)
            val mime = f.getString(MediaFormat.KEY_MIME).orEmpty()
            if (mime.startsWith("audio/")) {
                trackIndex = i
                format = f
                break
            }
        }
        require(trackIndex >= 0 && format != null) { "No audio track found in file." }
        extractor.selectTrack(trackIndex)

        val mime = format.getString(MediaFormat.KEY_MIME)!!
        val sampleRate = format.getInteger(MediaFormat.KEY_SAMPLE_RATE)
        val channels = format.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
        val codec = MediaCodec.createDecoderByType(mime)
        codec.configure(format, null, null, 0)
        codec.start()

        val pcmBytes = ByteArrayOutputStream()
        val info = MediaCodec.BufferInfo()
        var isEos = false

        try {
            while (!isEos) {
                val inIdx = codec.dequeueInputBuffer(10_000)
                if (inIdx >= 0) {
                    val inBuf = codec.getInputBuffer(inIdx)!!
                    val size = extractor.readSampleData(inBuf, 0)
                    if (size < 0) {
                        codec.queueInputBuffer(inIdx, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                    } else {
                        codec.queueInputBuffer(inIdx, 0, size, extractor.sampleTime, 0)
                        extractor.advance()
                    }
                }

                var outIdx = codec.dequeueOutputBuffer(info, 10_000)
                while (outIdx >= 0) {
                    val outBuf = codec.getOutputBuffer(outIdx)!!
                    val chunk = ByteArray(info.size)
                    outBuf.get(chunk)
                    outBuf.clear()
                    pcmBytes.write(chunk)
                    codec.releaseOutputBuffer(outIdx, false)
                    if ((info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) {
                        isEos = true
                    }
                    outIdx = codec.dequeueOutputBuffer(info, 0)
                }
            }
        } finally {
            codec.stop()
            codec.release()
            extractor.release()
        }

        val bytes = pcmBytes.toByteArray()
        val shorts = ShortArray(bytes.size / 2)
        ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer().get(shorts)
        return PcmData(shorts, sampleRate, channels)
    }

    fun writeWav(pcm: PcmData, outFile: File) {
        val dataSize = pcm.samples.size * 2
        val byteRate = pcm.sampleRate * pcm.channels * 2
        val header = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN)
        header.put("RIFF".toByteArray(Charsets.US_ASCII))
        header.putInt(36 + dataSize)
        header.put("WAVE".toByteArray(Charsets.US_ASCII))
        header.put("fmt ".toByteArray(Charsets.US_ASCII))
        header.putInt(16)
        header.putShort(1) // PCM
        header.putShort(pcm.channels.toShort())
        header.putInt(pcm.sampleRate)
        header.putInt(byteRate)
        header.putShort((pcm.channels * 2).toShort())
        header.putShort(16)
        header.put("data".toByteArray(Charsets.US_ASCII))
        header.putInt(dataSize)

        val body = ByteBuffer.allocate(dataSize).order(ByteOrder.LITTLE_ENDIAN)
        body.asShortBuffer().put(pcm.samples)
        FileOutputStream(outFile).use { out ->
            out.write(header.array())
            out.write(body.array())
        }
    }

    fun trim(context: Context, uri: Uri, startSec: Float, endSec: Float): EngineOutput {
        val name = MediaStoreHelper.getDisplayName(context, uri)
        val pcm = decodeToPcm(context, uri)
        val framesTotal = pcm.samples.size / pcm.channels
        val startF = (startSec * pcm.sampleRate).toInt().coerceIn(0, max(0, framesTotal - 1))
        val endF = (endSec * pcm.sampleRate).toInt().coerceIn(startF + 1, framesTotal)
        val slice = pcm.samples.copyOfRange(startF * pcm.channels, endF * pcm.channels)
        val outFile = File(context.cacheDir, "aud_trim_${System.currentTimeMillis()}.wav")
        writeWav(PcmData(slice, pcm.sampleRate, pcm.channels), outFile)
        val outName = OutputNaming.buildOutputFileName(name, "trim_${startSec.toInt()}s_to_${endSec.toInt()}s", "wav")
        return EngineOutput(outFile, outName, "audio/wav")
    }

    fun adjustVolume(context: Context, uri: Uri, gainPercent: Int, normalize: Boolean): EngineOutput {
        val name = MediaStoreHelper.getDisplayName(context, uri)
        val pcm = decodeToPcm(context, uri)
        val gain = if (normalize) {
            val peak = pcm.samples.maxOfOrNull { abs(it.toInt()) } ?: 1
            if (peak > 10) (32100f / peak.toFloat()) else 1f
        } else {
            gainPercent / 100f
        }
        val out = ShortArray(pcm.samples.size) { i ->
            (pcm.samples[i] * gain).toInt().coerceIn(-32768, 32767).toShort()
        }
        val outFile = File(context.cacheDir, "aud_vol_${System.currentTimeMillis()}.wav")
        writeWav(PcmData(out, pcm.sampleRate, pcm.channels), outFile)
        val cfg = if (normalize) "vol_normalized" else "vol_${gainPercent}pct"
        return EngineOutput(outFile, OutputNaming.buildOutputFileName(name, cfg, "wav"), "audio/wav")
    }

    fun reverse(context: Context, uri: Uri): EngineOutput {
        val name = MediaStoreHelper.getDisplayName(context, uri)
        val pcm = decodeToPcm(context, uri)
        val frames = pcm.samples.size / pcm.channels
        val out = ShortArray(pcm.samples.size)
        for (f in 0 until frames) {
            val srcF = frames - 1 - f
            for (c in 0 until pcm.channels) {
                out[f * pcm.channels + c] = pcm.samples[srcF * pcm.channels + c]
            }
        }
        val outFile = File(context.cacheDir, "aud_rev_${System.currentTimeMillis()}.wav")
        writeWav(PcmData(out, pcm.sampleRate, pcm.channels), outFile)
        return EngineOutput(outFile, OutputNaming.buildOutputFileName(name, "reversed", "wav"), "audio/wav")
    }

    fun join(context: Context, uris: List<Uri>, crossfadeSec: Float): EngineOutput {
        require(uris.isNotEmpty()) { "Add at least one audio file." }
        val firstName = MediaStoreHelper.getDisplayName(context, uris.first())
        val tracks = uris.map { decodeToPcm(context, it) }
        val sr = tracks.first().sampleRate
        val ch = tracks.first().channels
        val fadeFrames = max(0, (crossfadeSec * sr).toInt())

        var totalFrames = 0
        val framesList = tracks.map { it.samples.size / it.channels }
        framesList.forEachIndexed { idx, len ->
            totalFrames += len
            if (idx > 0 && fadeFrames > 0) {
                totalFrames -= minOf(fadeFrames, len, framesList[idx - 1])
            }
        }

        val out = ShortArray(max(1, totalFrames * ch))
        var cursor = 0
        tracks.forEachIndexed { idx, tr ->
            val len = framesList[idx]
            val overlap = if (idx > 0 && fadeFrames > 0) minOf(fadeFrames, len, framesList[idx - 1]) else 0
            val startWrite = max(0, cursor - overlap)
            for (f in 0 until len) {
                val dstF = startWrite + f
                if (dstF * ch + ch > out.size) break
                val isFade = overlap > 0 && f < overlap
                val t = if (isFade) f.toDouble() / overlap else 1.0
                val prevW = cos(t * PI * 0.5)
                val nextW = sin(t * PI * 0.5)
                for (c in 0 until ch) {
                    val srcC = min(c, tr.channels - 1)
                    val s = tr.samples[f * tr.channels + srcC].toDouble()
                    val v = if (isFade) out[dstF * ch + c] * prevW + s * nextW else s
                    out[dstF * ch + c] = v.toInt().coerceIn(-32768, 32767).toShort()
                }
            }
            cursor = startWrite + len
        }

        val outFile = File(context.cacheDir, "aud_join_${System.currentTimeMillis()}.wav")
        writeWav(PcmData(out, sr, ch), outFile)
        val cfg = if (crossfadeSec > 0f) "joined_${tracks.size}_tracks_xfade_${crossfadeSec}s" else "joined_${tracks.size}_tracks"
        return EngineOutput(outFile, OutputNaming.buildOutputFileName(firstName, cfg, "wav"), "audio/wav")
    }
}
