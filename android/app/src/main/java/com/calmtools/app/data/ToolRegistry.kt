package com.calmtools.app.data

import com.calmtools.app.core.ActionMatrixRow
import com.calmtools.app.core.SharedFile
import com.calmtools.app.core.ToolCategory
import com.calmtools.app.core.ToolDef

/**
 * Complete 51-tool catalog mirroring `web/src/registry/tools.ts`.
 */
object ToolRegistry {
    val allTools: List<ToolDef> = listOf(
        // VIDEO (18)
        ToolDef("video-editor", "Video Editor", "Multi-track timeline with text & transitions", ToolCategory.VIDEO, "MP4", "mp4", "edited_1080p", listOf("mp4", "mov", "webm", "mkv"), listOf("video/"), 4),
        ToolDef("screen-recorder", "Screen Recorder", "Capture screen locally via MediaProjection", ToolCategory.VIDEO, "MP4", "mp4", "screen_capture", emptyList(), emptyList(), 3),
        ToolDef("text-to-speech", "Text to Speech", "Generate voiceovers using offline TTS", ToolCategory.VIDEO, "WAV", "wav", "tts_voice", emptyList(), emptyList(), 3),
        ToolDef("merge-videos", "Merge Videos", "Combine multiple clips into one video", ToolCategory.VIDEO, "MP4", "mp4", "merged", listOf("mp4", "mov", "webm", "mkv"), listOf("video/"), 3),
        ToolDef("video-trim", "Trim Video", "Cut, shorten, crop and rotate clips", ToolCategory.VIDEO, "MP4", "mp4", "trimmed", listOf("mp4", "mov", "webm", "mkv"), listOf("video/"), 3),
        ToolDef("add-audio-video", "Add Audio to Video", "Layer music or voiceover on a clip", ToolCategory.VIDEO, "MP4", "mp4", "with_audio", listOf("mp4", "mov", "webm", "mp3", "wav"), listOf("video/", "audio/"), 3),
        ToolDef("add-image-video", "Add Image to Video", "Overlay a logo, sticker or watermark", ToolCategory.VIDEO, "MP4", "mp4", "with_overlay", listOf("mp4", "mov", "webm", "png", "jpg"), listOf("video/", "image/"), 3),
        ToolDef("add-text-video", "Add Text to Video", "Place styled titles and captions", ToolCategory.VIDEO, "MP4", "mp4", "captioned", listOf("mp4", "mov", "webm"), listOf("video/"), 3),
        ToolDef("remove-logo", "Remove Logo from Video", "Blur or mask unwanted watermarks", ToolCategory.VIDEO, "MP4", "mp4", "delogo", listOf("mp4", "mov", "webm"), listOf("video/"), 4),
        ToolDef("crop-video", "Crop Video", "Reframe to 16:9, 9:16, 1:1 or custom", ToolCategory.VIDEO, "MP4", "mp4", "cropped", listOf("mp4", "mov", "webm"), listOf("video/"), 3),
        ToolDef("rotate-video", "Rotate Video", "Turn footage 90°, 180° or 270°", ToolCategory.VIDEO, "MP4", "mp4", "rotated_90deg", listOf("mp4", "mov", "webm"), listOf("video/"), 3),
        ToolDef("flip-video", "Flip Video", "Mirror horizontally or vertically", ToolCategory.VIDEO, "MP4", "mp4", "flipped_h", listOf("mp4", "mov", "webm"), listOf("video/"), 3),
        ToolDef("video-resize", "Resize Video", "Scale resolution to 4K, 1080p or 720p", ToolCategory.VIDEO, "MP4", "mp4", "resized_720p", listOf("mp4", "mov", "webm"), listOf("video/"), 3),
        ToolDef("loop-video", "Loop Video", "Repeat a clip N times smoothly", ToolCategory.VIDEO, "MP4", "mp4", "loop_2x", listOf("mp4", "mov", "webm"), listOf("video/"), 3),
        ToolDef("video-volume", "Change Video Volume", "Boost, lower or mute video audio", ToolCategory.VIDEO, "MP4", "mp4", "vol_150pct", listOf("mp4", "mov", "webm"), listOf("video/"), 3),
        ToolDef("video-speed", "Change Video Speed", "Slow motion or fast-forward clips", ToolCategory.VIDEO, "MP4", "mp4", "speed_1_50x", listOf("mp4", "mov", "webm"), listOf("video/"), 3),
        ToolDef("stabilize-video", "Stabilize Video", "Smooth shaky handheld footage", ToolCategory.VIDEO, "MP4", "mp4", "stabilized", listOf("mp4", "mov", "webm"), listOf("video/"), 4),
        ToolDef("video-recorder", "Video Recorder", "Record CameraX video or snapshots", ToolCategory.VIDEO, "MP4", "mp4", "camera_rec", emptyList(), emptyList(), 3),

        // AUDIO (8)
        ToolDef("audio-trim", "Trim Audio", "Cut clips with fades & ringtone preset", ToolCategory.AUDIO, "WAV", "wav", "trim_0s_to_40s", listOf("mp3", "wav", "m4a", "ogg", "flac", "aac"), listOf("audio/"), 1, implemented = true, keywords = listOf("cut", "ringtone", "slice")),
        ToolDef("audio-volume", "Change Volume", "Boost, lower or normalize loudness", ToolCategory.AUDIO, "WAV", "wav", "vol_normalized", listOf("mp3", "wav", "m4a", "ogg", "flac"), listOf("audio/"), 1, implemented = true, keywords = listOf("loud", "gain", "boost")),
        ToolDef("audio-speed", "Change Speed", "Speed up or slow down audio playback", ToolCategory.AUDIO, "WAV", "wav", "speed_1_50x", listOf("mp3", "wav", "m4a", "ogg", "flac"), listOf("audio/"), 1, keywords = listOf("tempo", "fast", "slow")),
        ToolDef("audio-pitch", "Change Pitch", "Shift key up or down by semitones", ToolCategory.AUDIO, "WAV", "wav", "pitch_plus_2st", listOf("mp3", "wav", "m4a", "ogg", "flac"), listOf("audio/"), 1, keywords = listOf("key", "transpose")),
        ToolDef("audio-eq", "Equalizer", "Shape frequencies with 10-band EQ", ToolCategory.AUDIO, "WAV", "wav", "eq_bass_boost", listOf("mp3", "wav", "m4a", "ogg", "flac"), listOf("audio/"), 1, keywords = listOf("bass", "treble", "eq")),
        ToolDef("audio-reverse", "Reverse Audio", "Play any sound or track backwards", ToolCategory.AUDIO, "WAV", "wav", "reversed", listOf("mp3", "wav", "m4a", "ogg", "flac"), listOf("audio/"), 1, implemented = true, keywords = listOf("backwards", "flip")),
        ToolDef("voice-recorder", "Voice Recorder", "Record mic with auto silence trim", ToolCategory.AUDIO, "WAV", "wav", "mic_auto_trim", emptyList(), emptyList(), 1, keywords = listOf("mic", "record", "memo")),
        ToolDef("audio-join", "Audio Joiner", "Merge tracks with optional crossfade", ToolCategory.AUDIO, "WAV", "wav", "joined_tracks", listOf("mp3", "wav", "m4a", "ogg", "flac"), listOf("audio/"), 1, implemented = true, keywords = listOf("merge", "combine", "crossfade")),

        // PDF (17)
        ToolDef("pdf-split", "Split PDF", "Extract specific pages or ranges", ToolCategory.PDF, "PDF", "pdf", "split_pages", listOf("pdf"), listOf("application/pdf"), 2, implemented = true),
        ToolDef("pdf-merge", "Merge PDF", "Combine multiple PDFs into one file", ToolCategory.PDF, "PDF", "pdf", "merged", listOf("pdf"), listOf("application/pdf"), 2, implemented = true),
        ToolDef("pdf-compress", "Compress PDF", "Shrink PDF size for easier sharing", ToolCategory.PDF, "PDF", "pdf", "compressed", listOf("pdf"), listOf("application/pdf"), 2),
        ToolDef("pdf-unlock", "Unlock PDF", "Remove password protection locally", ToolCategory.PDF, "PDF", "pdf", "unlocked", listOf("pdf"), listOf("application/pdf"), 2),
        ToolDef("pdf-protect", "Protect PDF", "Encrypt a PDF with a password", ToolCategory.PDF, "PDF", "pdf", "protected", listOf("pdf"), listOf("application/pdf"), 4),
        ToolDef("pdf-rotate", "Rotate PDF", "Fix sideways pages permanently", ToolCategory.PDF, "PDF", "pdf", "rotated_90deg", listOf("pdf"), listOf("application/pdf"), 2, implemented = true),
        ToolDef("pdf-page-numbers", "Add Page Numbers", "Stamp customizable page numbers", ToolCategory.PDF, "PDF", "pdf", "numbered", listOf("pdf"), listOf("application/pdf"), 2),
        ToolDef("pdf-to-word", "PDF to Word", "Extract editable DOCX text", ToolCategory.PDF, "DOCX", "docx", "pdf_to_docx", listOf("pdf"), listOf("application/pdf"), 4),
        ToolDef("pdf-to-excel", "PDF to Excel", "Pull tables into XLSX sheets", ToolCategory.PDF, "XLSX", "xlsx", "pdf_to_xlsx", listOf("pdf"), listOf("application/pdf"), 4),
        ToolDef("pdf-to-jpg", "PDF to JPG", "Render each page as a JPG image", ToolCategory.PDF, "JPG", "jpg", "pages_jpg", listOf("pdf"), listOf("application/pdf"), 2, implemented = true),
        ToolDef("pdf-to-png", "PDF to PNG", "Render crisp lossless PNG pages", ToolCategory.PDF, "PNG", "png", "pages_png", listOf("pdf"), listOf("application/pdf"), 2, implemented = true),
        ToolDef("pdf-to-html", "PDF to HTML", "Convert document to web HTML", ToolCategory.PDF, "HTML", "html", "pdf_to_html", listOf("pdf"), listOf("application/pdf"), 4),
        ToolDef("word-to-pdf", "Word to PDF", "Export DOC/DOCX as a PDF file", ToolCategory.PDF, "PDF", "pdf", "docx_to_pdf", listOf("doc", "docx"), emptyList(), 4),
        ToolDef("jpg-to-pdf", "JPG to PDF", "Bundle JPG photos into a PDF", ToolCategory.PDF, "PDF", "pdf", "images_to_pdf", listOf("jpg", "jpeg"), listOf("image/jpeg"), 2, implemented = true),
        ToolDef("excel-to-pdf", "Excel to PDF", "Render spreadsheets to PDF", ToolCategory.PDF, "PDF", "pdf", "xlsx_to_pdf", listOf("xls", "xlsx", "csv"), emptyList(), 4),
        ToolDef("ppt-to-pdf", "PPT to PDF", "Convert slides to PDF document", ToolCategory.PDF, "PDF", "pdf", "pptx_to_pdf", listOf("ppt", "pptx"), emptyList(), 4),
        ToolDef("png-to-pdf", "PNG to PDF", "Turn PNG images into one PDF", ToolCategory.PDF, "PDF", "pdf", "images_to_pdf", listOf("png"), listOf("image/png"), 2, implemented = true),

        // CONVERTERS (8)
        ToolDef("audio-converter", "Audio Converter", "MP3, WAV, M4A, FLAC, OGG & tags", ToolCategory.CONVERTERS, "MP3", "mp3", "mp3_192kbps", listOf("mp3", "wav", "m4a", "ogg", "flac", "aac"), listOf("audio/"), 3),
        ToolDef("video-converter", "Video Converter", "MP4, WEBM, MKV, MOV & codecs", ToolCategory.CONVERTERS, "MP4", "mp4", "mp4_h264_1080p", listOf("mp4", "mov", "webm", "mkv", "avi"), listOf("video/"), 3),
        ToolDef("image-converter", "Image Converter", "Batch convert JPG, PNG, WebP & BMP", ToolCategory.CONVERTERS, "WEBP", "webp", "webp_q88_100pct", listOf("jpg", "jpeg", "png", "webp", "bmp", "gif"), listOf("image/"), 1, implemented = true, keywords = listOf("convert", "resize", "photo")),
        ToolDef("document-converter", "Document Converter", "Switch between DOCX, PDF, TXT, HTML", ToolCategory.CONVERTERS, "PDF", "pdf", "converted_pdf", listOf("doc", "docx", "txt", "md", "html", "pdf"), emptyList(), 4),
        ToolDef("font-converter", "Font Converter", "Convert TTF, OTF, WOFF & WOFF2", ToolCategory.CONVERTERS, "WOFF2", "woff2", "font_woff2", listOf("ttf", "otf", "woff", "woff2"), emptyList(), 4),
        ToolDef("archive-converter", "Archive Converter", "Repack into ZIP, TAR or TAR.GZ", ToolCategory.CONVERTERS, "ZIP", "zip", "archive_zip", listOf("zip", "tar", "gz", "tgz"), listOf("application/zip", "application/x-tar", "application/gzip"), 1, implemented = true),
        ToolDef("ebook-converter", "Ebook Converter", "Convert EPUB to HTML, TXT or PDF", ToolCategory.CONVERTERS, "EPUB", "epub", "ebook_epub", listOf("epub", "mobi", "azw3", "txt", "pdf"), emptyList(), 4),
        ToolDef("archive-extractor", "Archive Extractor", "Browse & unzip ZIP, TAR and GZ files", ToolCategory.CONVERTERS, "FILES", "zip", "extracted_zip", listOf("zip", "tar", "gz", "tgz"), listOf("application/zip", "application/x-tar", "application/gzip"), 1, implemented = true)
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
            .sortedBy { it.phase }
    }
}
