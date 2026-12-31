package com.calmtools.app.engines

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.pdf.PdfDocument
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.ParcelFileDescriptor
import com.calmtools.app.core.OutputNaming
import java.io.File
import java.io.FileOutputStream
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

/**
 * Zero-dependency offline PDF engine built on Android SDK PdfRenderer + PdfDocument.
 * Covers PDF -> JPG/PNG, JPG/PNG -> PDF, Merge, Split, and Rotate natively.
 */
object PdfEngine {
    fun renderToImages(
        context: Context,
        uri: Uri,
        asPng: Boolean,
        scale: Float = 1.5f
    ): EngineOutput {
        val origName = MediaStoreHelper.getDisplayName(context, uri)
        val tempPdf = MediaStoreHelper.copyUriToCache(context, uri, "input.pdf")
        var pfd: ParcelFileDescriptor? = null
        var renderer: PdfRenderer? = null
        val ext = if (asPng) "png" else "jpg"
        val mime = if (asPng) "image/png" else "image/jpeg"
        val rendered = mutableListOf<Pair<String, File>>()

        try {
            if (tempPdf.length() == 0L) {
                throw IllegalArgumentException("This PDF file is empty.")
            }
            pfd = ParcelFileDescriptor.open(tempPdf, ParcelFileDescriptor.MODE_READ_ONLY)
            renderer = PdfRenderer(pfd)
            require(renderer.pageCount > 0) { "This PDF has no pages to render." }

            for (i in 0 until renderer.pageCount) {
                renderer.openPage(i).use { page ->
                    val w = (page.width * scale).toInt().coerceAtLeast(1)
                    val h = (page.height * scale).toInt().coerceAtLeast(1)
                    val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
                    val pageFile = File(context.cacheDir, "pdf_p_${System.currentTimeMillis()}_$i.$ext")
                    try {
                        val canvas = Canvas(bmp)
                        if (!asPng) canvas.drawColor(Color.WHITE)
                        page.render(bmp, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)

                        FileOutputStream(pageFile).use { out ->
                            if (asPng) {
                                bmp.compress(Bitmap.CompressFormat.PNG, 100, out)
                            } else {
                                bmp.compress(Bitmap.CompressFormat.JPEG, 88, out)
                            }
                        }
                    } catch (t: Throwable) {
                        pageFile.delete()
                        throw t
                    } finally {
                        bmp.recycle()
                    }
                    val name = OutputNaming.buildOutputFileName(origName, "page_${i + 1}_$ext", ext)
                    rendered.add(name to pageFile)
                }
            }
        } catch (t: Throwable) {
            rendered.forEach { it.second.delete() }
            throw t
        } finally {
            runCatching { renderer?.close() }
            runCatching { pfd?.close() }
            tempPdf.delete()
        }

        if (rendered.size == 1) {
            val (name, f) = rendered.first()
            return EngineOutput(f, name, mime)
        }

        val zipName = OutputNaming.buildOutputFileName(origName, "pages_$ext", "zip")
        val zipFile = File(context.cacheDir, "pdf_imgs_${System.currentTimeMillis()}.zip")
        try {
            ZipOutputStream(FileOutputStream(zipFile)).use { zos ->
                for ((name, f) in rendered) {
                    zos.putNextEntry(ZipEntry(name))
                    f.inputStream().use { it.copyTo(zos) }
                    zos.closeEntry()
                    f.delete()
                }
            }
        } catch (t: Throwable) {
            rendered.forEach { it.second.delete() }
            zipFile.delete()
            throw t
        }
        return EngineOutput(zipFile, zipName, "application/zip")
    }

