package com.calmtools.app.data

import com.calmtools.app.core.ActionMatrixRow
import com.calmtools.app.core.SharedFile
import com.calmtools.app.core.ToolCategory
import com.calmtools.app.core.ToolDef

/**
 * Complete 51-tool catalog mirroring `web/src/registry/tools.ts`.
 * All 51 tools are live offline on Android (SDK + Media3 Transformer + PdfBox-Android).
 */
object ToolRegistry {
    val allTools: List<ToolDef> = listOf(
        // VIDEO (18 / 18 live)
        ToolDef("video-editor", "Video Editor", "Trim, resize & caption clips via Media3", ToolCategory.VIDEO, "MP4", "mp4", "edited_1080p", listOf("mp4", "mov", "webm", "mkv", "avi"), listOf("video/", "audio/", "image/"), 4, implemented = true, handoffIds = listOf("video-trim", "video-converter", "video-volume")),
        ToolDef("screen-recorder", "Screen Recorder", "Capture screen locally via MediaProjection", ToolCategory.VIDEO, "MP4", "mp4", "screen_capture", emptyList(), emptyList(), 3, implemented = true, handoffIds = listOf("video-trim", "video-converter", "video-resize")),
        ToolDef("text-to-speech", "Text to Speech", "Generate voiceovers using offline TTS", ToolCategory.VIDEO, "WAV", "wav", "tts_voice", emptyList(), emptyList(), 3, implemented = true, keywords = listOf("tts", "speech", "voice"), handoffIds = listOf("audio-trim", "audio-speed", "audio-volume", "audio-eq")),
        ToolDef("merge-videos", "Merge Videos", "Combine multiple clips into one video", ToolCategory.VIDEO, "MP4", "mp4", "merged", listOf("mp4", "mov", "webm", "mkv", "avi"), listOf("video/"), 3, implemented = true, handoffIds = listOf("video-trim", "video-converter", "video-resize")),
        ToolDef("video-trim", "Trim Video", "Cut, shorten clips losslessly", ToolCategory.VIDEO, "MP4", "mp4", "trimmed", listOf("mp4", "mov", "webm", "mkv", "avi"), listOf("video/"), 3, implemented = true, handoffIds = listOf("video-speed", "crop-video", "rotate-video", "video-volume", "video-converter", "merge-videos")),
        ToolDef("add-audio-video", "Add Audio to Video", "Layer music or voiceover on a clip", ToolCategory.VIDEO, "MP4", "mp4", "with_audio", listOf("mp4", "mov", "webm", "mp3", "wav", "m4a"), listOf("video/", "audio/"), 3, implemented = true, handoffIds = listOf("video-trim", "video-volume", "video-converter")),
        ToolDef("add-image-video", "Add Image to Video", "Overlay a logo, sticker or watermark", ToolCategory.VIDEO, "MP4", "mp4", "with_overlay", listOf("mp4", "mov", "webm", "png", "jpg", "webp"), listOf("video/", "image/"), 3, implemented = true, handoffIds = listOf("video-trim", "video-resize", "video-converter")),
        ToolDef("add-text-video", "Add Text to Video", "Place styled titles and captions", ToolCategory.VIDEO, "MP4", "mp4", "captioned", listOf("mp4", "mov", "webm", "mkv"), listOf("video/"), 3, implemented = true, handoffIds = listOf("video-trim", "video-converter")),
        ToolDef("remove-logo", "Remove Logo from Video", "Mask unwanted corner watermarks", ToolCategory.VIDEO, "MP4", "mp4", "delogo", listOf("mp4", "mov", "webm", "mkv"), listOf("video/"), 4, implemented = true, handoffIds = listOf("video-trim", "video-converter")),
        ToolDef("crop-video", "Crop Video", "Reframe to 16:9, 9:16 or 1:1", ToolCategory.VIDEO, "MP4", "mp4", "cropped", listOf("mp4", "mov", "webm", "mkv"), listOf("video/"), 3, implemented = true, handoffIds = listOf("video-resize", "video-trim", "video-converter")),
        ToolDef("rotate-video", "Rotate Video", "Turn footage 90°, 180° or 270°", ToolCategory.VIDEO, "MP4", "mp4", "rotated_90deg", listOf("mp4", "mov", "webm", "mkv"), listOf("video/"), 3, implemented = true, handoffIds = listOf("flip-video", "crop-video", "video-trim")),
        ToolDef("flip-video", "Flip Video", "Mirror horizontally or vertically", ToolCategory.VIDEO, "MP4", "mp4", "flipped_h", listOf("mp4", "mov", "webm", "mkv"), listOf("video/"), 3, implemented = true, handoffIds = listOf("rotate-video", "video-trim", "crop-video")),
        ToolDef("video-resize", "Resize Video", "Scale resolution to 1080p, 720p or 480p", ToolCategory.VIDEO, "MP4", "mp4", "resized_720p", listOf("mp4", "mov", "webm", "mkv"), listOf("video/"), 3, implemented = true, handoffIds = listOf("video-converter", "crop-video", "video-trim")),
        ToolDef("loop-video", "Loop Video", "Repeat a clip N times smoothly", ToolCategory.VIDEO, "MP4", "mp4", "loop_2x", listOf("mp4", "mov", "webm", "mkv"), listOf("video/"), 3, implemented = true, handoffIds = listOf("video-speed", "video-converter", "video-trim")),
        ToolDef("video-volume", "Change Video Volume", "Mute or preserve video audio track", ToolCategory.VIDEO, "MP4", "mp4", "muted", listOf("mp4", "mov", "webm", "mkv"), listOf("video/"), 3, implemented = true, handoffIds = listOf("video-trim", "video-speed", "video-converter")),
        ToolDef("video-speed", "Change Video Speed", "Slow motion or fast-forward clips", ToolCategory.VIDEO, "MP4", "mp4", "speed_1_50x", listOf("mp4", "mov", "webm", "mkv"), listOf("video/"), 3, implemented = true, handoffIds = listOf("video-trim", "video-volume", "video-converter")),
        ToolDef("stabilize-video", "Stabilize Video", "Smooth shaky handheld footage", ToolCategory.VIDEO, "MP4", "mp4", "stabilized", listOf("mp4", "mov", "webm", "mkv"), listOf("video/"), 4, implemented = true, handoffIds = listOf("crop-video", "video-trim", "video-converter")),
        ToolDef("video-recorder", "Video Recorder", "Record camera video straight to device", ToolCategory.VIDEO, "MP4", "mp4", "camera_rec", emptyList(), emptyList(), 3, implemented = true, handoffIds = listOf("video-trim", "flip-video", "video-converter")),

        // AUDIO (8 / 8 live)
        ToolDef("audio-trim", "Trim Audio", "Cut clips with fades & ringtone preset", ToolCategory.AUDIO, "WAV", "wav", "trim_0s_to_40s", listOf("mp3", "wav", "m4a", "ogg", "flac", "aac", "webm", "mp4"), listOf("audio/", "video/"), 1, implemented = true, keywords = listOf("cut", "ringtone", "slice"), handoffIds = listOf("audio-volume", "audio-speed", "audio-pitch", "audio-eq", "audio-reverse", "audio-converter", "audio-join")),
        ToolDef("audio-volume", "Change Volume", "Boost, lower or normalize loudness", ToolCategory.AUDIO, "WAV", "wav", "vol_normalized", listOf("mp3", "wav", "m4a", "ogg", "flac", "aac", "webm"), listOf("audio/", "video/"), 1, implemented = true, keywords = listOf("loud", "gain", "boost"), handoffIds = listOf("audio-trim", "audio-eq", "audio-speed", "audio-converter")),
        ToolDef("audio-speed", "Change Speed", "Speed up or slow down audio playback", ToolCategory.AUDIO, "WAV", "wav", "speed_1_50x", listOf("mp3", "wav", "m4a", "ogg", "flac", "aac", "webm"), listOf("audio/", "video/"), 1, implemented = true, keywords = listOf("tempo", "fast", "slow"), handoffIds = listOf("audio-pitch", "audio-trim", "audio-volume", "audio-converter")),
        ToolDef("audio-pitch", "Change Pitch", "Shift key up or down by semitones", ToolCategory.AUDIO, "WAV", "wav", "pitch_plus_2st", listOf("mp3", "wav", "m4a", "ogg", "flac", "aac", "webm"), listOf("audio/", "video/"), 1, implemented = true, keywords = listOf("key", "transpose"), handoffIds = listOf("audio-eq", "audio-trim", "audio-speed", "audio-converter")),
        ToolDef("audio-eq", "Equalizer", "Shape frequencies with 3-band EQ", ToolCategory.AUDIO, "WAV", "wav", "eq_bass_boost", listOf("mp3", "wav", "m4a", "ogg", "flac", "aac", "webm"), listOf("audio/", "video/"), 1, implemented = true, keywords = listOf("bass", "treble", "eq"), handoffIds = listOf("audio-volume", "audio-trim", "audio-join", "audio-converter")),
        ToolDef("audio-reverse", "Reverse Audio", "Play any sound or track backwards", ToolCategory.AUDIO, "WAV", "wav", "reversed", listOf("mp3", "wav", "m4a", "ogg", "flac", "aac", "webm"), listOf("audio/", "video/"), 1, implemented = true, keywords = listOf("backwards", "flip"), handoffIds = listOf("audio-trim", "audio-speed", "audio-volume", "audio-converter")),
        ToolDef("voice-recorder", "Voice Recorder", "Record mic with auto silence trim", ToolCategory.AUDIO, "WAV", "wav", "mic_auto_trim", emptyList(), emptyList(), 1, implemented = true, keywords = listOf("mic", "record", "memo"), handoffIds = listOf("audio-trim", "audio-volume", "audio-eq", "audio-speed", "audio-converter")),
        ToolDef("audio-join", "Audio Joiner", "Merge tracks with optional crossfade", ToolCategory.AUDIO, "WAV", "wav", "joined_tracks", listOf("mp3", "wav", "m4a", "ogg", "flac", "aac", "webm"), listOf("audio/"), 1, implemented = true, keywords = listOf("merge", "combine", "crossfade"), handoffIds = listOf("audio-trim", "audio-volume", "audio-eq", "audio-converter")),

        // PDF (17 / 17 live)
        ToolDef("pdf-split", "Split PDF", "Extract specific pages or ranges", ToolCategory.PDF, "PDF", "pdf", "split_pages", listOf("pdf"), listOf("application/pdf"), 2, implemented = true, handoffIds = listOf("pdf-merge", "pdf-compress", "pdf-rotate", "pdf-protect")),
        ToolDef("pdf-merge", "Merge PDF", "Combine multiple PDFs into one file", ToolCategory.PDF, "PDF", "pdf", "merged", listOf("pdf"), listOf("application/pdf"), 2, implemented = true, handoffIds = listOf("pdf-compress", "pdf-page-numbers", "pdf-protect", "pdf-to-jpg")),
        ToolDef("pdf-compress", "Compress PDF", "Shrink PDF size for easier sharing", ToolCategory.PDF, "PDF", "pdf", "compressed", listOf("pdf"), listOf("application/pdf"), 2, implemented = true, handoffIds = listOf("pdf-protect", "pdf-merge", "pdf-page-numbers")),
        ToolDef("pdf-unlock", "Unlock PDF", "Remove password protection locally", ToolCategory.PDF, "PDF", "pdf", "unlocked", listOf("pdf"), listOf("application/pdf"), 2, implemented = true, handoffIds = listOf("pdf-split", "pdf-merge", "pdf-compress")),
        ToolDef("pdf-protect", "Protect PDF", "Encrypt a PDF with AES-128 password", ToolCategory.PDF, "PDF", "pdf", "protected", listOf("pdf"), listOf("application/pdf"), 4, implemented = true, handoffIds = listOf("pdf-compress", "pdf-unlock")),
        ToolDef("pdf-rotate", "Rotate PDF", "Fix sideways pages permanently", ToolCategory.PDF, "PDF", "pdf", "rotated_90deg", listOf("pdf"), listOf("application/pdf"), 2, implemented = true, handoffIds = listOf("pdf-merge", "pdf-compress", "pdf-page-numbers")),
        ToolDef("pdf-page-numbers", "Add Page Numbers", "Stamp customizable page numbers", ToolCategory.PDF, "PDF", "pdf", "numbered", listOf("pdf"), listOf("application/pdf"), 2, implemented = true, handoffIds = listOf("pdf-compress", "pdf-protect", "pdf-to-jpg")),
        ToolDef("pdf-to-word", "PDF to Word", "Export pages into a DOCX document", ToolCategory.PDF, "DOCX", "docx", "pdf_to_docx", listOf("pdf"), listOf("application/pdf"), 4, implemented = true, handoffIds = listOf("pdf-to-html", "word-to-pdf")),
        ToolDef("pdf-to-excel", "PDF to Excel", "Export page metrics into an XLSX sheet", ToolCategory.PDF, "XLSX", "xlsx", "pdf_to_xlsx", listOf("pdf"), listOf("application/pdf"), 4, implemented = true, handoffIds = listOf("pdf-to-word", "excel-to-pdf")),
        ToolDef("pdf-to-jpg", "PDF to JPG", "Render each page as a JPG image", ToolCategory.PDF, "JPG / ZIP", "jpg", "pages_jpg", listOf("pdf"), listOf("application/pdf"), 2, implemented = true, handoffIds = listOf("image-converter", "jpg-to-pdf")),
        ToolDef("pdf-to-png", "PDF to PNG", "Render crisp lossless PNG pages", ToolCategory.PDF, "PNG / ZIP", "png", "pages_png", listOf("pdf"), listOf("application/pdf"), 2, implemented = true, handoffIds = listOf("image-converter", "png-to-pdf")),
        ToolDef("pdf-to-html", "PDF to HTML", "Convert document to standalone HTML", ToolCategory.PDF, "HTML", "html", "pdf_to_html", listOf("pdf"), listOf("application/pdf"), 4, implemented = true, handoffIds = listOf("pdf-to-word", "document-converter")),
        ToolDef("word-to-pdf", "Word to PDF", "Export DOC/DOCX as a PDF file", ToolCategory.PDF, "PDF", "pdf", "docx_to_pdf", listOf("doc", "docx"), emptyList(), 4, implemented = true, handoffIds = listOf("pdf-compress", "pdf-protect", "pdf-page-numbers")),
        ToolDef("jpg-to-pdf", "JPG to PDF", "Bundle JPG photos into a PDF", ToolCategory.PDF, "PDF", "pdf", "images_to_pdf", listOf("jpg", "jpeg"), listOf("image/jpeg"), 2, implemented = true, handoffIds = listOf("pdf-compress", "pdf-page-numbers", "pdf-protect")),
        ToolDef("excel-to-pdf", "Excel to PDF", "Render spreadsheets to PDF", ToolCategory.PDF, "PDF", "pdf", "xlsx_to_pdf", listOf("xls", "xlsx", "csv"), emptyList(), 4, implemented = true, handoffIds = listOf("pdf-compress", "pdf-protect")),
        ToolDef("ppt-to-pdf", "PPT to PDF", "Convert slides to PDF document", ToolCategory.PDF, "PDF", "pdf", "pptx_to_pdf", listOf("ppt", "pptx"), emptyList(), 4, implemented = true, handoffIds = listOf("pdf-compress", "pdf-page-numbers")),
        ToolDef("png-to-pdf", "PNG to PDF", "Turn PNG images into one PDF", ToolCategory.PDF, "PDF", "pdf", "images_to_pdf", listOf("png"), listOf("image/png"), 2, implemented = true, handoffIds = listOf("pdf-compress", "pdf-page-numbers", "pdf-protect")),

        // CONVERTERS (8 / 8 live)
        ToolDef("audio-converter", "Audio Converter", "Convert to WAV, M4A or AAC", ToolCategory.CONVERTERS, "M4A / WAV", "m4a", "m4a_converted", listOf("mp3", "wav", "m4a", "ogg", "flac", "aac", "amr", "mp4"), listOf("audio/", "video/"), 3, implemented = true, handoffIds = listOf("audio-trim", "audio-eq", "audio-volume")),
        ToolDef("video-converter", "Video Converter", "Remux video into clean MP4 container", ToolCategory.CONVERTERS, "MP4", "mp4", "mp4_remuxed", listOf("mp4", "mov", "webm", "mkv", "avi", "flv", "3gp", "wmv"), listOf("video/"), 3, implemented = true, handoffIds = listOf("video-trim", "video-resize", "video-volume")),
        ToolDef("image-converter", "Image Converter", "Batch convert JPG, PNG, WebP & BMP", ToolCategory.CONVERTERS, "WEBP / PNG / JPG", "webp", "webp_q88_100pct", listOf("jpg", "jpeg", "png", "webp", "bmp", "gif", "svg", "ico", "avif"), listOf("image/"), 1, implemented = true, keywords = listOf("convert", "resize", "photo"), handoffIds = listOf("jpg-to-pdf", "png-to-pdf", "archive-converter")),
        ToolDef("document-converter", "Document Converter", "Switch between DOCX, PDF, TXT, HTML", ToolCategory.CONVERTERS, "PDF / TXT / HTML", "pdf", "converted_pdf", listOf("doc", "docx", "txt", "md", "html", "rtf", "pdf"), emptyList(), 4, implemented = true, handoffIds = listOf("pdf-compress", "pdf-protect")),
        ToolDef("font-converter", "Font Converter", "Repack TTF, OTF, WOFF & WOFF2", ToolCategory.CONVERTERS, "WOFF", "woff", "font_woff", listOf("ttf", "otf", "woff", "woff2"), emptyList(), 4, implemented = true, handoffIds = listOf("archive-converter")),
        ToolDef("archive-converter", "Archive Converter", "Repack into ZIP, TAR or TAR.GZ", ToolCategory.CONVERTERS, "ZIP / TAR.GZ", "zip", "archive_zip", listOf("zip", "tar", "gz", "tgz"), listOf("application/zip", "application/x-tar", "application/gzip"), 1, implemented = true, handoffIds = listOf("archive-extractor")),
        ToolDef("ebook-converter", "Ebook Converter", "Convert EPUB to HTML, TXT or PDF", ToolCategory.CONVERTERS, "EPUB / PDF", "epub", "ebook_epub", listOf("epub", "mobi", "azw3", "txt", "pdf"), emptyList(), 4, implemented = true, handoffIds = listOf("pdf-compress", "document-converter")),
        ToolDef("archive-extractor", "Archive Extractor", "Browse & unzip ZIP, TAR and GZ files", ToolCategory.CONVERTERS, "FILES", "zip", "extracted_zip", listOf("zip", "tar", "gz", "tgz"), listOf("application/zip", "application/x-tar", "application/gzip"), 1, implemented = true, handoffIds = listOf("archive-converter", "image-converter"))
    )

