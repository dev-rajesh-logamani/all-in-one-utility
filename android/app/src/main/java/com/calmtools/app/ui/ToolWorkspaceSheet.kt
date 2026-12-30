package com.calmtools.app.ui

import android.net.Uri
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material.icons.outlined.Star
import androidx.compose.material.icons.outlined.StarOutline
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Slider
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.calmtools.app.core.OutputNaming
import com.calmtools.app.core.SharedFile
import com.calmtools.app.core.ToolDef
import com.calmtools.app.engines.AndroidArchiveFormat
import com.calmtools.app.engines.AndroidImageFormat
import com.calmtools.app.engines.ArchiveEngine
import com.calmtools.app.engines.AudioEngine
import com.calmtools.app.engines.EngineOutput
import com.calmtools.app.engines.ImageEngine
import com.calmtools.app.engines.MediaStoreHelper
import com.calmtools.app.engines.PdfEngine
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ToolWorkspaceSheet(
    tool: ToolDef,
    stagedFiles: List<SharedFile>,
    isFavorite: Boolean,
    onToggleFavorite: () -> Unit,
    onPickFiles: () -> Unit,
    onDismiss: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)

    var imageFormat by remember { mutableStateOf(AndroidImageFormat.WEBP) }
    var imageQuality by remember { mutableFloatStateOf(88f) }
    var imageScale by remember { mutableFloatStateOf(100f) }
    var archiveFormat by remember { mutableStateOf(AndroidArchiveFormat.ZIP) }
    var volGain by remember { mutableFloatStateOf(150f) }
    var normalizeVol by remember { mutableStateOf(false) }
    var trimStart by remember { mutableFloatStateOf(0f) }
    var trimEnd by remember { mutableFloatStateOf(40f) }
    var rotateDeg by remember { mutableFloatStateOf(90f) }
    var crossfade by remember { mutableFloatStateOf(0.5f) }

    var working by remember { mutableStateOf(false) }
    var errorMsg by remember { mutableStateOf<String?>(null) }
    var savedUri by remember { mutableStateOf<Uri?>(null) }
    var savedName by remember { mutableStateOf<String?>(null) }
    var savedMime by remember { mutableStateOf<String?>(null) }

    val sampleSource = stagedFiles.firstOrNull()?.displayName ?: "sample.${tool.acceptedExts.firstOrNull() ?: "bin"}"
    val outputPreview = OutputNaming.buildOutputFileName(
        sourceFileName = sampleSource,
        targetConfig = tool.defaultConfig,
        newExtension = tool.outputExt
    )

    fun runTool() {
        val uris = stagedFiles.map { Uri.parse(it.uriString) }
        if (uris.isEmpty()) {
            errorMsg = "Please choose at least one file first."
            return
        }
        working = true
        errorMsg = null
        savedUri = null

        scope.launch {
            try {
                val output: EngineOutput = withContext(Dispatchers.IO) {
                    when (tool.id) {
                        "image-converter" -> ImageEngine.convertImages(
                            context = context,
                            uris = uris,
                            format = imageFormat,
                            quality = imageQuality.toInt(),
                            scalePercent = imageScale.toInt()
                        )
                        "archive-extractor" -> ArchiveEngine.extractAllToZip(context, uris.first())
                        "archive-converter" -> ArchiveEngine.packOrRepack(context, uris, archiveFormat)
                        "audio-trim" -> AudioEngine.trim(context, uris.first(), trimStart, trimEnd)
                        "audio-volume" -> AudioEngine.adjustVolume(context, uris.first(), volGain.toInt(), normalizeVol)
                        "audio-reverse" -> AudioEngine.reverse(context, uris.first())
                        "audio-join" -> AudioEngine.join(context, uris, crossfade)
                        "pdf-to-jpg" -> PdfEngine.renderToImages(context, uris.first(), asPng = false)
                        "pdf-to-png" -> PdfEngine.renderToImages(context, uris.first(), asPng = true)
                        "jpg-to-pdf" -> PdfEngine.imagesToPdf(context, uris, "jpg")
                        "png-to-pdf" -> PdfEngine.imagesToPdf(context, uris, "png")
                        "pdf-merge" -> PdfEngine.mergePdfs(context, uris)
                        "pdf-rotate" -> PdfEngine.rotatePdf(context, uris.first(), rotateDeg)
                        "pdf-split" -> PdfEngine.splitAllPagesToZip(context, uris.first())
                        else -> throw IllegalStateException("${tool.title} native engine is queued for the next Android milestone.")
                    }
                }
                val uri = withContext(Dispatchers.IO) {
                    MediaStoreHelper.saveToDownloads(context, output.file, output.displayName, output.mimeType)
                }
                savedUri = uri
                savedName = output.displayName
                savedMime = output.mimeType
            } catch (t: Throwable) {
                errorMsg = t.message ?: "Operation failed."
            } finally {
                working = false
            }
        }
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = MaterialTheme.colorScheme.surface
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 20.dp)
                .padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(tool.title, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                    Text(
                        tool.shortDesc,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
                IconButton(onClick = onToggleFavorite) {
                    Icon(
                        imageVector = if (isFavorite) Icons.Outlined.Star else Icons.Outlined.StarOutline,
                        contentDescription = "Favorite",
                        tint = if (isFavorite) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }

            // 1 · Source
            Surface(
                shape = RoundedCornerShape(14.dp),
                color = MaterialTheme.colorScheme.background,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier.padding(12.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            "1 · SOURCE",
                            style = MaterialTheme.typography.labelSmall,
                            fontFamily = FontFamily.Monospace,
                            color = MaterialTheme.colorScheme.primary
                        )
                        Text(
                            text = if (stagedFiles.isEmpty()) "No file chosen yet"
                            else "${stagedFiles.first().displayName}${if (stagedFiles.size > 1) " (+${stagedFiles.size - 1})" else ""}",
                            style = MaterialTheme.typography.bodySmall
                        )
                    }
                    OutlinedButton(onClick = onPickFiles, shape = RoundedCornerShape(10.dp)) {
                        Text(if (stagedFiles.isEmpty()) "Pick" else "Change")
                    }
                }
            }

            // 2 · Adjust
            if (tool.implemented) {
                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = MaterialTheme.colorScheme.background,
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Text(
                            "2 · ADJUST",
                            style = MaterialTheme.typography.labelSmall,
                            fontFamily = FontFamily.Monospace,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )

                        when (tool.id) {
                            "image-converter" -> {
                                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                    AndroidImageFormat.entries.forEach { fmt ->
                                        FilterChip(
                                            selected = imageFormat == fmt,
                                            onClick = { imageFormat = fmt },
                                            label = { Text(fmt.label) }
                                        )
                                    }
                                }
                                if (imageFormat == AndroidImageFormat.WEBP || imageFormat == AndroidImageFormat.JPG) {
                                    Text("Quality: ${imageQuality.toInt()}%", style = MaterialTheme.typography.bodySmall)
                                    Slider(value = imageQuality, onValueChange = { imageQuality = it }, valueRange = 15f..100f)
                                }
                                Text("Scale: ${imageScale.toInt()}%", style = MaterialTheme.typography.bodySmall)
                                Slider(value = imageScale, onValueChange = { imageScale = it }, valueRange = 20f..200f)
                            }
                            "archive-converter" -> {
                                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                    AndroidArchiveFormat.entries.forEach { fmt ->
                                        FilterChip(
                                            selected = archiveFormat == fmt,
                                            onClick = { archiveFormat = fmt },
                                            label = { Text(fmt.label) }
                                        )
                                    }
                                }
                            }
                            "audio-trim" -> {
                                Text("Start: ${trimStart.toInt()}s  •  End: ${trimEnd.toInt()}s", style = MaterialTheme.typography.bodySmall)
                                Slider(value = trimStart, onValueChange = { trimStart = minOf(it, trimEnd - 1f) }, valueRange = 0f..180f)
                                Slider(value = trimEnd, onValueChange = { trimEnd = maxOf(it, trimStart + 1f) }, valueRange = 1f..300f)
                            }
                            "audio-volume" -> {
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    FilterChip(selected = !normalizeVol, onClick = { normalizeVol = false }, label = { Text("Gain %") })
                                    FilterChip(selected = normalizeVol, onClick = { normalizeVol = true }, label = { Text("Normalize") })
                                }
                                if (!normalizeVol) {
                                    Text("Gain: ${volGain.toInt()}%", style = MaterialTheme.typography.bodySmall)
                                    Slider(value = volGain, onValueChange = { volGain = it }, valueRange = 0f..350f)
                                }
                            }
                            "audio-join" -> {
                                Text("Crossfade: ${String.format("%.1f", crossfade)}s", style = MaterialTheme.typography.bodySmall)
                                Slider(value = crossfade, onValueChange = { crossfade = it }, valueRange = 0f..4f)
                            }
                            "pdf-rotate" -> {
                                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                    listOf(90f, 180f, 270f).forEach { deg ->
                                        FilterChip(
                                            selected = rotateDeg == deg,
                                            onClick = { rotateDeg = deg },
                                            label = { Text("${deg.toInt()}°") }
                                        )
                                    }
                                }
                            }
                            else -> {
                                Text(
                                    "Ready to run offline on device.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }
                    }
                }
            }

            errorMsg?.let { err ->
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = MaterialTheme.colorScheme.errorContainer,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = err,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onErrorContainer,
                        modifier = Modifier.padding(10.dp)
                    )
                }
            }

            // 3 · Export
            Surface(
                shape = RoundedCornerShape(14.dp),
                color = MaterialTheme.colorScheme.background,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(12.dp)) {
                    Text(
                        "3 · EXPORT",
                        style = MaterialTheme.typography.labelSmall,
                        fontFamily = FontFamily.Monospace,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Spacer(Modifier.height(2.dp))
                    Text(
                        text = savedName ?: outputPreview,
                        style = MaterialTheme.typography.bodySmall,
                        fontFamily = FontFamily.Monospace
                    )
                }
            }

            if (savedUri != null && savedMime != null) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Button(
                        onClick = { MediaStoreHelper.shareUri(context, savedUri!!, savedMime!!) },
                        modifier = Modifier
                            .weight(1f)
                            .height(50.dp),
                        shape = RoundedCornerShape(14.dp)
                    ) {
                        Icon(Icons.Outlined.Share, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Saved · Share")
                    }
                }
            } else {
                Button(
                    onClick = {
                        if (stagedFiles.isEmpty()) onPickFiles()
                        else if (tool.implemented) runTool()
                    },
                    enabled = !working && (stagedFiles.isEmpty() || tool.implemented),
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(50.dp),
                    shape = RoundedCornerShape(14.dp)
                ) {
                    if (working) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(18.dp),
                            strokeWidth = 2.dp,
                            color = MaterialTheme.colorScheme.onPrimary
                        )
                        Spacer(Modifier.width(8.dp))
                        Text("Processing offline...")
                    } else if (stagedFiles.isEmpty()) {
                        Text("Choose file")
                    } else if (tool.implemented) {
                        Text("Run & Save to Downloads")
                    } else {
                        Text("Queued · Phase ${tool.phase}")
                    }
                }
            }
        }
    }
}
