package com.calmtools.app.engines

import android.content.Context
import android.net.Uri
import com.calmtools.app.core.OutputNaming
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.util.zip.GZIPInputStream
import java.util.zip.GZIPOutputStream
import java.util.zip.ZipEntry
import java.util.zip.ZipInputStream
import java.util.zip.ZipOutputStream

enum class AndroidArchiveFormat(val ext: String, val mime: String, val label: String) {
    ZIP("zip", "application/zip", "ZIP"),
    TAR_GZ("tar.gz", "application/gzip", "TAR.GZ"),
    TAR("tar", "application/x-tar", "TAR")
}

data class ArchiveEntryData(val path: String, val bytes: ByteArray)

object ArchiveEngine {
    fun extractEntries(context: Context, uri: Uri): Pair<String, List<ArchiveEntryData>> {
        val name = MediaStoreHelper.getDisplayName(context, uri)
        val lower = name.lowercase()
        val raw = context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
            ?: throw IllegalStateException("Could not read archive.")
        require(raw.isNotEmpty()) { "This archive file is empty." }

        val entries = when {
            lower.endsWith(".zip") || (raw.size >= 2 && raw[0] == 0x50.toByte() && raw[1] == 0x4B.toByte()) -> {
                val list = mutableListOf<ArchiveEntryData>()
                ZipInputStream(raw.inputStream()).use { zis ->
                    var entry = zis.nextEntry
                    while (entry != null) {
                        if (!entry.isDirectory) {
                            list.add(ArchiveEntryData(entry.name, zis.readBytes()))
                        }
                        zis.closeEntry()
                        entry = zis.nextEntry
                    }
                }
                list
            }
            lower.endsWith(".tar.gz") || lower.endsWith(".tgz") -> {
                val inflated = GZIPInputStream(raw.inputStream()).use { it.readBytes() }
                readTar(inflated)
            }
            lower.endsWith(".tar") -> readTar(raw)
            lower.endsWith(".gz") -> {
                val inflated = GZIPInputStream(raw.inputStream()).use { it.readBytes() }
                val outName = name.replace(Regex("\\.gz$", RegexOption.IGNORE_CASE), "").ifEmpty { "extracted.bin" }
                listOf(ArchiveEntryData(outName, inflated))
            }
            else -> throw IllegalArgumentException("Supported formats: .zip, .tar, .tar.gz, .tgz, .gz")
        }
        return name to entries
    }

    fun extractAllToZip(context: Context, uri: Uri): EngineOutput {
        val (origName, entries) = extractEntries(context, uri)
        require(entries.isNotEmpty()) { "This archive contains no files to extract." }
        val outName = OutputNaming.buildOutputFileName(origName, "extracted_zip", "zip")
        val outFile = File(context.cacheDir, "arc_ext_${System.currentTimeMillis()}.zip")
        writeZip(entries, outFile)
        return EngineOutput(outFile, outName, "application/zip")
    }

    fun packOrRepack(context: Context, uris: List<Uri>, format: AndroidArchiveFormat): EngineOutput {
        require(uris.isNotEmpty()) { "Select at least one file." }
        val firstName = MediaStoreHelper.getDisplayName(context, uris.first())
        val isSingleArchive = uris.size == 1 &&
            Regex("\\.(zip|tar|tar\\.gz|tgz|gz)$", RegexOption.IGNORE_CASE).containsMatchIn(firstName)

        val entries = if (isSingleArchive) {
            extractEntries(context, uris.first()).second
        } else {
            uris.map { u ->
                val n = MediaStoreHelper.getDisplayName(context, u)
                val b = context.contentResolver.openInputStream(u)?.use { it.readBytes() }
                    ?: throw IllegalStateException("Could not read $n")
                ArchiveEntryData(n, b)
            }
        }
        require(entries.isNotEmpty()) { "No files found to package into an archive." }

        val cfg = if (isSingleArchive) format.ext else "bundle_${uris.size}_files_${format.ext}"
        val outName = OutputNaming.buildOutputFileName(firstName, cfg, format.ext)
        val outFile = File(context.cacheDir, "arc_pack_${System.currentTimeMillis()}.${format.ext}")

        when (format) {
            AndroidArchiveFormat.ZIP -> writeZip(entries, outFile)
            AndroidArchiveFormat.TAR -> outFile.writeBytes(createTar(entries))
            AndroidArchiveFormat.TAR_GZ -> {
                GZIPOutputStream(FileOutputStream(outFile)).use { it.write(createTar(entries)) }
            }
        }
        return EngineOutput(outFile, outName, format.mime)
    }