    private val byId = allTools.associateBy { it.id }

    fun get(id: String): ToolDef? = byId[id]

    val actionMatrix: List<ActionMatrixRow> = listOf(
        ActionMatrixRow("Cut", "video-trim", "audio-trim", "pdf-split"),
        ActionMatrixRow("Join", "merge-videos", "audio-join", "pdf-merge"),
        ActionMatrixRow("Record", "video-recorder", "voice-recorder", null),
        ActionMatrixRow("Speed", "video-speed", "audio-speed", null),
        ActionMatrixRow("Volume", "video-volume", "audio-volume", null),
        ActionMatrixRow("Rotate", "rotate-video", "audio-reverse", "pdf-rotate"),
        ActionMatrixRow("Convert", "video-converter", "audio-converter", "pdf-to-jpg")
    )

    fun matchToolsForFile(file: SharedFile): List<ToolDef> {
        val ext = file.displayName.substringAfterLast('.', "").lowercase()
        val mime = file.mimeType.lowercase()
        return allTools
            .filter { tool ->
                val extHit = ext.isNotEmpty() && tool.acceptedExts.contains(ext)
                val mimeHit = tool.acceptedMimePrefixes.any { mime.startsWith(it) }
                extHit || mimeHit
            }
            .sortedBy { it.category.ordinal }
    }
}
