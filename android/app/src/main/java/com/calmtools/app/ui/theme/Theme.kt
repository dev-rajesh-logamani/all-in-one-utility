package com.calmtools.app.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import com.calmtools.app.core.ThemeMode

// Design 2 (Redesignr) exact color tokens
private val LightBg = Color(0xFFF4F5F1)
private val LightSurface = Color(0xFFFDFEFB)
private val LightRaise = Color(0xFFEAEEE7)
private val LightLine = Color(0xFFD8DFD4)
private val LightInk = Color(0xFF13201B)
private val LightMuted = Color(0xFF505F57)
private val LightAccent = Color(0xFF0E694F)
private val LightOn = Color(0xFFF4FFF9)
private val LightSoft = Color(0xFFDEEEE5)

private val DarkBg = Color(0xFF0B1311)
private val DarkSurface = Color(0xFF101B18)
private val DarkRaise = Color(0xFF172521)
private val DarkLine = Color(0xFF253731)
private val DarkInk = Color(0xFFE7F1EB)
private val DarkMuted = Color(0xFF98AEA3)
private val DarkAccent = Color(0xFF6EE7B7)
private val DarkOn = Color(0xFF062016)
private val DarkSoft = Color(0xFF16342A)

private val CalmLightColors = lightColorScheme(
    primary = LightAccent,
    onPrimary = LightOn,
    primaryContainer = LightSoft,
    onPrimaryContainer = LightAccent,
    background = LightBg,
    onBackground = LightInk,
    surface = LightSurface,
    onSurface = LightInk,
    surfaceVariant = LightRaise,
    onSurfaceVariant = LightMuted,
    outline = LightLine,
    outlineVariant = LightLine
)

private val CalmDarkColors = darkColorScheme(
    primary = DarkAccent,
    onPrimary = DarkOn,
    primaryContainer = DarkSoft,
    onPrimaryContainer = DarkAccent,
    background = DarkBg,
    onBackground = DarkInk,
    surface = DarkSurface,
    onSurface = DarkInk,
    surfaceVariant = DarkRaise,
    onSurfaceVariant = DarkMuted,
    outline = DarkLine,
    outlineVariant = DarkLine
)

@Composable
fun CalmToolsTheme(
    themeMode: ThemeMode = ThemeMode.SYSTEM,
    content: @Composable () -> Unit
) {
    val useDark = when (themeMode) {
        ThemeMode.LIGHT -> false
        ThemeMode.DARK -> true
        ThemeMode.SYSTEM -> isSystemInDarkTheme()
    }

    MaterialTheme(
        colorScheme = if (useDark) CalmDarkColors else CalmLightColors,
        content = content
    )
}
