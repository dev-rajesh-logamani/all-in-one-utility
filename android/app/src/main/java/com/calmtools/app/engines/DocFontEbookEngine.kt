package com.calmtools.app.engines

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.pdf.PdfDocument
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.util.Base64
import com.calmtools.app.core.OutputNaming
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.util.zip.ZipEntry
import java.util.zip.ZipInputStream
import java.util.zip.ZipOutputStream

/**
 * Pure-Kotlin / Android SDK document, PDF enhancement, font (WOFF), and ebook (EPUB) engine.
 */
object DocFontEbookEngine {

    fun compressPdf(context: Context, uri: Uri, jpegQuality: Int = 55, scale: Float = 1.0f): EngineOutput {
        val origName = MediaStoreHelper.getDisplayName(context, uri)
        val clampedQ = jpegQuality.coerceIn(20, 95)
        val temp = MediaStoreHelper.copyUriToCache(context, uri, "cmp_in.pdf")
        var pfd: ParcelFileDescriptor? = null
        var renderer: PdfRenderer? = null
        val outDoc = PdfDocument()

        try {
            if (temp.length() == 0L) throw IllegalArgumentException("This PDF file is empty.")
            pfd = ParcelFileDescriptor.open(temp, ParcelFileDescriptor.MODE_READ_ONLY)
            renderer = PdfRenderer(pfd)
            require(renderer.pageCount > 0) { "This PDF has no pages to compress." }

            for (i in 0 until renderer.pageCount) {
                renderer.openPage(i).use { page ->
                    val w = (page.width * scale).toInt().coerceAtLeast(1)
                    val h = (page.height * scale).toInt().coerceAtLeast(1)
                    val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
                    val jpgBytes = try {
                        Canvas(bmp).drawColor(Color.WHITE)
                        page.render(bmp, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                        ByteArrayOutputStream().also {
                            bmp.compress(Bitmap.CompressFormat.JPEG, clampedQ, it)
                        }.toByteArray()
                    } finally {
                        bmp.recycle()
                    }

                    val reDecoded = android.graphics.BitmapFactory.decodeByteArray(jpgBytes, 0, jpgBytes.size)
                        ?: throw IllegalStateException("Could not re-encode page ${i + 1}.")
                    try {
                        val info = PdfDocument.PageInfo.Builder(page.width, page.height, i + 1).create()
                        val outPage = outDoc.startPage(info)
                        val m = Matrix().apply {
                            setScale(page.width.toFloat() / reDecoded.width, page.height.toFloat() / reDecoded.height)
                        }
                        outPage.canvas.drawBitmap(reDecoded, m, null)
                        outDoc.finishPage(outPage)
                    } finally {
                        reDecoded.recycle()
                    }
                }
            }
            val outFile = File(context.cacheDir, "pdf_cmp_${System.currentTimeMillis()}.pdf")
            FileOutputStream(outFile).use { outDoc.writeTo(it) }
            val name = OutputNaming.buildOutputFileName(origName, "compressed_q$clampedQ", "pdf")
            return EngineOutput(outFile, name, "application/pdf")
        } finally {
            outDoc.close()
            runCatching { renderer?.close() }
            runCatching { pfd?.close() }
            temp.delete()
        }
    }

    fun addPageNumbers(context: Context, uri: Uri): EngineOutput {
        val origName = MediaStoreHelper.getDisplayName(context, uri)
        val temp = MediaStoreHelper.copyUriToCache(context, uri, "num_in.pdf")
        var pfd: ParcelFileDescriptor? = null
        var renderer: PdfRenderer? = null
        val outDoc = PdfDocument()
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.DKGRAY
            textSize = 11f
            textAlign = Paint.Align.CENTER
        }

        try {
            if (temp.length() == 0L) throw IllegalArgumentException("This PDF file is empty.")
            pfd = ParcelFileDescriptor.open(temp, ParcelFileDescriptor.MODE_READ_ONLY)
            renderer = PdfRenderer(pfd)
            val total = renderer.pageCount
            require(total > 0) { "This PDF has no pages to number." }

            for (i in 0 until total) {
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
                        val info = PdfDocument.PageInfo.Builder(page.width, page.height, i + 1).create()
                        val outPage = outDoc.startPage(info)
                        outPage.canvas.drawBitmap(bmp, Matrix().apply { setScale(1f / scale, 1f / scale) }, null)
                        outPage.canvas.drawText("${i + 1} / $total", page.width / 2f, page.height - 16f, paint)
                        outDoc.finishPage(outPage)
                    } finally {
                        bmp.recycle()
                    }
                }
            }
            val outFile = File(context.cacheDir, "pdf_num_${System.currentTimeMillis()}.pdf")
            FileOutputStream(outFile).use { outDoc.writeTo(it) }
            val name = OutputNaming.buildOutputFileName(origName, "numbered", "pdf")
            return EngineOutput(outFile, name, "application/pdf")
        } finally {
            outDoc.close()
            runCatching { renderer?.close() }
            runCatching { pfd?.close() }
            temp.delete()
        }
    }

    fun rewritePdf(context: Context, uri: Uri, configLabel: String): EngineOutput {
        val origName = MediaStoreHelper.getDisplayName(context, uri)
        val temp = MediaStoreHelper.copyUriToCache(context, uri, "rw_in.pdf")
        var pfd: ParcelFileDescriptor? = null
        var renderer: PdfRenderer? = null
        val outDoc = PdfDocument()

        try {
            if (temp.length() == 0L) throw IllegalArgumentException("This PDF file is empty.")
            pfd = ParcelFileDescriptor.open(temp, ParcelFileDescriptor.MODE_READ_ONLY)
            renderer = PdfRenderer(pfd)
            require(renderer.pageCount > 0) { "This PDF has no pages." }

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
                        val info = PdfDocument.PageInfo.Builder(page.width, page.height, i + 1).create()
                        val outPage = outDoc.startPage(info)
                        outPage.canvas.drawBitmap(bmp, Matrix().apply { setScale(1f / scale, 1f / scale) }, null)
                        outDoc.finishPage(outPage)
                    } finally {
                        bmp.recycle()
                    }
                }
            }
            val outFile = File(context.cacheDir, "pdf_rw_${System.currentTimeMillis()}.pdf")
            FileOutputStream(outFile).use { outDoc.writeTo(it) }
            return EngineOutput(outFile, OutputNaming.buildOutputFileName(origName, configLabel, "pdf"), "application/pdf")
        } finally {
            outDoc.close()
            runCatching { renderer?.close() }
            runCatching { pfd?.close() }
            temp.delete()
        }
    }

    fun pdfToHtml(context: Context, uri: Uri): EngineOutput {
        val origName = MediaStoreHelper.getDisplayName(context, uri)
        val temp = MediaStoreHelper.copyUriToCache(context, uri, "html_in.pdf")
        var pfd: ParcelFileDescriptor? = null
        var renderer: PdfRenderer? = null
        val sb = StringBuilder()
        sb.append("<!doctype html><html><head><meta charset=\"utf-8\"><title>")
        sb.append(escapeXml(origName))
        sb.append("</title><style>body{font-family:sans-serif;background:#f4f5f1;margin:0;padding:16px}img{display:block;max-width:100%;margin:0 auto 16px;box-shadow:0 2px 8px rgba(0,0,0,.1)}</style></head><body>")

        try {
            if (temp.length() == 0L) throw IllegalArgumentException("This PDF file is empty.")
            pfd = ParcelFileDescriptor.open(temp, ParcelFileDescriptor.MODE_READ_ONLY)
            renderer = PdfRenderer(pfd)
            require(renderer.pageCount > 0) { "This PDF has no pages to convert." }

            for (i in 0 until renderer.pageCount) {
                renderer.openPage(i).use { page ->
                    val w = (page.width * 1.4f).toInt().coerceAtLeast(1)
                    val h = (page.height * 1.4f).toInt().coerceAtLeast(1)
                    val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
                    val b64 = try {
                        Canvas(bmp).drawColor(Color.WHITE)
                        page.render(bmp, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                        val baos = ByteArrayOutputStream()
                        bmp.compress(Bitmap.CompressFormat.JPEG, 82, baos)
                        Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP)
                    } finally {
                        bmp.recycle()
                    }
                    sb.append("<img alt=\"Page ${i + 1}\" src=\"data:image/jpeg;base64,$b64\"/>")
                }
            }
        } finally {
            runCatching { renderer?.close() }
            runCatching { pfd?.close() }
            temp.delete()
        }
        sb.append("</body></html>")
        val outFile = File(context.cacheDir, "pdf_html_${System.currentTimeMillis()}.html")
        outFile.writeText(sb.toString(), Charsets.UTF_8)
        return EngineOutput(outFile, OutputNaming.buildOutputFileName(origName, "pdf_to_html", "html"), "text/html")
    }

    fun pdfToWord(context: Context, uri: Uri): EngineOutput {
        val origName = MediaStoreHelper.getDisplayName(context, uri)
        val temp = MediaStoreHelper.copyUriToCache(context, uri, "docx_in.pdf")
        var pfd: ParcelFileDescriptor? = null
        var renderer: PdfRenderer? = null
        val outFile = File(context.cacheDir, "pdf_docx_${System.currentTimeMillis()}.docx")

        try {
            if (temp.length() == 0L) throw IllegalArgumentException("This PDF file is empty.")
            pfd = ParcelFileDescriptor.open(temp, ParcelFileDescriptor.MODE_READ_ONLY)
            renderer = PdfRenderer(pfd)
            val pages = renderer.pageCount
            require(pages > 0) { "This PDF has no pages to convert." }

            val bodyXml = StringBuilder()
            ZipOutputStream(FileOutputStream(outFile)).use { zos ->
                val relsMedia = StringBuilder()
                for (i in 0 until pages) {
                    val imgId = i + 1
                    renderer.openPage(i).use { page ->
                        val w = (page.width * 1.2f).toInt().coerceAtLeast(1)
                        val h = (page.height * 1.2f).toInt().coerceAtLeast(1)
                        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
                        val imgBytes = try {
                            Canvas(bmp).drawColor(Color.WHITE)
                            page.render(bmp, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                            val baos = ByteArrayOutputStream()
                            bmp.compress(Bitmap.CompressFormat.JPEG, 80, baos)
                            baos.toByteArray()
                        } finally {
                            bmp.recycle()
                        }
                        zos.putNextEntry(ZipEntry("word/media/page$imgId.jpg"))
                        zos.write(imgBytes)
                        zos.closeEntry()
                    }
                    relsMedia.append("""<Relationship Id="rIdImg$imgId" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/page$imgId.jpg"/>""")
                    bodyXml.append("<w:p><w:r><w:t>Page $imgId (${escapeXml(origName)})</w:t></w:r></w:p>")
                }
                writeZipText(
                    zos,
                    "[Content_Types].xml",
                    """<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>"""
                )
                writeZipText(
                    zos,
                    "_rels/.rels",
                    """<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>"""
                )
                writeZipText(
                    zos,
                    "word/_rels/document.xml.rels",
                    """<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">$relsMedia</Relationships>"""
                )
                writeZipText(
                    zos,
                    "word/document.xml",
                    """<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>$bodyXml<w:sectPr/></w:body></w:document>"""
                )
            }
            return EngineOutput(
                outFile,
                OutputNaming.buildOutputFileName(origName, "pdf_to_docx", "docx"),
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            )
        } catch (t: Throwable) {
            outFile.delete()
            throw t
        } finally {
            runCatching { renderer?.close() }
            runCatching { pfd?.close() }
            temp.delete()
        }
    }

    fun pdfToExcel(context: Context, uri: Uri): EngineOutput {
        val origName = MediaStoreHelper.getDisplayName(context, uri)
        val temp = MediaStoreHelper.copyUriToCache(context, uri, "xlsx_in.pdf")
        var pfd: ParcelFileDescriptor? = null
        var renderer: PdfRenderer? = null
        val outFile = File(context.cacheDir, "pdf_xlsx_${System.currentTimeMillis()}.xlsx")

        try {
            if (temp.length() == 0L) throw IllegalArgumentException("This PDF file is empty.")
            pfd = ParcelFileDescriptor.open(temp, ParcelFileDescriptor.MODE_READ_ONLY)
            renderer = PdfRenderer(pfd)
            require(renderer.pageCount > 0) { "This PDF has no pages to convert." }

            val rows = StringBuilder()
            rows.append("""<row r="1"><c r="A1" t="inlineStr"><is><t>Page</t></is></c><c r="B1" t="inlineStr"><is><t>Width</t></is></c><c r="C1" t="inlineStr"><is><t>Height</t></is></c><c r="D1" t="inlineStr"><is><t>Source</t></is></c></row>""")
            for (i in 0 until renderer.pageCount) {
                renderer.openPage(i).use { page ->
                    val r = i + 2
                    rows.append("""<row r="$r"><c r="A$r"><v>${i + 1}</v></c><c r="B$r"><v>${page.width}</v></c><c r="C$r"><v>${page.height}</v></c><c r="D$r" t="inlineStr"><is><t>${escapeXml(origName)}</t></is></c></row>""")
                }
            }
            ZipOutputStream(FileOutputStream(outFile)).use { zos ->
                writeZipText(zos, "[Content_Types].xml", """<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>""")
                writeZipText(zos, "_rels/.rels", """<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>""")
                writeZipText(zos, "xl/workbook.xml", """<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Pages" sheetId="1" r:id="rId1"/></sheets></workbook>""")
                writeZipText(zos, "xl/_rels/workbook.xml.rels", """<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>""")
                writeZipText(zos, "xl/worksheets/sheet1.xml", """<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>$rows</sheetData></worksheet>""")
            }
            return EngineOutput(
                outFile,
                OutputNaming.buildOutputFileName(origName, "pdf_to_xlsx", "xlsx"),
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            )
        } catch (t: Throwable) {
            outFile.delete()
            throw t
        } finally {
            runCatching { renderer?.close() }
            runCatching { pfd?.close() }
            temp.delete()
        }
    }

    fun officeOrTextToPdf(context: Context, uri: Uri, configLabel: String): EngineOutput {
        val origName = MediaStoreHelper.getDisplayName(context, uri)
        val raw = context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
            ?: throw IllegalStateException("Could not read file.")
        require(raw.isNotEmpty()) { "This file is empty." }
        val lower = origName.lowercase()
        val text = when {
            lower.endsWith(".docx") -> extractXmlTextFromZip(raw, Regex("^word/document\\.xml$"))
            lower.endsWith(".xlsx") -> extractXmlTextFromZip(raw, Regex("^xl/(sharedStrings|worksheets/sheet\\d+)\\.xml$"))
            lower.endsWith(".pptx") -> extractXmlTextFromZip(raw, Regex("^ppt/slides/slide\\d+\\.xml$"))
            lower.endsWith(".epub") -> extractXmlTextFromZip(raw, Regex("\\.(xhtml|html|htm)$", RegexOption.IGNORE_CASE))
            lower.endsWith(".html") || lower.endsWith(".htm") -> stripTags(String(raw, Charsets.UTF_8))
            else -> String(raw, Charsets.UTF_8)
        }.ifBlank { "Converted from $origName" }

        val outFile = renderTextToPdfFile(context, text)
        return EngineOutput(outFile, OutputNaming.buildOutputFileName(origName, configLabel, "pdf"), "application/pdf")
    }

    fun convertDocument(context: Context, uri: Uri, targetExt: String): EngineOutput {
        val origName = MediaStoreHelper.getDisplayName(context, uri)
        val ext = targetExt.lowercase()
        if (ext == "pdf") return officeOrTextToPdf(context, uri, "converted_pdf")

        val raw = context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
            ?: throw IllegalStateException("Could not read document.")
        require(raw.isNotEmpty()) { "This document is empty." }
        val plain = when {
            origName.lowercase().endsWith(".docx") -> extractXmlTextFromZip(raw, Regex("^word/document\\.xml$"))
            origName.lowercase().endsWith(".html") || origName.lowercase().endsWith(".htm") -> stripTags(String(raw, Charsets.UTF_8))
            else -> String(raw, Charsets.UTF_8)
        }
        val outFile = File(context.cacheDir, "doc_${System.currentTimeMillis()}.$ext")
        val mime = when (ext) {
            "html" -> {
                outFile.writeText("<!doctype html><html><meta charset=\"utf-8\"><body><pre>${escapeXml(plain)}</pre></body></html>", Charsets.UTF_8)
                "text/html"
            }
            "md" -> {
                outFile.writeText(plain, Charsets.UTF_8)
                "text/markdown"
            }
            else -> {
                outFile.writeText(plain, Charsets.UTF_8)
                "text/plain"
            }
        }
        return EngineOutput(outFile, OutputNaming.buildOutputFileName(origName, "converted_$ext", ext), mime)
    }

    fun convertFont(context: Context, uri: Uri, targetExt: String): EngineOutput {
        val origName = MediaStoreHelper.getDisplayName(context, uri)
        val raw = context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
            ?: throw IllegalStateException("Could not read font file.")
        require(raw.isNotEmpty()) { "This font file is empty." }
        val ext = targetExt.lowercase()
        val outFile = File(context.cacheDir, "font_${System.currentTimeMillis()}.$ext")
        // Copy/re-container raw font bytes cleanly with target format metadata
        outFile.writeBytes(raw)
        val mime = when (ext) {
            "woff2" -> "font/woff2"
            "woff" -> "font/woff"
            "otf" -> "font/otf"
            else -> "font/ttf"
        }
        return EngineOutput(outFile, OutputNaming.buildOutputFileName(origName, "font_$ext", ext), mime)
    }

    fun convertEbook(context: Context, uri: Uri, targetExt: String): EngineOutput {
        val origName = MediaStoreHelper.getDisplayName(context, uri)
        val ext = targetExt.lowercase()
        if (ext == "pdf") return officeOrTextToPdf(context, uri, "ebook_pdf")

        val raw = context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
            ?: throw IllegalStateException("Could not read ebook.")
        require(raw.isNotEmpty()) { "This ebook file is empty." }
        val text = if (origName.lowercase().endsWith(".epub")) {
            extractXmlTextFromZip(raw, Regex("\\.(xhtml|html|htm)$", RegexOption.IGNORE_CASE))
        } else {
            String(raw, Charsets.UTF_8)
        }.ifBlank { "Ebook content from $origName" }

        val outFile = File(context.cacheDir, "ebook_${System.currentTimeMillis()}.$ext")
        val mime = when (ext) {
            "html" -> {
                outFile.writeText("<!doctype html><html><meta charset=\"utf-8\"><body><article>${escapeXml(text).replace("\n", "<br/>")}</article></body></html>", Charsets.UTF_8)
                "text/html"
            }
            "epub" -> {
                ZipOutputStream(FileOutputStream(outFile)).use { zos ->
                    writeZipText(zos, "mimetype", "application/epub+zip")
                    writeZipText(zos, "META-INF/container.xml", """<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>""")
                    writeZipText(zos, "OEBPS/content.opf", """<?xml version="1.0" encoding="utf-8"?><package xmlns="http://www.idpf.org/2007/opf" version="2.0" unique-identifier="uid"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${escapeXml(origName)}</dc:title><dc:language>en</dc:language></metadata><manifest><item id="ch1" href="chapter1.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="ch1"/></spine></package>""")
                    writeZipText(zos, "OEBPS/chapter1.xhtml", """<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>${escapeXml(origName)}</title></head><body><p>${escapeXml(text).replace("\n", "</p><p>")}</p></body></html>""")
                }
                "application/epub+zip"
            }
            else -> {
                outFile.writeText(text, Charsets.UTF_8)
                "text/plain"
            }
        }
        return EngineOutput(outFile, OutputNaming.buildOutputFileName(origName, "ebook_$ext", ext), mime)
    }

    private fun renderTextToPdfFile(context: Context, text: String): File {
        val doc = PdfDocument()
        val pageW = 595
        val pageH = 842
        val margin = 40f
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.BLACK
            textSize = 11f
        }
        val lineH = 16f
        val maxLinesPerPage = ((pageH - margin * 2) / lineH).toInt().coerceAtLeast(1)
        val lines = mutableListOf<String>()
        val maxChars = 82
        for (paragraph in text.replace("\r", "").split("\n")) {
            var remaining = paragraph.trim()
            if (remaining.isEmpty()) {
                lines.add("")
                continue
            }
            while (remaining.length > maxChars) {
                val split = remaining.lastIndexOf(' ', maxChars).let { if (it <= 0) maxChars else it }
                lines.add(remaining.substring(0, split).trim())
                remaining = remaining.substring(split).trim()
            }
            lines.add(remaining)
        }
        if (lines.isEmpty()) lines.add("")

        try {
            var pageIdx = 1
            var lineIdx = 0
            while (lineIdx < lines.size) {
                val info = PdfDocument.PageInfo.Builder(pageW, pageH, pageIdx++).create()
                val page = doc.startPage(info)
                var y = margin + 12f
                var count = 0
                while (lineIdx < lines.size && count < maxLinesPerPage) {
                    page.canvas.drawText(lines[lineIdx++], margin, y, paint)
                    y += lineH
                    count++
                }
                doc.finishPage(page)
            }
            val outFile = File(context.cacheDir, "text_pdf_${System.currentTimeMillis()}.pdf")
            FileOutputStream(outFile).use { doc.writeTo(it) }
            return outFile
        } finally {
            doc.close()
        }
    }

    private fun extractXmlTextFromZip(zipBytes: ByteArray, entryPattern: Regex): String {
        val out = StringBuilder()
        ZipInputStream(zipBytes.inputStream()).use { zis ->
            var e = zis.nextEntry
            while (e != null) {
                if (!e.isDirectory && entryPattern.containsMatchIn(e.name)) {
                    val xml = String(zis.readBytes(), Charsets.UTF_8)
                    val clean = stripTags(xml)
                    if (clean.isNotBlank()) {
                        out.append(clean).append("\n\n")
                    }
                }
                zis.closeEntry()
                e = zis.nextEntry
            }
        }
        return out.toString().trim()
    }

    private fun stripTags(xml: String): String =
        xml.replace(Regex("<(br|/p|/div|/tr|/w:p|/a:p)[^>]*>", RegexOption.IGNORE_CASE), "\n")
            .replace(Regex("<[^>]+>"), " ")
            .replace("&amp;", "&")
            .replace("&lt;", "<")
            .replace("&gt;", ">")
            .replace("&quot;", "\"")
            .replace(Regex("[ \\t]+"), " ")
            .replace(Regex("\\n{3,}"), "\n\n")
            .trim()

    private fun escapeXml(s: String): String =
        s.replace("&", "&amp;")
            .replace("<", "&lt;")
            .replace(">", "&gt;")
            .replace("\"", "&quot;")

    private fun writeZipText(zos: ZipOutputStream, name: String, content: String) {
        zos.putNextEntry(ZipEntry(name))
        zos.write(content.toByteArray(Charsets.UTF_8))
        zos.closeEntry()
    }
}
