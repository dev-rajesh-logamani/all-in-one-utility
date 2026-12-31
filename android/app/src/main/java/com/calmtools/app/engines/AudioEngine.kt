package com.calmtools.app.engines

import android.content.Context
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMuxer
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
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt

data class PcmData(
    val samples: ShortArray,
    val sampleRate: Int,
    val channels: Int
)

/**
 * Pure on-device audio DSP engine (decodes MP3/M4A/AAC/OGG/WAV via MediaCodec,
 * processes PCM samples natively, and writes 16-bit PCM WAV or AAC M4A).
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
        header.putShort(1)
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

    private fun encodePcmToAacM4a(pcm: PcmData, outFile: File, bitrate: Int = 192_000) {
        val format = MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_AAC, pcm.sampleRate, pcm.channels).apply {
            setInteger(MediaFormat.KEY_AAC_PROFILE, MediaCodecInfo.CodecProfileLevel.AACObjectLC)
            setInteger(MediaFormat.KEY_BIT_RATE, bitrate)
            setInteger(MediaFormat.KEY_MAX_INPUT_SIZE, 16384)
        }
        val encoder = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_AUDIO_AAC)
        encoder.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
        encoder.start()
        val muxer = MediaMuxer(outFile.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
        val rawBytes = ByteArray(pcm.samples.size * 2)
        ByteBuffer.wrap(rawBytes).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer().put(pcm.samples)

        var trackIdx = -1
        var muxerStarted = false
        var offset = 0
        var eosSent = false
        var eosDone = false
        val info = MediaCodec.BufferInfo()
        val bytesPerFrame = pcm.channels * 2

        try {
            while (!eosDone) {
                if (!eosSent) {
                    val inIdx = encoder.dequeueInputBuffer(10_000)
                    if (inIdx >= 0) {
                        val buf = encoder.getInputBuffer(inIdx)!!
                        buf.clear()
                        val remaining = rawBytes.size - offset
                        if (remaining <= 0) {
                            encoder.queueInputBuffer(inIdx, 0, 0, 0L, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                            eosSent = true
                        } else {
                            val chunk = minOf(buf.capacity(), remaining)
                            buf.put(rawBytes, offset, chunk)
                            val ptsUs = (offset / bytesPerFrame) * 1_000_000L / pcm.sampleRate
                            encoder.queueInputBuffer(inIdx, 0, chunk, ptsUs, 0)
                            offset += chunk
                        }
                    }
                }
                var outIdx = encoder.dequeueOutputBuffer(info, 10_000)
                while (outIdx >= 0 || outIdx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                    if (outIdx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                        if (!muxerStarted) {
                            trackIdx = muxer.addTrack(encoder.outputFormat)
                            muxer.start()
                            muxerStarted = true
                        }
                    } else if (outIdx >= 0) {
                        val outBuf = encoder.getOutputBuffer(outIdx)!!
                        if ((info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG) != 0) info.size = 0
                        if (info.size > 0 && muxerStarted) {
                            outBuf.position(info.offset)
                            outBuf.limit(info.offset + info.size)
                            muxer.writeSampleData(trackIdx, outBuf, info)
                        }
                        encoder.releaseOutputBuffer(outIdx, false)
                        if ((info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) {
                            eosDone = true
                            break
                        }
                    }
                    outIdx = encoder.dequeueOutputBuffer(info, 0)
                }
            }
        } finally {
            encoder.stop()
            encoder.release()
            if (muxerStarted) muxer.stop()
            muxer.release()
        }
    }

    fun trim(context: Context, uri: Uri, startSec: Float, endSec: Float): EngineOutput {
        val name = MediaStoreHelper.getDisplayName(context, uri)
        val pcm = decodeToPcm(context, uri)
        val framesTotal = pcm.samples.size / pcm.channels
        require(framesTotal > 0) { "Audio file contains no playable samples." }
        val durationSec = framesTotal.toFloat() / pcm.sampleRate
        val clampedStart = startSec.coerceIn(0f, durationSec)
        val clampedEnd = endSec.coerceIn(0f, durationSec)
        require(clampedEnd > clampedStart) { "End time must be greater than start time." }
        val startF = (clampedStart * pcm.sampleRate).toInt().coerceIn(0, framesTotal - 1)
        val endF = (clampedEnd * pcm.sampleRate).toInt().coerceIn(startF + 1, framesTotal)
        val slice = pcm.samples.copyOfRange(startF * pcm.channels, endF * pcm.channels)
        val outFile = File(context.cacheDir, "aud_trim_${System.currentTimeMillis()}.wav")
        writeWav(PcmData(slice, pcm.sampleRate, pcm.channels), outFile)
        val outName = OutputNaming.buildOutputFileName(name, "trim_${clampedStart.toInt()}s_to_${clampedEnd.toInt()}s", "wav")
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

    fun resampleRate(pcm: PcmData, rate: Float): PcmData {
        val r = rate.coerceIn(0.25f, 4.0f)
        val inFrames = pcm.samples.size / pcm.channels
        val outFrames = max(1, (inFrames / r).toInt())
        val out = ShortArray(outFrames * pcm.channels)
        for (f in 0 until outFrames) {
            val srcPos = f * r
            val i0 = srcPos.toInt().coerceIn(0, max(0, inFrames - 1))
            val i1 = min(i0 + 1, max(0, inFrames - 1))
            val frac = srcPos - i0
            for (c in 0 until pcm.channels) {
                val s0 = pcm.samples[i0 * pcm.channels + c]
                val s1 = pcm.samples[i1 * pcm.channels + c]
                val v = s0 + (s1 - s0) * frac
                out[f * pcm.channels + c] = v.toInt().coerceIn(-32768, 32767).toShort()
            }
        }
        return PcmData(out, pcm.sampleRate, pcm.channels)
    }

    fun changeSpeed(context: Context, uri: Uri, speed: Float): EngineOutput {
        val name = MediaStoreHelper.getDisplayName(context, uri)
        val pcm = decodeToPcm(context, uri)
        val resampled = resampleRate(pcm, speed)
        val outFile = File(context.cacheDir, "aud_spd_${System.currentTimeMillis()}.wav")
        writeWav(resampled, outFile)
        val label = String.format("%.2f", speed).replace('.', '_')
        return EngineOutput(outFile, OutputNaming.buildOutputFileName(name, "speed_${label}x", "wav"), "audio/wav")
    }

    fun changePitch(context: Context, uri: Uri, semitones: Float): EngineOutput {
        val name = MediaStoreHelper.getDisplayName(context, uri)
        val pcm = decodeToPcm(context, uri)
        val factor = 2.0.pow(semitones / 12.0).toFloat()
        val shifted = resampleRate(pcm, factor)
        val outFile = File(context.cacheDir, "aud_pitch_${System.currentTimeMillis()}.wav")
        writeWav(shifted, outFile)
        val sign = if (semitones >= 0f) "plus" else "minus"
        val cfg = "pitch_${sign}_${abs(semitones).toInt()}st"
        return EngineOutput(outFile, OutputNaming.buildOutputFileName(name, cfg, "wav"), "audio/wav")
    }

    fun applyEq(context: Context, uri: Uri, bassDb: Float, midDb: Float, trebleDb: Float): EngineOutput {
        val name = MediaStoreHelper.getDisplayName(context, uri)
        val pcm = decodeToPcm(context, uri)
        val sr = pcm.sampleRate.toDouble()
        val ch = pcm.channels

        // Simple 3-band biquad EQ (low-shelf 150Hz, peaking 1kHz, high-shelf 6kHz)
        val low = makeShelf(sr, 150.0, bassDb.toDouble(), isHigh = false)
        val mid = makePeaking(sr, 1000.0, 1.0, midDb.toDouble())
        val high = makeShelf(sr, 6000.0, trebleDb.toDouble(), isHigh = true)

        val out = ShortArray(pcm.samples.size)
        for (c in 0 until ch) {
            val lState = DoubleArray(4)
            val mState = DoubleArray(4)
            val hState = DoubleArray(4)
            val frames = pcm.samples.size / ch
            for (f in 0 until frames) {
                var x = pcm.samples[f * ch + c].toDouble() / 32768.0
                x = processBiquad(x, low, lState)
                x = processBiquad(x, mid, mState)
                x = processBiquad(x, high, hState)
                out[f * ch + c] = (x * 32767.0).toInt().coerceIn(-32768, 32767).toShort()
            }
        }
        val outFile = File(context.cacheDir, "aud_eq_${System.currentTimeMillis()}.wav")
        writeWav(PcmData(out, pcm.sampleRate, ch), outFile)
        val cfg = "eq_b${bassDb.toInt()}_m${midDb.toInt()}_t${trebleDb.toInt()}"
        return EngineOutput(outFile, OutputNaming.buildOutputFileName(name, cfg, "wav"), "audio/wav")
    }

    fun convertFormat(context: Context, uri: Uri, targetExt: String): EngineOutput {
        val name = MediaStoreHelper.getDisplayName(context, uri)
        val pcm = decodeToPcm(context, uri)
        val ext = targetExt.lowercase()
        val outFile = File(context.cacheDir, "aud_conv_${System.currentTimeMillis()}.$ext")
        val mime = when (ext) {
            "m4a", "aac", "m4r" -> {
                encodePcmToAacM4a(pcm, outFile, 192_000)
                "audio/mp4"
            }
            else -> {
                writeWav(pcm, outFile)
                "audio/wav"
            }
        }
        return EngineOutput(outFile, OutputNaming.buildOutputFileName(name, "${ext}_converted", ext), mime)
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

    private data class Biquad(val b0: Double, val b1: Double, val b2: Double, val a1: Double, val a2: Double)

    private fun processBiquad(x: Double, c: Biquad, s: DoubleArray): Double {
        val y = c.b0 * x + c.b1 * s[0] + c.b2 * s[1] - c.a1 * s[2] - c.a2 * s[3]
        s[1] = s[0]
        s[0] = x
        s[3] = s[2]
        s[2] = y
        return y
    }

    private fun makePeaking(sr: Double, freq: Double, q: Double, gainDb: Double): Biquad {
        val a = 10.0.pow(gainDb / 40.0)
        val w0 = 2.0 * PI * freq / sr
        val alpha = sin(w0) / (2.0 * q)
        val cosw = cos(w0)
        val a0 = 1.0 + alpha / a
        return Biquad((1.0 + alpha * a) / a0, (-2.0 * cosw) / a0, (1.0 - alpha * a) / a0, (-2.0 * cosw) / a0, (1.0 - alpha / a) / a0)
    }

    private fun makeShelf(sr: Double, freq: Double, gainDb: Double, isHigh: Boolean): Biquad {
        val a = 10.0.pow(gainDb / 40.0)
        val w0 = 2.0 * PI * freq / sr
        val cosw = cos(w0)
        val sinw = sin(w0)
        val sqrtA2 = 2.0 * sqrt(a) * (sinw / sqrt(2.0))
        return if (!isHigh) {
            val a0 = (a + 1.0) + (a - 1.0) * cosw + sqrtA2
            Biquad(
                (a * ((a + 1.0) - (a - 1.0) * cosw + sqrtA2)) / a0,
                (2.0 * a * ((a - 1.0) - (a + 1.0) * cosw)) / a0,
                (a * ((a + 1.0) - (a - 1.0) * cosw - sqrtA2)) / a0,
                (-2.0 * ((a - 1.0) + (a + 1.0) * cosw)) / a0,
                ((a + 1.0) + (a - 1.0) * cosw - sqrtA2) / a0
            )
        } else {
            val a0 = (a + 1.0) - (a - 1.0) * cosw + sqrtA2
            Biquad(
                (a * ((a + 1.0) + (a - 1.0) * cosw + sqrtA2)) / a0,
                (-2.0 * a * ((a - 1.0) + (a + 1.0) * cosw)) / a0,
                (a * ((a + 1.0) + (a - 1.0) * cosw - sqrtA2)) / a0,
                (2.0 * ((a - 1.0) - (a + 1.0) * cosw)) / a0,
                ((a + 1.0) - (a - 1.0) * cosw - sqrtA2) / a0
            )
        }
    }
}
