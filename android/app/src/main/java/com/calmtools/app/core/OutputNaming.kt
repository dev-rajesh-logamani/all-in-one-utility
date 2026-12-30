package com.calmtools.app.core

/**
 * Shared output naming rule matching the Web PWA:
 *   `<filename>_<target_config_in_snake_case>.<ext>`
 *
 * Examples:
 *   buildOutputFileName("song.mp3", "trim 0s to 40s", "wav") -> "song_trim_0s_to_40s.wav"
 *   buildOutputFileName("photo.png", "webp q88 100pct", "webp") -> "photo_webp_q88_100pct.webp"
 */
object OutputNaming {
    private val nonAlphaNum = Regex("[^a-z0-9]+")
    private val trimUnderscores = Regex("^_+|_+$")

    fun toSnakeCase(input: String): String =
        input
            .lowercase()
            .replace(nonAlphaNum, "_")
            .replace(trimUnderscores, "")

    fun buildOutputFileName(
        sourceFileName: String,
        targetConfig: String,
        newExtension: String
    ): String {
        val cleanExt = newExtension.trimStart('.').lowercase()
        val dotIdx = sourceFileName.lastIndexOf('.')
        val rawBase = if (dotIdx > 0) sourceFileName.substring(0, dotIdx) else sourceFileName
        val base = rawBase.trim().ifEmpty { "output" }
        val configSlug = toSnakeCase(targetConfig)
        return if (configSlug.isNotEmpty()) {
            "${base}_${configSlug}.$cleanExt"
        } else {
            "$base.$cleanExt"
        }
    }
}