    fun imagesToPdf(
        context: Context,
        uris: List<Uri>,
        sourceLabel: String
    ): EngineOutput {
        require(uris.isNotEmpty()) { "Select at least one image." }
        val firstOrig = MediaStoreHelper.getDisplayName(context, uris.first())
        val doc = PdfDocument()

        try {
            uris.forEachIndexed { idx, uri ->
                val bmp = context.contentResolver.openInputStream(uri)?.use {
                    BitmapFactory.decodeStream(it)
                } ?: throw IllegalStateException("Could not decode image ${idx + 1}.")

                try {
                    require(bmp.width > 0 && bmp.height > 0) { "Image ${idx + 1} has invalid dimensions." }
                    val pageInfo = PdfDocument.PageInfo.Builder(bmp.width, bmp.height, idx + 1).create()
                    val page = doc.startPage(pageInfo)
                    page.canvas.drawBitmap(bmp, 0f, 0f, null)
                    doc.finishPage(page)
                } finally {
                    bmp.recycle()
                }
            }
            val outFile = File(context.cacheDir, "imgs_to_pdf_${System.currentTimeMillis()}.pdf")
            FileOutputStream(outFile).use { doc.writeTo(it) }
            val cfg = "${sourceLabel}_to_pdf_${uris.size}_pages"
            return EngineOutput(outFile, OutputNaming.buildOutputFileName(firstOrig, cfg, "pdf"), "application/pdf")
        } finally {
            doc.close()
        }
    }

    fun mergePdfs(context: Context, uris: List<Uri>): EngineOutput {
        require(uris.size >= 2) { "Select at least 2 PDF files to merge." }
        val firstOrig = MediaStoreHelper.getDisplayName(context, uris.first())
        val outDoc = PdfDocument()
        var outPageNum = 1

        try {
            for (uri in uris) {
                val temp = MediaStoreHelper.copyUriToCache(context, uri, "merge_in.pdf")
                var pfd: ParcelFileDescriptor? = null
                var renderer: PdfRenderer? = null
                try {
                    if (temp.length() == 0L) {
                        throw IllegalArgumentException("One of the selected PDF files is empty.")
                    }
                    pfd = ParcelFileDescriptor.open(temp, ParcelFileDescriptor.MODE_READ_ONLY)
                    renderer = PdfRenderer(pfd)
                    for (i in 0 until renderer.pageCount) {
                        renderer.openPage(i).use { page ->
                            val scale = 2.0f
                            val w = (page.width * scale).toInt().coerceAtLeast(1)
                            val h = (page.height * scale).toInt().coerceAtLeast(1)
                            val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
                            try {
                                Canvas(bmp).drawColor(Color.WHITE)
                                page.render(bmp, null, null, PdfRenderer.Page.RENDER_MODE_FOR_PRINT)
                                val info = PdfDocument.PageInfo.Builder(page.width, page.height, outPageNum++).create()
                                val outPage = outDoc.startPage(info)
                                val m = Matrix().apply { setScale(1f / scale, 1f / scale) }
                                outPage.canvas.drawBitmap(bmp, m, null)
                                outDoc.finishPage(outPage)
                            } finally {
                                bmp.recycle()
                            }
                        }
                    }
                } finally {
                    runCatching { renderer?.close() }
                    runCatching { pfd?.close() }
                    temp.delete()
                }
            }
            require(outPageNum > 1) { "Selected PDFs contain no pages to merge." }
            val outFile = File(context.cacheDir, "merged_${System.currentTimeMillis()}.pdf")
            FileOutputStream(outFile).use { outDoc.writeTo(it) }
            val name = OutputNaming.buildOutputFileName(firstOrig, "merged_${uris.size}_pdfs", "pdf")
            return EngineOutput(outFile, name, "application/pdf")
        } finally {
            outDoc.close()
        }
    }

