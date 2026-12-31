package com.calmtools.app.engines

import android.annotation.SuppressLint
import android.content.Context
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Bundle
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import com.calmtools.app.core.OutputNaming
import kotlinx.coroutines.suspendCancellableCoroutine
import java.io.File
import java.util.Locale
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlin.math.abs

/**
 * Offline capture helpers: built-in Android TextToSpeech synthesis to WAV
 * and AudioRecord microphone recording with optional auto silence trim.
 */
object CaptureEngine {
    suspend fun synthesizeSpeechToWav(
        context: Context,
        text: String,
        rate: Float = 1.0f,
        pitch: Float = 1.0f
    ): EngineOutput = suspendCancellableCoroutine { cont ->
        val trimmed = text.trim()
        if (trimmed.isEmpty()) {
            cont.resumeWithException(IllegalArgumentException("Enter text to synthesize."))
            return@suspendCancellableCoroutine
        }

        val outFile = File(context.cacheDir, "tts_${System.currentTimeMillis()}.wav")
        val utteranceId = "calmtools_tts_${System.currentTimeMillis()}"
        var ttsRef: TextToSpeech? = null

        val tts = TextToSpeech(context.applicationContext) { status ->
            val engine = ttsRef ?: return@TextToSpeech
            if (status != TextToSpeech.SUCCESS) {
                engine.shutdown()
                if (cont.isActive) {
                    cont.resumeWithException(IllegalStateException("Text-to-Speech engine unavailable on this device."))
                }
                return@TextToSpeech
            }
            engine.language = Locale.getDefault()
            engine.setSpeechRate(rate.coerceIn(0.5f, 2.0f))
            engine.setPitch(pitch.coerceIn(0.5f, 2.0f))
            engine.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                override fun onStart(id: String?) {}
                override fun onDone(id: String?) {
                    engine.shutdown()
                    if (cont.isActive) {
                        val name = OutputNaming.buildOutputFileName("speech", "tts_${rate.toString().replace('.', '_')}x", "wav")
                        cont.resume(EngineOutput(outFile, name, "audio/wav"))
                    }
                }
                @Deprecated("Deprecated in Java")
                override fun onError(id: String?) {
                    engine.shutdown()
                    if (cont.isActive) {
                        cont.resumeWithException(IllegalStateException("TTS synthesis failed."))
                    }
                }
            })
            val params = Bundle()
            val res = engine.synthesizeToFile(trimmed, params, outFile, utteranceId)
            if (res != TextToSpeech.SUCCESS && cont.isActive) {
                engine.shutdown()
                cont.resumeWithException(IllegalStateException("Could not start TTS synthesis."))
            }
        }
        ttsRef = tts
        cont.invokeOnCancellation {
            ttsRef?.stop()
            ttsRef?.shutdown()
        }
    }

    @SuppressLint("MissingPermission")
    fun recordVoiceToWav(
        context: Context,
        durationSeconds: Int = 5,
        autoSilenceTrim: Boolean = true
    ): EngineOutput {
        val sampleRate = 44100
        val channelConfig = AudioFormat.CHANNEL_IN_MONO
        val encoding = AudioFormat.ENCODING_PCM_16BIT
        val minBuf = AudioRecord.getMinBufferSize(sampleRate, channelConfig, encoding).coerceAtLeast(4096)
        val recorder = AudioRecord(
            MediaRecorder.AudioSource.MIC,
            sampleRate,
            channelConfig,
            encoding,
            minBuf * 2
        )
        require(recorder.state == AudioRecord.STATE_INITIALIZED) { "Microphone could not be initialized." }

        val targetSamples = sampleRate * durationSeconds.coerceIn(1, 120)
        val buffer = ShortArray(minBuf)
        val captured = ArrayList<Short>(targetSamples)

        try {
            recorder.startRecording()
            while (captured.size < targetSamples) {
                val read = recorder.read(buffer, 0, minOf(buffer.size, targetSamples - captured.size))
                if (read > 0) {
                    for (i in 0 until read) captured.add(buffer[i])
                } else {
                    break
                }
            }
        } finally {
            runCatching { recorder.stop() }
            recorder.release()
        }

        val raw = captured.toShortArray()
        val finalSamples = if (autoSilenceTrim) trimSilence(raw) else raw
        val outFile = File(context.cacheDir, "voice_${System.currentTimeMillis()}.wav")
        AudioEngine.writeWav(PcmData(finalSamples, sampleRate, 1), outFile)
        val cfg = if (autoSilenceTrim) "mic_auto_trim_${durationSeconds}s" else "mic_${durationSeconds}s"
        return EngineOutput(outFile, OutputNaming.buildOutputFileName("recording", cfg, "wav"), "audio/wav")
    }

    private fun trimSilence(samples: ShortArray, threshold: Int = 350): ShortArray {
        if (samples.isEmpty()) return samples
        var start = 0
        while (start < samples.size && abs(samples[start].toInt()) < threshold) start++
        var end = samples.size - 1
        while (end > start && abs(samples[end].toInt()) < threshold) end--
        if (start >= end) return samples
        return samples.copyOfRange(start, end + 1)
    }
}
