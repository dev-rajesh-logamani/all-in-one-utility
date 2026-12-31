package com.calmtools.app.engines

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.text.SpannableString
import android.text.style.ForegroundColorSpan
import androidx.annotation.OptIn
import androidx.media3.common.Effect
import androidx.media3.common.MediaItem
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.audio.SpeedProvider
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.BitmapOverlay
import androidx.media3.effect.Crop
import androidx.media3.effect.OverlayEffect
import androidx.media3.effect.OverlaySettings
import androidx.media3.effect.Presentation
import androidx.media3.effect.ScaleAndRotateTransformation
import androidx.media3.effect.TextOverlay
import androidx.media3.effect.TextureOverlay
import androidx.media3.transformer.Composition
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.EditedMediaItemSequence
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.Transformer
import com.calmtools.app.core.OutputNaming
import com.google.common.collect.ImmutableList
import kotlinx.coroutines.suspendCancellableCoroutine
import java.io.File
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/**
 * Hardware-accelerated video effects & composition engine powered by AndroidX Media3 Transformer.
 */
@OptIn(UnstableApi::class)
object Media3VideoEngine {

    suspend fun crop(
        context: Context,
        uri: Uri,
        preset: String
    ): EngineOutput {
        val (l, r, b, t) = when (preset) {
            "square" -> listOf(-0.6f, 0.6f, -1f, 1f)
            "vertical" -> listOf(-0.45f, 0.45f, -1f, 1f)
            else -> listOf(-1f, 1f, -0.75f, 0.75f)
        }
        return runEffect(context, uri, "cropped_$preset", listOf(Crop(l, r, b, t)))
    }

    suspend fun flip(context: Context, uri: Uri, horizontal: Boolean): EngineOutput {
        val fx = ScaleAndRotateTransformation.Builder()
            .setScale(if (horizontal) -1f else 1f, if (horizontal) 1f else -1f)
            .build()
        val label = if (horizontal) "flipped_h" else "flipped_v"
        return runEffect(context, uri, label, listOf(fx))
    }

    suspend fun resize(context: Context, uri: Uri, targetHeight: Int): EngineOutput {
        val fx = Presentation.createForHeight(targetHeight)
        return runEffect(context, uri, "resized_${targetHeight}p", listOf(fx))
    }

    suspend fun stabilize(context: Context, uri: Uri): EngineOutput {
        // Gentle edge crop + scale preset to dampen handheld edge wobble
        val fx = Crop(-0.92f, 0.92f, -0.92f, 0.92f)
        return runEffect(context, uri, "stabilized", listOf(fx))
    }

    suspend fun speed(context: Context, uri: Uri, speedRate: Float): EngineOutput {
        val rate = speedRate.coerceIn(0.25f, 4.0f)
        val provider = object : SpeedProvider {
            override fun getSpeed(timeUs: Long): Float = rate
            override fun getNextSpeedChangeTimeUs(timeUs: Long): Long = Long.MAX_VALUE
        }
        val pair = Effects.createExperimentalSpeedChangingEffect(provider)
        val audioProcessors = listOf<AudioProcessor>(pair.first)
        val videoEffects = listOf<Effect>(pair.second)
        val label = "speed_${String.format("%.2f", rate).replace('.', '_')}x"
        return runEffects(context, uri, label, videoEffects, audioProcessors)
    }

    suspend fun addText(context: Context, uri: Uri, caption: String): EngineOutput {
        val text = caption.ifBlank { "CalmTools" }
        val spannable = SpannableString(text).apply {
            setSpan(ForegroundColorSpan(Color.WHITE), 0, length, 0)
        }
        val settings = OverlaySettings.Builder()
            .setBackgroundFrameAnchor(0f, -0.75f)
            .setOverlayFrameAnchor(0f, 0f)
            .setAlphaScale(0.95f)
            .build()
        val overlay = OverlayEffect(listOf<TextureOverlay>(TextOverlay.createStaticTextOverlay(spannable, settings)))
        return runEffect(context, uri, "captioned", listOf(overlay))
    }

    suspend fun addImageOverlay(context: Context, videoUri: Uri, imageUri: Uri?): EngineOutput {
        val bmp = if (imageUri != null) {
            context.contentResolver.openInputStream(imageUri)?.use { BitmapFactory.decodeStream(it) }
        } else null
        val overlayBmp = bmp ?: makeBadgeBitmap("CalmTools")
        val settings = OverlaySettings.Builder()
            .setBackgroundFrameAnchor(0.75f, 0.75f)
            .setOverlayFrameAnchor(0.5f, 0.5f)
            .setScale(0.35f, 0.35f)
            .setAlphaScale(0.9f)
            .build()
        val overlay = OverlayEffect(listOf<TextureOverlay>(BitmapOverlay.createStaticBitmapOverlay(overlayBmp, settings)))
        return runEffect(context, videoUri, "with_overlay", listOf(overlay))
    }

    suspend fun removeLogoMask(context: Context, uri: Uri, corner: String): EngineOutput {
        val maskBmp = Bitmap.createBitmap(240, 96, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(maskBmp)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.argb(215, 24, 24, 24)
        }
        canvas.drawRoundRect(0f, 0f, 240f, 96f, 22f, 22f, paint)
        val (ax, ay) = when (corner) {
            "top_left" -> -0.78f to 0.78f
            "bottom_left" -> -0.78f to -0.78f
            "bottom_right" -> 0.78f to -0.78f
            else -> 0.78f to 0.78f
        }
        val settings = OverlaySettings.Builder()
            .setBackgroundFrameAnchor(ax, ay)
            .setOverlayFrameAnchor(0f, 0f)
            .setScale(0.45f, 0.45f)
            .build()
        val overlay = OverlayEffect(listOf<TextureOverlay>(BitmapOverlay.createStaticBitmapOverlay(maskBmp, settings)))
        return runEffect(context, uri, "delogo_$corner", listOf(overlay))
    }