    fun rotatePdf(context: Context, uri: Uri, degreesCw: Float = 90f): EngineOutput {
        val origName = MediaStoreHelper.getDisplayName(context, uri)
        val temp = MediaStoreHelper.copyUriToCache(context, uri, "rot_in.pdf")
        var pfd: ParcelFileDescriptor? = null
        var renderer: PdfRenderer? = null
        val outDoc = PdfDocument()

        try {
            if (temp.length() == 0L) {
                throw IllegalArgumentException("This PDF file is empty.")
            }
            pfd = ParcelFileDescriptor.open(temp, ParcelFileDescriptor.MODE_READ_ONLY)
            renderer = PdfRenderer(pfd)
            require(renderer.pageCount > 0) { "This PDF has no pages to rotate." }

            val normDeg = ((degreesCw.toInt() % 360) + 360) % 360
            val swap = (normDeg % 180) != 0
            for (i in 0 until renderer.pageCount) {
                renderer.openPage(i).use { page ->
                    val scale = 2.0f
                    val bmp = Bitmap.createBitmap(
                        (page.width * scale).toInt().coerceAtLeast(1),
                        (page.height * scale).toInt().coerceAtLeast(1),
                        Bitmap.Config.ARGB_8888
                    )
                    try {
                        Canvas(bmp).drawColor(Color.WHITE)
                        page.render(bmp, null, null, PdfRenderer.Page.RENDER_MODE_FOR_PRINT)

                        val outW = if (swap) page.height else page.width
                        val outH = if (swap) page.width else page.height
                        val info = PdfDocument.PageInfo.Builder(outW, outH, i + 1).create()
                        val outPage = outDoc.startPage(info)
                        val matrix = Matrix().apply {
                            postTranslate(-bmp.width / 2f, -bmp.height / 2f)
                            postRotate(normDeg.toFloat())
                            postScale(1f / scale, 1f / scale)
                            postTranslate(outW / 2f, outH / 2f)
                        }
                        outPage.canvas.drawBitmap(bmp, matrix, null)
                        outDoc.finishPage(outPage)
                    } finally {
                        bmp.recycle()
                    }
                }
            }
            val outFile = File(context.cacheDir, "rot_${System.currentTimeMillis()}.pdf")
            FileOutputStream(outFile).use { outDoc.writeTo(it) }
            val name = OutputNaming.buildOutputFileName(origName, "rotated_${normDeg}deg", "pdf")
            return EngineOutput(outFile, name, "application/pdf")
        } finally {
            outDoc.close()
            runCatching { renderer?.close() }
            runCatching { pfd?.close() }
            temp.delete()
        }
    }

    fun splitAllPagesToZip(context: Context, uri: Uri): EngineOutput {
        val origName = MediaStoreHelper.getDisplayName(context, uri)
        val temp = MediaStoreHelper.copyUriToCache(context, uri, "split_in.pdf")
        var pfd: ParcelFileDescriptor? = null
        var renderer: PdfRenderer? = null
        val zipFile = File(context.cacheDir, "split_${System.currentTimeMillis()}.zip")

        try {
            if (temp.length() == 0L) {
                throw IllegalArgumentException("This PDF file is empty.")
            }
            pfd = ParcelFileDescriptor.open(temp, ParcelFileDescriptor.MODE_READ_ONLY)
            renderer = PdfRenderer(pfd)
            val total = renderer.pageCount
            require(total > 0) { "This PDF has no pages to split." }

            ZipOutputStream(FileOutputStream(zipFile)).use { zos ->
                for (i in 0 until total) {
                    renderer.openPage(i).use { page ->
                        val single = PdfDocument()
                        val singleFile = File(context.cacheDir, "sp_${System.currentTimeMillis()}_$i.pdf")
                        try {
                            val scale = 2.0f
                            val bmp = Bitmap.createBitmap(
                                (page.width * scale).toInt().coerceAtLeast(1),
                                (page.height * scale).toInt().coerceAtLeast(1),
                                Bitmap.Config.ARGB_8888
                            )
                            try {
                                Canvas(bmp).drawColor(Color.WHITE)
                                page.render(bmp, null, null, PdfRenderer.Page.RENDER_MODE_FOR_PRINT)
                                val info = PdfDocument.PageInfo.Builder(page.width, page.height, 1).create()
                                val p = single.startPage(info)
                                p.canvas.drawBitmap(bmp, Matrix().apply { setScale(1f / scale, 1f / scale) }, null)
                                single.finishPage(p)
                            } finally {
                                bmp.recycle()
                            }

                            FileOutputStream(singleFile).use { single.writeTo(it) }
                            val entryName = OutputNaming.buildOutputFileName(origName, "page_${i + 1}", "pdf")
                            zos.putNextEntry(ZipEntry(entryName))
                            singleFile.inputStream().use { it.copyTo(zos) }
                            zos.closeEntry()
                        } finally {
                            single.close()
                            singleFile.delete()
                        }
                    }
                }
            }
            val zipName = OutputNaming.buildOutputFileName(origName, "split_all_${total}_pages", "zip")
            return EngineOutput(zipFile, zipName, "application/zip")
        } catch (t: Throwable) {
            zipFile.delete()
            throw t
        } finally {
            runCatching { renderer?.close() }
            runCatching { pfd?.close() }
            temp.delete()
        }
    }
}
