package com.calmtools.app.engines

import android.content.Context
import android.graphics.BitmapFactory
import android.graphics.pdf.PdfRenderer
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.ParcelFileDescriptor
import java.io.File
import java.util.Locale

data class MediaMeta(
    val durationSec: Float? = null,
    val pageCount: Int? = null,
    val width: Int? = null,
    val height: Int? = null
)

object MediaMetaHelper {
    private val audioExts = setOf("mp3", "wav", "m4a", "ogg", "flac", "aac", "amr", "opus")
    private val videoExts = setOf("mp4", "mov", "webm", "mkv", "avi", "flv", "3gp", "wmv")
    private val imageExts = setOf("jpg", "jpeg", "png", "webp", "bmp", "gif", "heic", "heif")

    fun inspect(
        context: Context,
        uri: Uri,
        mimeType: String,
        fileName: String
    ): MediaMeta {
        val mime = mimeType.lowercase(Locale.US)
        val ext = fileName.substringAfterLast('.', "").lowercase(Locale.US)

        return when {
            mime.startsWith("video/") || ext in videoExts -> inspectMedia(context, uri, includeDimensions = true)
            mime.startsWith("audio/") || ext in audioExts -> inspectMedia(context, uri, includeDimensions = false)
            mime == "application/pdf" || ext == "pdf" -> inspectPdf(context, uri, fileName)
            mime.startsWith("image/") || ext in imageExts -> inspectImage(context, uri)
            else -> MediaMeta()
        }
    }

    private fun inspectMedia(
        context: Context,
        uri: Uri,
        includeDimensions: Boolean
    ): MediaMeta {
        val retriever = MediaMetadataRetriever()
        return try {
            retriever.setDataSource(context, uri)
            val durationMs = retriever
                .extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)
                ?.toLongOrNull()
            val durationSec = durationMs?.takeIf { it > 0L }?.let { it / 1000f }

            if (!includeDimensions) {
                MediaMeta(durationSec = durationSec)
            } else {
                val rawWidth = retriever
                    .extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)
                    ?.toIntOrNull()
                    ?.takeIf { it > 0 }
                val rawHeight = retriever
                    .extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)
                    ?.toIntOrNull()
                    ?.takeIf { it > 0 }
                val rotation = retriever
                    .extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)
                    ?.toIntOrNull() ?: 0
                val swapped = rotation == 90 || rotation == 270
                MediaMeta(
                    durationSec = durationSec,
                    width = if (swapped) rawHeight else rawWidth,
                    height = if (swapped) rawWidth else rawHeight
                )
            }
        } catch (_: Exception) {
            MediaMeta()
        } finally {
            try {
                retriever.release()
            } catch (_: Exception) {
            }
        }
    }

    private fun inspectPdf(context: Context, uri: Uri, fileName: String): MediaMeta {
        var tempFile: File? = null
        var pfd: ParcelFileDescriptor? = null
        var renderer: PdfRenderer? = null
        return try {
            tempFile = MediaStoreHelper.copyUriToCache(
                context,
                uri,
                fallbackName = fileName.ifBlank { "document.pdf" }
            )
            pfd = ParcelFileDescriptor.open(tempFile, ParcelFileDescriptor.MODE_READ_ONLY)
            renderer = PdfRenderer(pfd)
            MediaMeta(pageCount = renderer.pageCount)
        } catch (_: Exception) {
            MediaMeta()
        } finally {
            try {
                renderer?.close()
            } catch (_: Exception) {
            }
            try {
                pfd?.close()
            } catch (_: Exception) {
            }
            try {
                tempFile?.delete()
            } catch (_: Exception) {
            }
        }
    }

    private fun inspectImage(context: Context, uri: Uri): MediaMeta {
        return try {
            val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            context.contentResolver.openInputStream(uri)?.use { stream ->
                BitmapFactory.decodeStream(stream, null, opts)
            }
            MediaMeta(
                width = opts.outWidth.takeIf { it > 0 },
                height = opts.outHeight.takeIf { it > 0 }
            )
        } catch (_: Exception) {
            MediaMeta()
        }
    }

    fun formatSeconds(sec: Float): String {
        val safe = if (sec.isFinite() && sec >= 0f) sec else 0f
        val totalTenths = (safe * 10f).toLong()
        val tenths = totalTenths % 10L
        val totalSeconds = totalTenths / 10L
        val seconds = totalSeconds % 60L
        val minutes = totalSeconds / 60L
        return String.format(Locale.US, "%02d:%02d.%d", minutes, seconds, tenths)
    }
}