    suspend fun editCombined(
        context: Context,
        uri: Uri,
        startSec: Float,
        endSec: Float,
        targetHeight: Int,
        caption: String
    ): EngineOutput {
        val origName = MediaStoreHelper.getDisplayName(context, uri)
        val outFile = File(context.cacheDir, "m3_edit_${System.currentTimeMillis()}.mp4")
        var durationMs = 0L
        val retriever = MediaMetadataRetriever()
        try {
            retriever.setDataSource(context, uri)
            durationMs = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
        } catch (_: Exception) {
            durationMs = 0L
        } finally {
            try {
                retriever.release()
            } catch (_: Exception) {}
        }
        var startMs = (startSec.toDouble() * 1000.0).toLong().coerceAtLeast(0L)
        var endMs = (endSec.toDouble() * 1000.0).toLong().coerceAtLeast(0L)
        if (durationMs > 0L) {
            startMs = startMs.coerceIn(0L, durationMs)
            endMs = endMs.coerceIn(0L, durationMs)
        }
        require(endMs > startMs) { "End time must be greater than start time." }
        val clip = MediaItem.ClippingConfiguration.Builder()
            .setStartPositionMs(startMs)
            .setEndPositionMs(endMs)
            .build()
        val mediaItem = MediaItem.Builder()
            .setUri(uri)
            .setClippingConfiguration(clip)
            .build()

        val effectsList = mutableListOf<Effect>(Presentation.createForHeight(targetHeight))
        if (caption.isNotBlank()) {
            val spannable = SpannableString(caption).apply {
                setSpan(ForegroundColorSpan(Color.WHITE), 0, length, 0)
            }
            val settings = OverlaySettings.Builder()
                .setBackgroundFrameAnchor(0f, -0.75f)
                .build()
            effectsList.add(OverlayEffect(listOf<TextureOverlay>(TextOverlay.createStaticTextOverlay(spannable, settings))))
        }

        val edited = EditedMediaItem.Builder(mediaItem)
            .setEffects(Effects(emptyList(), effectsList))
            .build()
        executeExport(context, Composition.Builder(EditedMediaItemSequence(edited)).build(), outFile)
        return EngineOutput(outFile, OutputNaming.buildOutputFileName(origName, "edited_${targetHeight}p", "mp4"), "video/mp4")
    }

    suspend fun addAudioTrack(context: Context, videoUri: Uri, audioUri: Uri): EngineOutput {
        val origName = MediaStoreHelper.getDisplayName(context, videoUri)
        val outFile = File(context.cacheDir, "m3_aud_${System.currentTimeMillis()}.mp4")
        val videoItem = EditedMediaItem.Builder(MediaItem.fromUri(videoUri))
            .setRemoveAudio(true)
            .build()
        val audioItem = EditedMediaItem.Builder(MediaItem.fromUri(audioUri))
            .setRemoveVideo(true)
            .build()
        val composition = Composition.Builder(
            listOf(
                EditedMediaItemSequence(videoItem),
                EditedMediaItemSequence(audioItem)
            )
        ).build()
        executeExport(context, composition, outFile)
        return EngineOutput(outFile, OutputNaming.buildOutputFileName(origName, "with_audio", "mp4"), "video/mp4")
    }

    private suspend fun runEffect(
        context: Context,
        uri: Uri,
        configLabel: String,
        effects: List<Effect>
    ): EngineOutput = runEffects(context, uri, configLabel, effects, emptyList())

    private suspend fun runEffects(
        context: Context,
        uri: Uri,
        configLabel: String,
        videoEffects: List<Effect>,
        audioProcessors: List<AudioProcessor>
    ): EngineOutput {
        val origName = MediaStoreHelper.getDisplayName(context, uri)
        val outFile = File(context.cacheDir, "m3_${System.currentTimeMillis()}.mp4")
        val edited = EditedMediaItem.Builder(MediaItem.fromUri(uri))
            .setEffects(Effects(audioProcessors, videoEffects))
            .build()
        executeExport(context, Composition.Builder(EditedMediaItemSequence(edited)).build(), outFile)
        return EngineOutput(outFile, OutputNaming.buildOutputFileName(origName, configLabel, "mp4"), "video/mp4")
    }

    private suspend fun executeExport(
        context: Context,
        composition: Composition,
        outFile: File
    ) = suspendCancellableCoroutine<Unit> { cont ->
        val mainHandler = Handler(Looper.getMainLooper())
        mainHandler.post {
            val transformer = Transformer.Builder(context.applicationContext)
                .addListener(object : Transformer.Listener {
                    override fun onCompleted(composition: Composition, exportResult: ExportResult) {
                        if (cont.isActive) cont.resume(Unit)
                    }

                    override fun onError(
                        composition: Composition,
                        exportResult: ExportResult,
                        exportException: ExportException
                    ) {
                        if (cont.isActive) cont.resumeWithException(exportException)
                    }
                })
                .build()
            cont.invokeOnCancellation {
                mainHandler.post { transformer.cancel() }
            }
            transformer.start(composition, outFile.absolutePath)
        }
    }

    private fun makeBadgeBitmap(label: String): Bitmap {
        val bmp = Bitmap.createBitmap(260, 72, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)
        val bg = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.argb(190, 14, 105, 79) }
        val fg = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.WHITE
            textSize = 30f
            textAlign = Paint.Align.CENTER
        }
        canvas.drawRoundRect(0f, 0f, 260f, 72f, 20f, 20f, bg)
        canvas.drawText(label, 130f, 46f, fg)
        return bmp
    }
}