    private fun writeZip(entries: List<ArchiveEntryData>, outFile: File) {
        ZipOutputStream(FileOutputStream(outFile)).use { zos ->
            val used = mutableSetOf<String>()
            for (e in entries) {
                if (!used.add(e.path)) continue
                zos.putNextEntry(ZipEntry(e.path))
                zos.write(e.bytes)
                zos.closeEntry()
            }
        }
    }

    private fun readTar(data: ByteArray): List<ArchiveEntryData> {
        val entries = mutableListOf<ArchiveEntryData>()
        var offset = 0
        while (offset + 512 <= data.size) {
            val header = data.copyOfRange(offset, offset + 512)
            if (header.all { it == 0.toByte() }) break
            val name = String(header, 0, 100, Charsets.UTF_8).substringBefore('\u0000')
            val prefix = String(header, 345, 155, Charsets.UTF_8).substringBefore('\u0000')
            val sizeStr = String(header, 124, 12, Charsets.UTF_8).substringBefore('\u0000').trim()
            val typeFlag = header[156].toInt()
            val size = sizeStr.toIntOrNull(8) ?: 0
            offset += 512
            val isDir = typeFlag == '5'.code || name.endsWith("/")
            val fullName = if (prefix.isNotEmpty()) "$prefix/$name" else name
            val avail = minOf(size, (data.size - offset).coerceAtLeast(0))
            if (!isDir && fullName.isNotEmpty()) {
                entries.add(ArchiveEntryData(fullName, data.copyOfRange(offset, offset + avail)))
            }
            offset += ((size + 511) / 512) * 512
        }
        return entries
    }

    private fun createTar(entries: List<ArchiveEntryData>): ByteArray {
        val out = ByteArrayOutputStream()
        for (e in entries) {
            val clean = e.path.trimStart('/')
            val (name, prefix) = splitTarPath(clean)
            val header = ByteArray(512)
            writeAscii(header, 0, name, 100)
            writeOctal(header, 100, 420, 8) // 0644
            writeOctal(header, 108, 0, 8)
            writeOctal(header, 116, 0, 8)
            writeOctal(header, 124, e.bytes.size, 12)
            writeOctal(header, 136, (System.currentTimeMillis() / 1000L).toInt(), 12)
            for (i in 148 until 156) header[i] = 0x20
            header[156] = '0'.code.toByte()
            writeAscii(header, 257, "ustar\u0000", 6)
            writeAscii(header, 263, "00", 2)
            if (prefix.isNotEmpty()) writeAscii(header, 345, prefix, 155)
            val checksum = header.sumOf { it.toInt() and 0xFF }
            writeAscii(header, 148, checksum.toString(8).padStart(6, '0') + "\u0000 ", 8)
            out.write(header)
            out.write(e.bytes)
            val rem = e.bytes.size % 512
            if (rem != 0) out.write(ByteArray(512 - rem))
        }
        out.write(ByteArray(1024))
        return out.toByteArray()
    }

    private fun splitTarPath(path: String): Pair<String, String> {
        val bytes = path.toByteArray(Charsets.UTF_8)
        if (bytes.size <= 100) return path to ""
        val slash = path.lastIndexOf('/', startIndex = minOf(155, path.length - 1))
        if (slash > 0 && path.length - slash - 1 <= 100) {
            return path.substring(slash + 1) to path.substring(0, slash)
        }
        return path.takeLast(100) to ""
    }

    private fun writeAscii(buf: ByteArray, offset: Int, str: String, maxLen: Int) {
        val b = str.toByteArray(Charsets.UTF_8)
        val n = minOf(b.size, maxLen)
        System.arraycopy(b, 0, buf, offset, n)
    }

    private fun writeOctal(buf: ByteArray, offset: Int, value: Int, len: Int) {
        writeAscii(buf, offset, value.toString(8).padStart(len - 1, '0') + "\u0000", len)
    }
}
