package com.calmtools.app.engines

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.net.Uri
import android.os.Build
import com.calmtools.app.core.OutputNaming
import java.io.File
import java.io.FileOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream
import kotlin.math.max
import kotlin.math.roundToInt

enum class AndroidImageFormat(val ext: String, val mime: String, val label: String) {
    WEBP("webp", "image/webp", "WebP"),
    JPG("jpg", "image/jpeg", "JPG"),
    PNG("png", "image/png", "PNG"),
    BMP("bmp", "image/bmp", "BMP")
}

data class EngineOutput(
    val file: File,
    val displayName: String,
    val mimeType: String
)

object ImageEngine {
    fun convertImages(
        context: Context,
        uris: List<Uri>,
        format: AndroidImageFormat,
        quality: Int,
        scalePercent: Int,
        bgColor: Int = Color.WHITE
    ): EngineOutput {
        require(uris.isNotEmpty()) { "Select at least one image." }
        val results = mutableListOf<Pair<String, File>>()
        val usedNames = mutableSetOf<String>()

        try {
            for (uri in uris) {
                val origName = MediaStoreHelper.getDisplayName(context, uri)
                val bitmap = context.contentResolver.openInputStream(uri)?.use {
                    BitmapFactory.decodeStream(it)
                } ?: throw IllegalStateException("Could not decode $origName")

                var scaled: Bitmap? = null
                var finalBmp: Bitmap? = null
                val outFile = File(context.cacheDir, "img_${System.currentTimeMillis()}_${results.size}.${format.ext}")
                val uniqueName: String
                try {
                    require(bitmap.width > 0 && bitmap.height > 0) { "$origName has invalid dimensions." }
                    val targetW = max(1, (bitmap.width * scalePercent / 100f).roundToInt())
                    val targetH = max(1, (bitmap.height * scalePercent / 100f).roundToInt())
                    scaled = if (targetW != bitmap.width || targetH != bitmap.height) {
                        Bitmap.createScaledBitmap(bitmap, targetW, targetH, true)
                    } else {
                        bitmap
                    }

                    finalBmp = if (format == AndroidImageFormat.JPG || format == AndroidImageFormat.BMP) {
                        val filled = Bitmap.createBitmap(scaled.width, scaled.height, Bitmap.Config.ARGB_8888)
                        val c = Canvas(filled)
                        c.drawColor(bgColor)
                        c.drawBitmap(scaled, 0f, 0f, null)
                        filled
                    } else {
                        scaled
                    }

                    val qTag = if (format == AndroidImageFormat.PNG || format == AndroidImageFormat.BMP) "" else "q$quality"
                    val cfg = listOf(format.ext, qTag, "${scalePercent}pct").filter { it.isNotEmpty() }.joinToString("_")
                    val rawName = OutputNaming.buildOutputFileName(origName, cfg, format.ext)
                    uniqueName = deduplicate(rawName, usedNames)

                    FileOutputStream(outFile).use { out ->
                        when (format) {
                            AndroidImageFormat.BMP -> out.write(encodeBmp(finalBmp))
                            AndroidImageFormat.PNG -> finalBmp.compress(Bitmap.CompressFormat.PNG, 100, out)
                            AndroidImageFormat.JPG -> finalBmp.compress(Bitmap.CompressFormat.JPEG, quality.coerceIn(10, 100), out)
                            AndroidImageFormat.WEBP -> {
                                val compressFormat = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                                    Bitmap.CompressFormat.WEBP_LOSSY
                                } else {
                                    @Suppress("DEPRECATION")
                                    Bitmap.CompressFormat.WEBP
                                }
                                finalBmp.compress(compressFormat, quality.coerceIn(10, 100), out)
                            }
                        }
                    }
                } catch (t: Throwable) {
                    outFile.delete()
                    throw t
                } finally {
                    if (finalBmp != null && finalBmp !== scaled && finalBmp !== bitmap) finalBmp.recycle()
                    if (scaled != null && scaled !== bitmap) scaled.recycle()
                    bitmap.recycle()
                }
                results.add(uniqueName to outFile)
            }
        } catch (t: Throwable) {
            results.forEach { it.second.delete() }
            throw t
        }

        if (results.size == 1) {
            val (name, f) = results.first()
            return EngineOutput(f, name, format.mime)
        }

        val firstOrig = MediaStoreHelper.getDisplayName(context, uris.first())
        val batchQTag = if (format == AndroidImageFormat.PNG || format == AndroidImageFormat.BMP) "" else "q$quality"
        val batchCfg = listOf("batch_${results.size}", format.ext, batchQTag, "${scalePercent}pct").filter { it.isNotEmpty() }.joinToString("_")
        val zipName = OutputNaming.buildOutputFileName(firstOrig, batchCfg, "zip")
        val zipFile = File(context.cacheDir, "img_batch_${System.currentTimeMillis()}.zip")
        try {
            ZipOutputStream(FileOutputStream(zipFile)).use { zos ->
                for ((name, file) in results) {
                    zos.putNextEntry(ZipEntry(name))
                    file.inputStream().use { it.copyTo(zos) }
                    zos.closeEntry()
                    file.delete()
                }
            }
        } catch (t: Throwable) {
            results.forEach { it.second.delete() }
            zipFile.delete()
            throw t
        }
        return EngineOutput(zipFile, zipName, "application/zip")
    }

    private fun deduplicate(name: String, used: MutableSet<String>): String {
        if (used.add(name)) return name
        val dot = name.lastIndexOf('.')
        val base = if (dot > 0) name.substring(0, dot) else name
        val ext = if (dot > 0) name.substring(dot) else ""
        var i = 2
        while (true) {
            val candidate = "${base}_$i$ext"
            if (used.add(candidate)) return candidate
            i++
        }
    }

    private fun encodeBmp(bmp: Bitmap): ByteArray {
        val w = bmp.width
        val h = bmp.height
        val rowSize = ((24 * w + 31) / 32) * 4
        val pixelBytes = rowSize * h
        val buf = ByteBuffer.allocate(54 + pixelBytes).order(ByteOrder.LITTLE_ENDIAN)

        buf.put('B'.code.toByte()).put('M'.code.toByte())
        buf.putInt(54 + pixelBytes)
        buf.putInt(0)
        buf.putInt(54)

        buf.putInt(40)
        buf.putInt(w)
        buf.putInt(-h) // top-down
        buf.putShort(1)
        buf.putShort(24)
        buf.putInt(0)
        buf.putInt(pixelBytes)
        buf.putInt(0).putInt(0).putInt(0).putInt(0)

        val pixels = IntArray(w * h)
        bmp.getPixels(pixels, 0, w, 0, 0, w, h)
        val pad = ByteArray(rowSize - w * 3)
        for (y in 0 until h) {
            for (x in 0 until w) {
                val p = pixels[y * w + x]
                buf.put((p and 0xFF).toByte())         // B
                buf.put(((p shr 8) and 0xFF).toByte()) // G
                buf.put(((p shr 16) and 0xFF).toByte())// R
            }
            if (pad.isNotEmpty()) buf.put(pad)
        }
        return buf.array()
    }
}
