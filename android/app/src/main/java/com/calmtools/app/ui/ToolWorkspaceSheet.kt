package com.calmtools.app.ui

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.PlaybackParams
import android.media.projection.MediaProjectionManager
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.FolderOpen
import androidx.compose.material.icons.outlined.OpenInNew
import androidx.compose.material.icons.outlined.PlayArrow
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material.icons.outlined.Star
import androidx.compose.material.icons.outlined.StarOutline
import androidx.compose.material.icons.outlined.Stop
import androidx.compose.material3.AssistChip
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RangeSlider
import androidx.compose.material3.Slider
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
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
import androidx.core.content.ContextCompat
import com.calmtools.app.core.OutputNaming
import com.calmtools.app.core.SharedFile
import com.calmtools.app.core.ToolDef
import com.calmtools.app.data.ToolRegistry
import com.calmtools.app.engines.AndroidArchiveFormat
import com.calmtools.app.engines.AndroidImageFormat
import com.calmtools.app.engines.ArchiveEngine
import com.calmtools.app.engines.AudioEngine
import com.calmtools.app.engines.CaptureEngine
import com.calmtools.app.engines.DocFontEbookEngine
import com.calmtools.app.engines.EngineOutput
import com.calmtools.app.engines.ImageEngine
import com.calmtools.app.engines.Media3VideoEngine
import com.calmtools.app.engines.MediaMeta
import com.calmtools.app.engines.MediaMetaHelper
import com.calmtools.app.engines.MediaStoreHelper
import com.calmtools.app.engines.PdfCryptoEngine
import com.calmtools.app.engines.PdfEngine
import com.calmtools.app.engines.ScreenCaptureService
import com.calmtools.app.engines.VideoEngine
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.Locale

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ToolWorkspaceSheet(
    tool: ToolDef,
    stagedFiles: List<SharedFile>,
    isFavorite: Boolean,
    onToggleFavorite: () -> Unit,
    onPickFiles: () -> Unit,
    onHandoff: (ToolDef, SharedFile) -> Unit,
    onDismiss: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val isNoFileTool = tool.id in setOf("text-to-speech", "voice-recorder", "video-recorder", "screen-recorder")
    val isAudioPreviewTool = tool.id in setOf(
        "audio-trim", "audio-volume", "audio-speed", "audio-pitch", "audio-eq", "audio-reverse",
        "audio-converter", "audio-join"
    )
    val isMultiFileTool = tool.id in setOf("pdf-merge", "merge-videos", "add-audio-video")
    val isPdfTool = tool.id.startsWith("pdf-")

    var imageFormat by remember { mutableStateOf(AndroidImageFormat.WEBP) }
    var imageQuality by remember { mutableFloatStateOf(88f) }
    var imageScale by remember { mutableFloatStateOf(100f) }
    var archiveFormat by remember { mutableStateOf(AndroidArchiveFormat.ZIP) }
    var volGain by remember { mutableFloatStateOf(150f) }
    var normalizeVol by remember { mutableStateOf(false) }
    var trimStart by remember(tool.id, stagedFiles) { mutableFloatStateOf(0f) }
    var trimEnd by remember(tool.id, stagedFiles) { mutableFloatStateOf(1f) }
    var rotateDeg by remember { mutableFloatStateOf(90f) }
    var crossfade by remember { mutableFloatStateOf(0.5f) }
    var speedRate by remember { mutableFloatStateOf(1.25f) }
    var pitchSt by remember { mutableFloatStateOf(2f) }
    var bassDb by remember { mutableFloatStateOf(4f) }
    var midDb by remember { mutableFloatStateOf(0f) }
    var trebleDb by remember { mutableFloatStateOf(2f) }
    var audioTargetExt by remember { mutableStateOf("m4a") }
    var docTargetExt by remember { mutableStateOf("pdf") }
    var fontTargetExt by remember { mutableStateOf("woff") }
    var ebookTargetExt by remember { mutableStateOf("pdf") }
    var pdfCompressQuality by remember { mutableFloatStateOf(55f) }
    var pdfPassword by remember { mutableStateOf("") }
    var loopCount by remember { mutableFloatStateOf(2f) }
    var muteVideo by remember { mutableStateOf(true) }
    var cropPreset by remember { mutableStateOf("square") }
    var flipHorizontal by remember { mutableStateOf(true) }
    var resizeHeight by remember { mutableStateOf(720) }
    var logoCorner by remember { mutableStateOf("bottom_right") }
    var overlayCaption by remember { mutableStateOf("CalmTools") }
    var ttsText by remember { mutableStateOf("Hello from CalmTools offline studio.") }
    var ttsRate by remember { mutableFloatStateOf(1.0f) }
    var recordSec by remember { mutableFloatStateOf(5f) }
    var autoTrimSilence by remember { mutableStateOf(true) }

    // Real file metadata (duration, page count, dimensions)
    var mediaMeta by remember(tool.id, stagedFiles) { mutableStateOf<MediaMeta?>(null) }
    var metaLoading by remember(tool.id, stagedFiles) { mutableStateOf(false) }

    // Live audio preview state (MediaPlayer)
    var mediaPlayer by remember { mutableStateOf<MediaPlayer?>(null) }
    var isPreviewPlaying by remember { mutableStateOf(false) }
    var previewError by remember(tool.id, stagedFiles) { mutableStateOf<String?>(null) }

    fun stopPreview() {
        val mp = mediaPlayer
        mediaPlayer = null
        isPreviewPlaying = false
        if (mp != null) {
            runCatching {
                if (mp.isPlaying) mp.stop()
            }
            runCatching { mp.release() }
        }
    }

    DisposableEffect(stagedFiles, tool.id) {
        onDispose {
            stopPreview()
        }
    }

    LaunchedEffect(stagedFiles, tool.id) {
        val first = stagedFiles.firstOrNull()
        if (first == null || isNoFileTool) {
            mediaMeta = null
            metaLoading = false
            trimStart = 0f
            trimEnd = 1f
            return@LaunchedEffect
        }
        metaLoading = true
        val inspected = withContext(Dispatchers.IO) {
            runCatching {
                MediaMetaHelper.inspect(
                    context = context,
                    uri = Uri.parse(first.uriString),
                    mimeType = first.mimeType,
                    fileName = first.displayName
                )
            }.getOrNull()
        }
        mediaMeta = inspected
        val dur = inspected?.durationSec?.takeIf { it > 0f }
        if (dur != null) {
            trimStart = 0f
            trimEnd = dur
        } else {
            trimStart = 0f
            trimEnd = 1f
        }
        metaLoading = false
    }

    val actualDuration = mediaMeta?.durationSec?.takeIf { it > 0f }
    val maxDur = (actualDuration ?: 1f).coerceAtLeast(0.01f)
    val safeTrimStart = trimStart.coerceIn(0f, maxDur)
    val safeTrimEnd = trimEnd.coerceIn(safeTrimStart, maxDur)

    // Auto-stop audio-trim preview at trimEnd
    LaunchedEffect(isPreviewPlaying, tool.id, safeTrimEnd) {
        if (!isPreviewPlaying || tool.id != "audio-trim") return@LaunchedEffect
        val endMs = (safeTrimEnd * 1000f).toInt()
        while (isPreviewPlaying) {
            val mp = mediaPlayer ?: break
            val pos = runCatching { if (mp.isPlaying) mp.currentPosition else -1 }.getOrDefault(-1)
            if (pos >= endMs && endMs > 0) {
                stopPreview()
                break
            }
            delay(80L)
        }
    }

    // Stop preview cleanly when non-live audio parameters change while playing
    LaunchedEffect(safeTrimStart, pitchSt, bassDb, midDb, trebleDb, audioTargetExt) {
        if (!isPreviewPlaying) return@LaunchedEffect
        if (tool.id in setOf("audio-trim", "audio-pitch", "audio-eq", "audio-converter")) {
            stopPreview()
        }
    }

    // Apply live volume/speed changes while previewing
    LaunchedEffect(isPreviewPlaying, tool.id, volGain, normalizeVol) {
        if (!isPreviewPlaying || tool.id != "audio-volume") return@LaunchedEffect
        val mp = mediaPlayer ?: return@LaunchedEffect
        val gain = if (normalizeVol) 1f else (volGain / 100f).coerceIn(0f, 1f)
        runCatching { mp.setVolume(gain, gain) }
    }

    LaunchedEffect(isPreviewPlaying, tool.id, speedRate) {
        if (!isPreviewPlaying || tool.id != "audio-speed") return@LaunchedEffect
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            val mp = mediaPlayer ?: return@LaunchedEffect
            runCatching {
                val params: PlaybackParams = mp.playbackParams
                params.speed = speedRate.coerceIn(0.5f, 2.5f)
                mp.playbackParams = params
            }
        }
    }

    fun toggleAudioPreview() {
        if (isPreviewPlaying) {
            stopPreview()
            return
        }
        val first = stagedFiles.firstOrNull() ?: return
        stopPreview()
        previewError = null
        val mp = MediaPlayer()
        mediaPlayer = mp
        runCatching {
            mp.setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                    .build()
            )
            mp.setDataSource(context, Uri.parse(first.uriString))
            mp.setOnPreparedListener { player ->
                if (mediaPlayer !== player) {
                    runCatching { player.release() }
                    return@setOnPreparedListener
                }
                if (tool.id == "audio-trim" && actualDuration != null) {
                    runCatching { player.seekTo((safeTrimStart * 1000f).toInt()) }
                }
                if (tool.id == "audio-volume") {
                    val gain = if (normalizeVol) 1f else (volGain / 100f).coerceIn(0f, 1f)
                    runCatching { player.setVolume(gain, gain) }
                }
                if (tool.id == "audio-speed" && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    runCatching {
                        val params: PlaybackParams = player.playbackParams
                        params.speed = speedRate.coerceIn(0.5f, 2.5f)
                        player.playbackParams = params
                    }
                }
                runCatching {
                    player.start()
                    isPreviewPlaying = true
                }.onFailure {
                    previewError = "Could not start audio preview."
                    stopPreview()
                }
            }
            mp.setOnCompletionListener { stopPreview() }
            mp.setOnErrorListener { _, _, _ ->
                previewError = "Could not preview this audio file."
                stopPreview()
                true
            }
            mp.prepareAsync()
        }.onFailure {
            previewError = it.message ?: "Could not preview this audio file."
            stopPreview()
        }
    }

    var working by remember(tool.id, stagedFiles) { mutableStateOf(false) }
    var errorMsg by remember(tool.id, stagedFiles) { mutableStateOf<String?>(null) }
    var infoMsg by remember(tool.id, stagedFiles) { mutableStateOf<String?>(null) }
    var savedUri by remember(tool.id, stagedFiles) { mutableStateOf<Uri?>(null) }
    var savedName by remember(tool.id, stagedFiles) { mutableStateOf<String?>(null) }
    var savedMime by remember(tool.id, stagedFiles) { mutableStateOf<String?>(null) }

    val nextActionTools = remember(tool.handoffIds) {
        tool.handoffIds.mapNotNull { ToolRegistry.get(it) }
    }

    val metaSummary = remember(mediaMeta) {
        val m = mediaMeta ?: return@remember null
        buildList {
            m.durationSec?.takeIf { it > 0f }?.let { add(MediaMetaHelper.formatSeconds(it)) }
            m.pageCount?.takeIf { it > 0 }?.let { add("$it ${if (it == 1) "page" else "pages"}") }
            if (m.width != null && m.height != null && m.width > 0 && m.height > 0) {
                add("${m.width} × ${m.height}")
            }
        }.takeIf { it.isNotEmpty() }?.joinToString(" · ")
    }

    val sampleSource = when (tool.id) {
        "text-to-speech" -> "speech.txt"
        "voice-recorder" -> "recording.wav"
        "video-recorder" -> "camera.mp4"
        "screen-recorder" -> "screen.mp4"
        else -> stagedFiles.firstOrNull()?.displayName ?: "sample.${tool.acceptedExts.firstOrNull() ?: "bin"}"
    }
    val (previewConfig, previewExt) = when (tool.id) {
        "image-converter" -> {
            val q = imageQuality.toInt()
            val sc = imageScale.toInt()
            val qTag = if (imageFormat == AndroidImageFormat.PNG || imageFormat == AndroidImageFormat.BMP) "" else "q$q"
            if (stagedFiles.size > 1) {
                listOf("batch_${stagedFiles.size}", imageFormat.ext, qTag, "${sc}pct")
                    .filter { it.isNotEmpty() }.joinToString("_") to "zip"
            } else {
                listOf(imageFormat.ext, qTag, "${sc}pct")
                    .filter { it.isNotEmpty() }.joinToString("_") to imageFormat.ext
            }
        }
        "archive-extractor" -> "extracted_zip" to "zip"
        "archive-converter" -> {
            val firstName = stagedFiles.firstOrNull()?.displayName ?: ""
            val isSingleArchive = stagedFiles.size == 1 &&
                Regex("\\.(zip|tar|tar\\.gz|tgz|gz)$", RegexOption.IGNORE_CASE).containsMatchIn(firstName)
            val cfg = if (isSingleArchive) archiveFormat.ext else "bundle_${stagedFiles.size.coerceAtLeast(1)}_files_${archiveFormat.ext}"
            cfg to archiveFormat.ext
        }
        "audio-converter" -> "to_$audioTargetExt" to audioTargetExt
        "video-converter" -> "mp4_remuxed" to "mp4"
        "document-converter" -> (if (docTargetExt == "pdf") "converted_pdf" else "converted_$docTargetExt") to docTargetExt
        "font-converter" -> "font_$fontTargetExt" to fontTargetExt
        "ebook-converter" -> (if (ebookTargetExt == "pdf") "ebook_pdf" else "ebook_$ebookTargetExt") to ebookTargetExt
        "audio-trim", "video-trim" -> {
            val sLabel = if (maxDur < 10f) String.format(Locale.US, "%.1fs", safeTrimStart) else "${safeTrimStart.toInt()}s"
            val eLabel = if (maxDur < 10f) String.format(Locale.US, "%.1fs", safeTrimEnd) else "${safeTrimEnd.toInt()}s"
            "trim_${sLabel}_to_${eLabel}" to tool.outputExt
        }
        "audio-volume" -> (if (normalizeVol) "normalized" else "volume_${volGain.toInt()}pct") to tool.outputExt
        "audio-speed", "video-speed" -> "speed_${String.format(Locale.US, "%.2f", speedRate)}x" to tool.outputExt
        "audio-pitch" -> "pitch_${if (pitchSt >= 0) "plus" else "minus"}${kotlin.math.abs(pitchSt.toInt())}st" to tool.outputExt
        "audio-eq" -> "eq_b${bassDb.toInt()}_m${midDb.toInt()}_t${trebleDb.toInt()}" to tool.outputExt
        "audio-reverse" -> "reversed" to tool.outputExt
        "audio-join" -> "joined_xfade_${String.format(Locale.US, "%.1f", crossfade)}s" to tool.outputExt
        "pdf-to-jpg" -> if (mediaMeta?.pageCount == 1) ("page_1_jpg" to "jpg") else ("pages_jpg" to "zip")
        "pdf-to-png" -> if (mediaMeta?.pageCount == 1) ("page_1_png" to "png") else ("pages_png" to "zip")
        "jpg-to-pdf" -> "jpg_to_pdf_${stagedFiles.size.coerceAtLeast(1)}_pages" to "pdf"
        "png-to-pdf" -> "png_to_pdf_${stagedFiles.size.coerceAtLeast(1)}_pages" to "pdf"
        "pdf-merge" -> "merged_${stagedFiles.size.coerceAtLeast(2)}_pdfs" to "pdf"
        "pdf-rotate" -> "rotated_${rotateDeg.toInt()}deg" to "pdf"
        "pdf-split" -> (mediaMeta?.pageCount?.let { "split_all_${it}_pages" } ?: "split_all_pages") to "zip"
        "pdf-compress" -> "compressed_q${pdfCompressQuality.toInt().coerceIn(20, 95)}" to "pdf"
        "pdf-page-numbers" -> "numbered" to "pdf"
        "pdf-protect" -> "protected" to "pdf"
        "pdf-unlock" -> "unlocked" to "pdf"
        "pdf-to-html" -> "pdf_to_html" to "html"
        "pdf-to-word" -> "pdf_to_docx" to "docx"
        "pdf-to-excel" -> "pdf_to_xlsx" to "xlsx"
        "word-to-pdf" -> "docx_to_pdf" to "pdf"
        "excel-to-pdf" -> "xlsx_to_pdf" to "pdf"
        "ppt-to-pdf" -> "pptx_to_pdf" to "pdf"
        "merge-videos" -> "merged_${stagedFiles.size.coerceAtLeast(2)}_videos" to tool.outputExt
        "rotate-video" -> "rotated_${rotateDeg.toInt()}deg" to tool.outputExt
        "loop-video" -> "loop_${loopCount.toInt()}x" to tool.outputExt
        "video-volume" -> (if (muteVideo) "muted" else "audio_kept") to tool.outputExt
        "crop-video" -> "crop_$cropPreset" to tool.outputExt
        "flip-video" -> (if (flipHorizontal) "flip_h" else "flip_v") to tool.outputExt
        "video-resize" -> "resize_${resizeHeight}p" to tool.outputExt
        "remove-logo" -> "delogo_$logoCorner" to tool.outputExt
        "add-text-video" -> "text_overlay" to tool.outputExt
        "video-editor" -> "edit_${safeTrimStart.toInt()}s_${safeTrimEnd.toInt()}s_${resizeHeight}p" to tool.outputExt
        "text-to-speech" -> "tts_${String.format(Locale.US, "%.1f", ttsRate)}x" to tool.outputExt
        "voice-recorder" -> "rec_${recordSec.toInt()}s${if (autoTrimSilence) "_trimmed" else "_raw"}" to tool.outputExt
        else -> tool.defaultConfig to tool.outputExt
    }
    val outputPreview = OutputNaming.buildOutputFileName(
        sourceFileName = sampleSource,
        targetConfig = previewConfig,
        newExtension = previewExt
    )

    val audioPermLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) {
            working = true
            errorMsg = null
            scope.launch {
                try {
                    val output = withContext(Dispatchers.IO) {
                        CaptureEngine.recordVoiceToWav(context, recordSec.toInt(), autoTrimSilence)
                    }
                    val uri = withContext(Dispatchers.IO) {
                        MediaStoreHelper.saveToDownloads(context, output.file, output.displayName, output.mimeType)
                    }
                    savedUri = uri
                    savedName = output.displayName
                    savedMime = output.mimeType
                } catch (t: Throwable) {
                    errorMsg = t.message ?: "Recording failed."
                } finally {
                    working = false
                }
            }
        } else {
            errorMsg = "Microphone permission is required for Voice Recorder."
        }
    }

    val screenProjLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (result.resultCode == android.app.Activity.RESULT_OK && result.data != null) {
            val svc = Intent(context, ScreenCaptureService::class.java)
            ContextCompat.startForegroundService(context, svc)
            infoMsg = "Screen capture permission granted and service started. Stop it from the notification shade when finished."
        } else {
            errorMsg = "Screen recording permission was cancelled."
        }
    }

    val cameraVideoLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val uri = result.data?.data
        if (result.resultCode == android.app.Activity.RESULT_OK && uri != null) {
            savedUri = uri
            savedName = MediaStoreHelper.getDisplayName(context, uri)
            savedMime = "video/mp4"
        }
    }

    fun runTool() {
        stopPreview()
        errorMsg = null
        infoMsg = null
        savedUri = null
        savedName = null
        savedMime = null

        when (tool.id) {
            "voice-recorder" -> {
                val hasMic = ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) ==
                    PackageManager.PERMISSION_GRANTED
                if (hasMic) {
                    working = true
                    scope.launch {
                        try {
                            val output = withContext(Dispatchers.IO) {
                                CaptureEngine.recordVoiceToWav(context, recordSec.toInt(), autoTrimSilence)
                            }
                            val uri = withContext(Dispatchers.IO) {
                                MediaStoreHelper.saveToDownloads(context, output.file, output.displayName, output.mimeType)
                            }
                            savedUri = uri
                            savedName = output.displayName
                            savedMime = output.mimeType
                        } catch (t: Throwable) {
                            errorMsg = t.message ?: "Recording failed."
                        } finally {
                            working = false
                        }
                    }
                } else {
                    audioPermLauncher.launch(Manifest.permission.RECORD_AUDIO)
                }
                return
            }
            "video-recorder" -> {
                cameraVideoLauncher.launch(Intent(MediaStore.ACTION_VIDEO_CAPTURE))
                return
            }
            "screen-recorder" -> {
                val mgr = context.getSystemService(MediaProjectionManager::class.java)
                screenProjLauncher.launch(mgr.createScreenCaptureIntent())
                return
            }
        }

        val uris = stagedFiles.map { Uri.parse(it.uriString) }
        if (!isNoFileTool && uris.isEmpty()) {
            errorMsg = "Please choose at least one file first."
            return
        }
        if (tool.id == "pdf-merge" && uris.size < 2) {
            errorMsg = "Please select at least 2 PDF files to merge."
            return
        }
        if (tool.id == "merge-videos" && uris.size < 2) {
            errorMsg = "Please select at least 2 videos to merge."
            return
        }
        if (tool.id == "add-audio-video" && uris.size < 2) {
            errorMsg = "Pick 2 files: the video first, then the audio track."
            return
        }
        working = true

        scope.launch {
            try {
                val output: EngineOutput = when (tool.id) {
                    // Media3 Video Effects (10)
                    "crop-video" -> Media3VideoEngine.crop(context, uris.first(), cropPreset)
                    "flip-video" -> Media3VideoEngine.flip(context, uris.first(), flipHorizontal)
                    "video-resize" -> Media3VideoEngine.resize(context, uris.first(), resizeHeight)
                    "video-speed" -> Media3VideoEngine.speed(context, uris.first(), speedRate)
                    "stabilize-video" -> Media3VideoEngine.stabilize(context, uris.first())
                    "add-text-video" -> Media3VideoEngine.addText(context, uris.first(), overlayCaption)
                    "add-image-video" -> Media3VideoEngine.addImageOverlay(context, uris.first(), uris.getOrNull(1))
                    "remove-logo" -> Media3VideoEngine.removeLogoMask(context, uris.first(), logoCorner)
                    "video-editor" -> Media3VideoEngine.editCombined(context, uris.first(), safeTrimStart, safeTrimEnd, resizeHeight, overlayCaption)
                    "add-audio-video" -> {
                        val audioUri = uris.getOrNull(1)
                            ?: throw IllegalArgumentException("Pick 2 files: the video first, then the audio track.")
                        Media3VideoEngine.addAudioTrack(context, uris.first(), audioUri)
                    }
                    "text-to-speech" -> CaptureEngine.synthesizeSpeechToWav(context, ttsText, ttsRate)

                    else -> withContext(Dispatchers.IO) {
                        when (tool.id) {
                            // Converters (8/8)
                            "image-converter" -> ImageEngine.convertImages(context, uris, imageFormat, imageQuality.toInt(), imageScale.toInt())
                            "archive-extractor" -> ArchiveEngine.extractAllToZip(context, uris.first())
                            "archive-converter" -> ArchiveEngine.packOrRepack(context, uris, archiveFormat)
                            "audio-converter" -> AudioEngine.convertFormat(context, uris.first(), audioTargetExt)
                            "video-converter" -> VideoEngine.muteOrRemux(context, uris.first(), includeAudio = true, configLabel = "mp4_remuxed")
                            "document-converter" -> DocFontEbookEngine.convertDocument(context, uris.first(), docTargetExt)
                            "font-converter" -> DocFontEbookEngine.convertFont(context, uris.first(), fontTargetExt)
                            "ebook-converter" -> DocFontEbookEngine.convertEbook(context, uris.first(), ebookTargetExt)

                            // Audio DSP (7/8)
                            "audio-trim" -> AudioEngine.trim(context, uris.first(), safeTrimStart, safeTrimEnd)
                            "audio-volume" -> AudioEngine.adjustVolume(context, uris.first(), volGain.toInt(), normalizeVol)
                            "audio-speed" -> AudioEngine.changeSpeed(context, uris.first(), speedRate)
                            "audio-pitch" -> AudioEngine.changePitch(context, uris.first(), pitchSt)
                            "audio-eq" -> AudioEngine.applyEq(context, uris.first(), bassDb, midDb, trebleDb)
                            "audio-reverse" -> AudioEngine.reverse(context, uris.first())
                            "audio-join" -> AudioEngine.join(context, uris, crossfade)

                            // PDF & Office (17/17)
                            "pdf-to-jpg" -> PdfEngine.renderToImages(context, uris.first(), asPng = false)
                            "pdf-to-png" -> PdfEngine.renderToImages(context, uris.first(), asPng = true)
                            "jpg-to-pdf" -> PdfEngine.imagesToPdf(context, uris, "jpg")
                            "png-to-pdf" -> PdfEngine.imagesToPdf(context, uris, "png")
                            "pdf-merge" -> PdfEngine.mergePdfs(context, uris)
                            "pdf-rotate" -> PdfEngine.rotatePdf(context, uris.first(), rotateDeg)
                            "pdf-split" -> PdfEngine.splitAllPagesToZip(context, uris.first())
                            "pdf-compress" -> DocFontEbookEngine.compressPdf(context, uris.first(), pdfCompressQuality.toInt())
                            "pdf-page-numbers" -> DocFontEbookEngine.addPageNumbers(context, uris.first())
                            "pdf-protect" -> PdfCryptoEngine.protectPdf(context, uris.first(), pdfPassword)
                            "pdf-unlock" -> PdfCryptoEngine.unlockPdf(context, uris.first(), pdfPassword)
                            "pdf-to-html" -> DocFontEbookEngine.pdfToHtml(context, uris.first())
                            "pdf-to-word" -> DocFontEbookEngine.pdfToWord(context, uris.first())
                            "pdf-to-excel" -> DocFontEbookEngine.pdfToExcel(context, uris.first())
                            "word-to-pdf" -> DocFontEbookEngine.officeOrTextToPdf(context, uris.first(), "docx_to_pdf")
                            "excel-to-pdf" -> DocFontEbookEngine.officeOrTextToPdf(context, uris.first(), "xlsx_to_pdf")
                            "ppt-to-pdf" -> DocFontEbookEngine.officeOrTextToPdf(context, uris.first(), "pptx_to_pdf")

                            // Lossless Video Remux (5)
                            "video-trim" -> VideoEngine.trim(context, uris.first(), safeTrimStart, safeTrimEnd)
                            "merge-videos" -> VideoEngine.merge(context, uris)
                            "rotate-video" -> VideoEngine.rotate(context, uris.first(), rotateDeg.toInt())
                            "loop-video" -> VideoEngine.loop(context, uris.first(), loopCount.toInt())
                            "video-volume" -> VideoEngine.muteOrRemux(
                                context,
                                uris.first(),
                                includeAudio = !muteVideo,
                                configLabel = if (muteVideo) "muted" else "audio_kept"
                            )
                            else -> throw IllegalStateException("Unsupported tool: ${tool.id}")
                        }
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
        onDismissRequest = {
            stopPreview()
            onDismiss()
        },
        sheetState = sheetState,
        containerColor = MaterialTheme.colorScheme.surface
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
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
                when (tool.id) {
                    "text-to-speech" -> {
                        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text("1 · SOURCE TEXT", style = MaterialTheme.typography.labelSmall, fontFamily = FontFamily.Monospace, color = MaterialTheme.colorScheme.primary)
                            OutlinedTextField(
                                value = ttsText,
                                onValueChange = { ttsText = it },
                                placeholder = { Text("Type text to speak offline...") },
                                minLines = 3,
                                modifier = Modifier.fillMaxWidth()
                            )
                        }
                    }
                    "voice-recorder", "video-recorder", "screen-recorder" -> {
                        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text("1 · CAPTURE SOURCE", style = MaterialTheme.typography.labelSmall, fontFamily = FontFamily.Monospace, color = MaterialTheme.colorScheme.primary)
                            Text(
                                text = when (tool.id) {
                                    "voice-recorder" -> "Device microphone (saves WAV locally)"
                                    "video-recorder" -> "Device camera (opens native recorder)"
                                    else -> "Android screen capture (MediaProjection)"
                                },
                                style = MaterialTheme.typography.bodySmall
                            )
                        }
                    }
                    else -> {
                        Row(
                            modifier = Modifier.padding(12.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text("1 · SOURCE", style = MaterialTheme.typography.labelSmall, fontFamily = FontFamily.Monospace, color = MaterialTheme.colorScheme.primary)
                                Text(
                                    text = if (stagedFiles.isEmpty()) "No file chosen yet"
                                    else "${stagedFiles.first().displayName}${if (stagedFiles.size > 1) " (+${stagedFiles.size - 1})" else ""}",
                                    style = MaterialTheme.typography.bodySmall
                                )
                                if (metaLoading) {
                                    Text(
                                        text = "Inspecting file...",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                } else if (metaSummary != null) {
                                    Text(
                                        text = metaSummary,
                                        style = MaterialTheme.typography.labelSmall,
                                        fontFamily = FontFamily.Monospace,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                            }
                            OutlinedButton(onClick = onPickFiles, shape = RoundedCornerShape(10.dp)) {
                                Text(if (stagedFiles.isEmpty()) "Pick" else "Change")
                            }
                        }
                    }
                }
            }

            // 2 · Adjust
            Surface(
                shape = RoundedCornerShape(14.dp),
                color = MaterialTheme.colorScheme.background,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            "2 · ADJUST",
                            style = MaterialTheme.typography.labelSmall,
                            fontFamily = FontFamily.Monospace,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        if (isAudioPreviewTool && stagedFiles.isNotEmpty()) {
                            OutlinedButton(
                                onClick = { toggleAudioPreview() },
                                shape = RoundedCornerShape(10.dp),
                                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                                modifier = Modifier.height(32.dp)
                            ) {
                                Icon(
                                    imageVector = if (isPreviewPlaying) Icons.Outlined.Stop else Icons.Outlined.PlayArrow,
                                    contentDescription = null,
                                    modifier = Modifier.size(16.dp)
                                )
                                Spacer(Modifier.width(4.dp))
                                Text(
                                    text = if (isPreviewPlaying) "Stop"
                                    else if (tool.id == "audio-trim") "Play selection"
                                    else if (tool.id == "audio-join") "Preview first"
                                    else "Preview",
                                    style = MaterialTheme.typography.labelSmall
                                )
                            }
                        }
                    }

                    previewError?.let { pErr ->
                        Text(
                            text = pErr,
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.error
                        )
                    }

                    when (tool.id) {
                        "image-converter" -> {
                            if (mediaMeta?.width != null && mediaMeta?.height != null) {
                                Text(
                                    "Original dimensions: ${mediaMeta!!.width} × ${mediaMeta!!.height} px",
                                    style = MaterialTheme.typography.bodySmall,
                                    fontFamily = FontFamily.Monospace,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                AndroidImageFormat.entries.forEach { fmt ->
                                    FilterChip(selected = imageFormat == fmt, onClick = { imageFormat = fmt }, label = { Text(fmt.label) })
                                }
                            }
                            if (imageFormat == AndroidImageFormat.WEBP || imageFormat == AndroidImageFormat.JPG) {
                                Text("Quality: ${imageQuality.toInt()}%", style = MaterialTheme.typography.bodySmall)
                                Slider(value = imageQuality, onValueChange = { imageQuality = it }, valueRange = 15f..100f)
                            }
                            Text("Scale: ${imageScale.toInt()}%", style = MaterialTheme.typography.bodySmall)
                            Slider(value = imageScale, onValueChange = { imageScale = it }, valueRange = 20f..200f)
                        }
                        "archive-converter" -> Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            AndroidArchiveFormat.entries.forEach { fmt ->
                                FilterChip(selected = archiveFormat == fmt, onClick = { archiveFormat = fmt }, label = { Text(fmt.label) })
                            }
                        }
                        "audio-converter" -> {
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                listOf("m4a", "wav", "aac").forEach { ext ->
                                    FilterChip(selected = audioTargetExt == ext, onClick = { audioTargetExt = ext }, label = { Text(ext.uppercase()) })
                                }
                            }
                            if (stagedFiles.isNotEmpty()) {
                                Text(
                                    "Preview plays original source; format conversion applies on export.",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }
                        "document-converter" -> Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            listOf("pdf", "txt", "html", "md").forEach { ext ->
                                FilterChip(selected = docTargetExt == ext, onClick = { docTargetExt = ext }, label = { Text(ext.uppercase()) })
                            }
                        }
                        "font-converter" -> Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            listOf("woff", "woff2", "ttf", "otf").forEach { ext ->
                                FilterChip(selected = fontTargetExt == ext, onClick = { fontTargetExt = ext }, label = { Text(ext.uppercase()) })
                            }
                        }
                        "ebook-converter" -> Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            listOf("pdf", "epub", "html", "txt").forEach { ext ->
                                FilterChip(selected = ebookTargetExt == ext, onClick = { ebookTargetExt = ext }, label = { Text(ext.uppercase()) })
                            }
                        }
                        "audio-trim", "video-trim" -> {
                            TrimRangeControls(
                                actualDuration = actualDuration,
                                metaLoading = metaLoading,
                                hasFile = stagedFiles.isNotEmpty(),
                                safeStart = safeTrimStart,
                                safeEnd = safeTrimEnd,
                                isAudio = tool.id == "audio-trim",
                                onRangeChange = { s, e ->
                                    trimStart = s
                                    trimEnd = e
                                }
                            )
                        }
                        "audio-volume" -> {
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                FilterChip(selected = !normalizeVol, onClick = { normalizeVol = false }, label = { Text("Gain %") })
                                FilterChip(selected = normalizeVol, onClick = { normalizeVol = true }, label = { Text("Normalize") })
                            }
                            if (!normalizeVol) {
                                Text("Gain: ${volGain.toInt()}%", style = MaterialTheme.typography.bodySmall)
                                Slider(value = volGain, onValueChange = { volGain = it }, valueRange = 0f..350f)
                                if (volGain > 100f) {
                                    Text(
                                        "Live preview is capped at 100%; full ${volGain.toInt()}% gain applies on export.",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                            }
                        }
                        "audio-speed", "video-speed" -> {
                            Text("Speed: ${String.format(Locale.US, "%.2f", speedRate)}x", style = MaterialTheme.typography.bodySmall)
                            Slider(value = speedRate, onValueChange = { speedRate = it }, valueRange = 0.5f..2.5f)
                        }
                        "audio-pitch" -> {
                            Text("Pitch shift: ${if (pitchSt >= 0) "+" else ""}${pitchSt.toInt()} semitones", style = MaterialTheme.typography.bodySmall)
                            Slider(value = pitchSt, onValueChange = { pitchSt = it }, valueRange = -12f..12f)
                            Text(
                                "Preview plays original audio; pitch shift applies on export.",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        "audio-eq" -> {
                            Text("Bass: ${bassDb.toInt()} dB", style = MaterialTheme.typography.bodySmall)
                            Slider(value = bassDb, onValueChange = { bassDb = it }, valueRange = -12f..12f)
                            Text("Mid: ${midDb.toInt()} dB", style = MaterialTheme.typography.bodySmall)
                            Slider(value = midDb, onValueChange = { midDb = it }, valueRange = -12f..12f)
                            Text("Treble: ${trebleDb.toInt()} dB", style = MaterialTheme.typography.bodySmall)
                            Slider(value = trebleDb, onValueChange = { trebleDb = it }, valueRange = -12f..12f)
                            Text(
                                "Preview plays original audio; EQ curve applies on export.",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        "audio-reverse" -> {
                            Text(
                                "Reverses all audio samples offline. Preview plays original source; reversal applies on export.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        "audio-join" -> {
                            Text("Crossfade: ${String.format(Locale.US, "%.1f", crossfade)}s", style = MaterialTheme.typography.bodySmall)
                            Slider(value = crossfade, onValueChange = { crossfade = it }, valueRange = 0f..4f)
                        }
                        "pdf-rotate", "rotate-video" -> {
                            if (isPdfTool && mediaMeta?.pageCount != null) {
                                Text(
                                    "${mediaMeta!!.pageCount} ${if (mediaMeta!!.pageCount == 1) "page" else "pages"} detected",
                                    style = MaterialTheme.typography.bodySmall,
                                    fontFamily = FontFamily.Monospace,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                listOf(90f, 180f, 270f).forEach { deg ->
                                    FilterChip(selected = rotateDeg == deg, onClick = { rotateDeg = deg }, label = { Text("${deg.toInt()}°") })
                                }
                            }
                        }
                        "pdf-compress" -> {
                            if (mediaMeta?.pageCount != null) {
                                Text(
                                    "${mediaMeta!!.pageCount} ${if (mediaMeta!!.pageCount == 1) "page" else "pages"} detected",
                                    style = MaterialTheme.typography.bodySmall,
                                    fontFamily = FontFamily.Monospace,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                            Text("JPEG Quality: ${pdfCompressQuality.toInt()}%", style = MaterialTheme.typography.bodySmall)
                            Slider(value = pdfCompressQuality, onValueChange = { pdfCompressQuality = it }, valueRange = 25f..90f)
                        }
                        "pdf-protect", "pdf-unlock" -> {
                            if (mediaMeta?.pageCount != null) {
                                Text(
                                    "${mediaMeta!!.pageCount} ${if (mediaMeta!!.pageCount == 1) "page" else "pages"} detected",
                                    style = MaterialTheme.typography.bodySmall,
                                    fontFamily = FontFamily.Monospace,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                            OutlinedTextField(
                                value = pdfPassword,
                                onValueChange = { pdfPassword = it },
                                label = { Text(if (tool.id == "pdf-protect") "Set PDF password" else "PDF password (if encrypted)") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth()
                            )
                        }
                        "loop-video" -> {
                            Text("Repeat: ${loopCount.toInt()}x", style = MaterialTheme.typography.bodySmall)
                            Slider(value = loopCount, onValueChange = { loopCount = it }, valueRange = 2f..8f)
                        }
                        "video-volume" -> Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            FilterChip(selected = muteVideo, onClick = { muteVideo = true }, label = { Text("Mute audio") })
                            FilterChip(selected = !muteVideo, onClick = { muteVideo = false }, label = { Text("Keep audio") })
                        }
                        "crop-video" -> Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            listOf("square" to "1:1", "vertical" to "9:16", "wide" to "16:9").forEach { (id, lbl) ->
                                FilterChip(selected = cropPreset == id, onClick = { cropPreset = id }, label = { Text(lbl) })
                            }
                        }
                        "flip-video" -> Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            FilterChip(selected = flipHorizontal, onClick = { flipHorizontal = true }, label = { Text("Horizontal") })
                            FilterChip(selected = !flipHorizontal, onClick = { flipHorizontal = false }, label = { Text("Vertical") })
                        }
                        "video-resize" -> Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            listOf(480, 720, 1080).forEach { h ->
                                FilterChip(selected = resizeHeight == h, onClick = { resizeHeight = h }, label = { Text("${h}p") })
                            }
                        }
                        "remove-logo" -> Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            listOf("top_left" to "TL", "top_right" to "TR", "bottom_left" to "BL", "bottom_right" to "BR").forEach { (id, lbl) ->
                                FilterChip(selected = logoCorner == id, onClick = { logoCorner = id }, label = { Text(lbl) })
                            }
                        }
                        "add-text-video" -> OutlinedTextField(
                            value = overlayCaption,
                            onValueChange = { overlayCaption = it },
                            label = { Text("Overlay caption") },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth()
                        )
                        "video-editor" -> {
                            TrimRangeControls(
                                actualDuration = actualDuration,
                                metaLoading = metaLoading,
                                hasFile = stagedFiles.isNotEmpty(),
                                safeStart = safeTrimStart,
                                safeEnd = safeTrimEnd,
                                isAudio = false,
                                onRangeChange = { s, e ->
                                    trimStart = s
                                    trimEnd = e
                                }
                            )
                            Text("Output resolution: ${resizeHeight}p", style = MaterialTheme.typography.bodySmall)
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                listOf(480, 720, 1080).forEach { h ->
                                    FilterChip(selected = resizeHeight == h, onClick = { resizeHeight = h }, label = { Text("${h}p") })
                                }
                            }
                            OutlinedTextField(
                                value = overlayCaption,
                                onValueChange = { overlayCaption = it },
                                label = { Text("Caption (optional)") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth()
                            )
                        }
                        "text-to-speech" -> {
                            Text("Speech rate: ${String.format(Locale.US, "%.1f", ttsRate)}x", style = MaterialTheme.typography.bodySmall)
                            Slider(value = ttsRate, onValueChange = { ttsRate = it }, valueRange = 0.5f..2.0f)
                        }
                        "voice-recorder" -> {
                            Text("Duration: ${recordSec.toInt()}s", style = MaterialTheme.typography.bodySmall)
                            Slider(value = recordSec, onValueChange = { recordSec = it }, valueRange = 2f..60f)
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                FilterChip(selected = autoTrimSilence, onClick = { autoTrimSilence = true }, label = { Text("Auto-trim silence") })
                                FilterChip(selected = !autoTrimSilence, onClick = { autoTrimSilence = false }, label = { Text("Keep raw") })
                            }
                        }
                        "pdf-merge", "merge-videos" -> {
                            val noun = if (tool.id == "pdf-merge") "PDF files" else "videos"
                            if (stagedFiles.size < 2) {
                                Text(
                                    "Select at least 2 $noun to merge (${stagedFiles.size}/2 chosen).",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.error
                                )
                            } else {
                                Text(
                                    "${stagedFiles.size} $noun ready to merge in the selected order.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }
                        "add-audio-video" -> {
                            Text(
                                "Pick 2 files: pick the video first, then the audio track.",
                                style = MaterialTheme.typography.bodySmall,
                                color = if (stagedFiles.size < 2) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            if (stagedFiles.size < 2) {
                                Text(
                                    "Currently staged: ${stagedFiles.size}/2 files.",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }
                        else -> {
                            if (isPdfTool && mediaMeta?.pageCount != null) {
                                Text(
                                    "${mediaMeta!!.pageCount} ${if (mediaMeta!!.pageCount == 1) "page" else "pages"} ready to process offline.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            } else {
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

            infoMsg?.let { msg ->
                Surface(shape = RoundedCornerShape(12.dp), color = MaterialTheme.colorScheme.primaryContainer, modifier = Modifier.fillMaxWidth()) {
                    Text(msg, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onPrimaryContainer, modifier = Modifier.padding(10.dp))
                }
            }

            errorMsg?.let { err ->
                Surface(shape = RoundedCornerShape(12.dp), color = MaterialTheme.colorScheme.errorContainer, modifier = Modifier.fillMaxWidth()) {
                    Text(err, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onErrorContainer, modifier = Modifier.padding(10.dp))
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
                    Text("3 · EXPORT", style = MaterialTheme.typography.labelSmall, fontFamily = FontFamily.Monospace, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Spacer(Modifier.height(2.dp))
                    Text(text = savedName ?: outputPreview, style = MaterialTheme.typography.bodySmall, fontFamily = FontFamily.Monospace)
                }
            }

            if (savedUri != null && savedMime != null) {
                // Multi-action completion bar (default: Open file)
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Button(
                        onClick = { MediaStoreHelper.openFile(context, savedUri!!, savedMime!!) },
                        modifier = Modifier.weight(1f).height(50.dp),
                        shape = RoundedCornerShape(14.dp)
                    ) {
                        Icon(Icons.Outlined.OpenInNew, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Open file")
                    }
                    OutlinedButton(
                        onClick = { MediaStoreHelper.openDownloadsFolder(context) },
                        modifier = Modifier.height(50.dp),
                        shape = RoundedCornerShape(14.dp),
                        contentPadding = PaddingValues(horizontal = 12.dp)
                    ) {
                        Icon(Icons.Outlined.FolderOpen, contentDescription = "Open folder", modifier = Modifier.size(18.dp))
                    }
                    OutlinedButton(
                        onClick = { MediaStoreHelper.shareUri(context, savedUri!!, savedMime!!) },
                        modifier = Modifier.height(50.dp),
                        shape = RoundedCornerShape(14.dp),
                        contentPadding = PaddingValues(horizontal = 12.dp)
                    ) {
                        Icon(Icons.Outlined.Share, contentDescription = "Share", modifier = Modifier.size(18.dp))
                    }
                }

                // Next Actions (handoff)
                if (nextActionTools.isNotEmpty() && savedName != null) {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(
                            "NEXT ACTIONS",
                            style = MaterialTheme.typography.labelSmall,
                            fontFamily = FontFamily.Monospace,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            nextActionTools.forEach { nextTool ->
                                AssistChip(
                                    onClick = {
                                        stopPreview()
                                        onHandoff(
                                            nextTool,
                                            SharedFile(
                                                displayName = savedName!!,
                                                mimeType = savedMime!!,
                                                uriString = savedUri!!.toString()
                                            )
                                        )
                                    },
                                    label = { Text(nextTool.title) }
                                )
                            }
                        }
                    }
                }
            } else {
                val needsMoreFiles = isMultiFileTool && stagedFiles.size < 2
                Button(
                    onClick = {
                        if (!isNoFileTool && (stagedFiles.isEmpty() || needsMoreFiles)) onPickFiles()
                        else runTool()
                    },
                    enabled = !working,
                    modifier = Modifier.fillMaxWidth().height(50.dp),
                    shape = RoundedCornerShape(14.dp)
                ) {
                    if (working) {
                        CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp, color = MaterialTheme.colorScheme.onPrimary)
                        Spacer(Modifier.width(8.dp))
                        Text(if (tool.id == "voice-recorder") "Recording..." else "Processing offline...")
                    } else if (!isNoFileTool && stagedFiles.isEmpty()) {
                        Text(
                            when (tool.id) {
                                "pdf-merge" -> "Choose 2+ PDFs"
                                "merge-videos" -> "Choose 2+ videos"
                                "add-audio-video" -> "Choose video + audio"
                                else -> "Choose file"
                            }
                        )
                    } else if (needsMoreFiles) {
                        Text(
                            when (tool.id) {
                                "pdf-merge" -> "Pick at least 2 PDFs (1 chosen)"
                                "merge-videos" -> "Pick at least 2 videos (1 chosen)"
                                "add-audio-video" -> "Pick video first, then audio (1/2)"
                                else -> "Choose more files"
                            }
                        )
                    } else {
                        Text(
                            when (tool.id) {
                                "voice-recorder" -> "Record & Save WAV"
                                "video-recorder" -> "Open Camera Recorder"
                                "screen-recorder" -> "Start Screen Capture"
                                else -> "Run & Save to Downloads"
                            }
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun TrimRangeControls(
    actualDuration: Float?,
    metaLoading: Boolean,
    hasFile: Boolean,
    safeStart: Float,
    safeEnd: Float,
    isAudio: Boolean,
    onRangeChange: (Float, Float) -> Unit
) {
    val maxDur = (actualDuration ?: 1f).coerceAtLeast(0.01f)
    val clampedStart = safeStart.coerceIn(0f, maxDur)
    val clampedEnd = safeEnd.coerceIn(clampedStart, maxDur)
    val clipLen = (clampedEnd - clampedStart).coerceAtLeast(0f)

    if (hasFile && !metaLoading && actualDuration == null) {
        Text(
            "Could not read duration from this file. Please pick a valid media file.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.error
        )
    } else if (!hasFile) {
        Text(
            "Pick a file to load its real duration and trim range.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
    } else if (metaLoading) {
        Text(
            "Reading duration...",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
    }

    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(
            text = "${MediaMetaHelper.formatSeconds(clampedStart)} – ${MediaMetaHelper.formatSeconds(clampedEnd)}",
            style = MaterialTheme.typography.bodySmall,
            fontFamily = FontFamily.Monospace
        )
        Text(
            text = "${MediaMetaHelper.formatSeconds(clipLen)} clip",
            style = MaterialTheme.typography.labelSmall,
            fontFamily = FontFamily.Monospace,
            color = MaterialTheme.colorScheme.primary
        )
    }

    val minGap = if (maxDur > 0.2f) 0.1f else 0.01f
    val canSlide = actualDuration != null && actualDuration > minGap
    RangeSlider(
        value = clampedStart..clampedEnd,
        onValueChange = { range ->
            val s = range.start.coerceIn(0f, maxDur)
            val e = range.endInclusive.coerceIn(s, maxDur)
            if (e - s >= minGap || maxDur <= minGap) {
                onRangeChange(s, e)
            } else if (s != clampedStart) {
                onRangeChange((e - minGap).coerceAtLeast(0f), e)
            } else {
                onRangeChange(s, (s + minGap).coerceAtMost(maxDur))
            }
        },
        valueRange = 0f..maxDur,
        enabled = canSlide
    )

    if (actualDuration != null) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            FilterChip(
                selected = clampedStart <= 0.05f && clampedEnd >= actualDuration - 0.05f,
                onClick = { onRangeChange(0f, actualDuration) },
                label = { Text("Full") }
            )
            if (actualDuration > 30f) {
                val first30 = minOf(actualDuration, 30f)
                FilterChip(
                    selected = clampedStart <= 0.05f && kotlin.math.abs(clampedEnd - first30) < 0.15f,
                    onClick = { onRangeChange(0f, first30) },
                    label = { Text("First 30s") }
                )
            }
            if (actualDuration > 0.4f) {
                val half = (actualDuration / 2f).coerceAtLeast(minGap).coerceAtMost(actualDuration)
                FilterChip(
                    selected = clampedStart <= 0.05f && kotlin.math.abs(clampedEnd - half) < 0.15f && actualDuration > 1f,
                    onClick = { onRangeChange(0f, half) },
                    label = { Text("Half") }
                )
            }
            if (isAudio && actualDuration > 30f) {
                val ringtone = minOf(actualDuration, 30f)
                FilterChip(
                    selected = clampedStart <= 0.05f && kotlin.math.abs(clampedEnd - ringtone) < 0.15f,
                    onClick = { onRangeChange(0f, ringtone) },
                    label = { Text("Ringtone 30s") }
                )
            }
        }
    }
}
