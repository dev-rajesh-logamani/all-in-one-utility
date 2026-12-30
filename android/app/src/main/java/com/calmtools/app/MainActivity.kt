package com.calmtools.app

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.OpenableColumns
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.calmtools.app.core.SharedFile
import com.calmtools.app.core.ThemeMode
import com.calmtools.app.ui.CalmToolsApp
import com.calmtools.app.ui.theme.CalmToolsTheme

class MainActivity : ComponentActivity() {
    private var incomingFiles by mutableStateOf<List<SharedFile>>(emptyList())

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        incomingFiles = extractSharedFiles(intent)

        setContent {
            var themeMode by mutableStateOf(ThemeMode.SYSTEM)
            CalmToolsTheme(themeMode = themeMode) {
                CalmToolsApp(
                    incomingFiles = incomingFiles,
                    themeMode = themeMode,
                    onThemeChange = { themeMode = it },
                    onClearIncoming = { incomingFiles = emptyList() }
                )
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        incomingFiles = extractSharedFiles(intent)
    }

    private fun extractSharedFiles(intent: Intent?): List<SharedFile> {
        if (intent == null) return emptyList()
        val uris: List<Uri> = when (intent.action) {
            Intent.ACTION_SEND -> listOfNotNull(getParcelableUri(intent, Intent.EXTRA_STREAM))
            Intent.ACTION_SEND_MULTIPLE -> getParcelableUriList(intent, Intent.EXTRA_STREAM)
            else -> emptyList()
        }
        return uris.map { uri ->
            val name = contentResolver.query(uri, null, null, null, null)?.use { c ->
                val idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                if (idx >= 0 && c.moveToFirst()) c.getString(idx) else null
            } ?: uri.lastPathSegment.orEmpty().ifEmpty { "shared_file" }
            val mime = contentResolver.getType(uri) ?: intent.type ?: "application/octet-stream"
            SharedFile(displayName = name, mimeType = mime, uriString = uri.toString())
        }
    }

    private fun getParcelableUri(intent: Intent, key: String): Uri? =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            intent.getParcelableExtra(key, Uri::class.java)
        } else {
            @Suppress("DEPRECATION")
            intent.getParcelableExtra(key)
        }

    private fun getParcelableUriList(intent: Intent, key: String): List<Uri> =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            intent.getParcelableArrayListExtra(key, Uri::class.java).orEmpty()
        } else {
            @Suppress("DEPRECATION")
            intent.getParcelableArrayListExtra<Uri>(key).orEmpty()
        }
}
