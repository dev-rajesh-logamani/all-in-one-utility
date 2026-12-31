package com.calmtools.app.core

enum class ThemeMode {
    LIGHT,
    DARK,
    SYSTEM
}

enum class ColorSchemeId(val label: String, val swatchHex: Long) {
    EMERALD("Sage", 0xFF0E694F),
    OCEAN("Ocean", 0xFF0B5FA5),
    INDIGO("Indigo", 0xFF4F46E5),
    TERRACOTTA("Amber", 0xFFB45309),
    ROSE("Rose", 0xFFBE185D),
    SLATE("Slate", 0xFF334155),
    CUSTOM("Custom", 0xFF0E694F)
}

enum class ToolCategory(val label: String, val subtitle: String, val count: Int) {
    VIDEO("Video", "Record, edit and polish", 18),
    AUDIO("Audio", "Capture, shape and join", 8),
    PDF("PDF", "Organise, secure and exchange", 17),
    CONVERTERS("Converters", "Change the format", 8)
}

data class ToolDef(
    val id: String,
    val title: String,
    val shortDesc: String,
    val category: ToolCategory,
    val outputLabel: String,
    val outputExt: String,
    val defaultConfig: String,
    val acceptedExts: List<String>,
    val acceptedMimePrefixes: List<String>,
    val phase: Int,
    val implemented: Boolean = false,
    val keywords: List<String> = emptyList(),
    val handoffIds: List<String> = emptyList()
)

data class ActionMatrixRow(
    val action: String,
    val videoToolId: String?,
    val audioToolId: String?,
    val pdfToolId: String?
)

data class SharedFile(
    val displayName: String,
    val mimeType: String,
    val uriString: String
)
