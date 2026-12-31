package com.calmtools.app.engines

import android.app.DownloadManager
import android.content.ActivityNotFoundException
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.DocumentsContract
import android.provider.MediaStore
import android.provider.OpenableColumns
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream

object MediaStoreHelper {
    fun getDisplayName(context: Context, uri: Uri): String =
        context.contentResolver.query(uri, null, null, null, null)?.use { c ->
            val idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
            if (idx >= 0 && c.moveToFirst()) c.getString(idx) else null
        } ?: uri.lastPathSegment?.substringAfterLast('/')?.ifEmpty { null } ?: "file"

    fun copyUriToCache(context: Context, uri: Uri, fallbackName: String = "input.bin"): File {
        val name = getDisplayName(context, uri).ifBlank { fallbackName }
        val safeName = name.replace(Regex("[^a-zA-Z0-9._-]"), "_")
        val outFile = File(context.cacheDir, "ct_${System.currentTimeMillis()}_$safeName")
        context.contentResolver.openInputStream(uri)?.use { input ->
            FileOutputStream(outFile).use { output ->
                input.copyTo(output)
            }
        } ?: throw IllegalStateException("Could not open selected file.")
        return outFile
    }

    /**
     * Saves a generated file into Downloads/CalmTools using Scoped Storage.
     * Returns the saved Uri so the user can share or open it immediately.
     */
    fun saveToDownloads(
        context: Context,
        sourceFile: File,
        displayName: String,
        mimeType: String
    ): Uri {
        val resolver = context.contentResolver
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val values = ContentValues().apply {
                put(MediaStore.MediaColumns.DISPLAY_NAME, displayName)
                put(MediaStore.MediaColumns.MIME_TYPE, mimeType)
                put(
                    MediaStore.MediaColumns.RELATIVE_PATH,
                    "${Environment.DIRECTORY_DOWNLOADS}/CalmTools"
                )
                put(MediaStore.MediaColumns.IS_PENDING, 1)
            }
            val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                ?: throw IllegalStateException("Failed to create Downloads entry.")
            resolver.openOutputStream(uri)?.use { out ->
                FileInputStream(sourceFile).use { inp -> inp.copyTo(out) }
            } ?: throw IllegalStateException("Failed to write output file.")
            values.clear()
            values.put(MediaStore.MediaColumns.IS_PENDING, 0)
            resolver.update(uri, values, null, null)
            return uri
        } else {
            @Suppress("DEPRECATION")
            val dir = File(
                Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                "CalmTools"
            )
            if (!dir.exists()) dir.mkdirs()
            val dest = File(dir, displayName)
            sourceFile.copyTo(dest, overwrite = true)
            return Uri.fromFile(dest)
        }
    }

    fun shareUri(context: Context, uri: Uri, mimeType: String) {
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = mimeType
            putExtra(Intent.EXTRA_STREAM, uri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        context.startActivity(Intent.createChooser(intent, "Share output"))
    }

    fun openFile(context: Context, uri: Uri, mimeType: String) {
        val resolvedMime = mimeType.ifBlank { "*/*" }
        val viewIntent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, resolvedMime)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        try {
            context.startActivity(viewIntent)
        } catch (_: ActivityNotFoundException) {
            try {
                context.startActivity(Intent.createChooser(viewIntent, "Open file"))
            } catch (_: ActivityNotFoundException) {
                // No app available to open this file type.
            }
        }
    }

    fun openDownloadsFolder(context: Context) {
        val folderUri = DocumentsContract.buildDocumentUri(
            "com.android.externalstorage.documents",
            "primary:${Environment.DIRECTORY_DOWNLOADS}/CalmTools"
        )
        val docsIntent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(folderUri, DocumentsContract.Document.MIME_TYPE_DIR)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        try {
            context.startActivity(docsIntent)
            return
        } catch (_: Exception) {
            // Fall through to system Downloads UI.
        }
        try {
            context.startActivity(Intent(DownloadManager.ACTION_VIEW_DOWNLOADS))
            return
        } catch (_: Exception) {
            // Fall through to generic chooser.
        }
        try {
            val fallback = Intent(Intent.ACTION_GET_CONTENT).apply {
                type = "*/*"
                addCategory(Intent.CATEGORY_OPENABLE)
            }
            context.startActivity(Intent.createChooser(fallback, "Open Downloads"))
        } catch (_: Exception) {
            // No file manager available on device.
        }
    }
}
