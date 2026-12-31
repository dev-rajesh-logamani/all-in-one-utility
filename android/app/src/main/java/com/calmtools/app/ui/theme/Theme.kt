package com.calmtools.app.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import com.calmtools.app.core.ColorSchemeId
import com.calmtools.app.core.ThemeMode
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow

// Design 2 (Redesignr) exact color tokens for the default "Sage" scheme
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

const val DEFAULT_CUSTOM_ACCENT_HEX = "#0E694F"

fun parseHexColorOrDefault(hex: String, fallback: Long = 0xFF0E694F): Color {
    val clean = hex.trim().removePrefix("#")
    val expanded = when (clean.length) {
        3 -> clean.map { "$it$it" }.joinToString("")
        6 -> clean
        else -> return Color(fallback)
    }
    val rgb = expanded.toLongOrNull(16) ?: return Color(fallback)
    return Color(0xFF000000L or rgb)
}

private fun rgbToHsl(r: Float, g: Float, b: Float): Triple<Float, Float, Float> {
    val mx = max(r, max(g, b))
    val mn = min(r, min(g, b))
    val l = (mx + mn) / 2f
    if (mx == mn) return Triple(0f, 0f, l * 100f)
    val d = mx - mn
    val s = if (l > 0.5f) d / (2f - mx - mn) else d / (mx + mn)
    val h = when (mx) {
        r -> ((g - b) / d + if (g < b) 6f else 0f)
        g -> ((b - r) / d + 2f)
        else -> ((r - g) / d + 4f)
    } * 60f
    return Triple(h, s * 100f, l * 100f)
}

private fun hslToColor(h: Float, s: Float, l: Float): Color {
    val hue = ((h % 360f) + 360f) % 360f
    val sat = s.coerceIn(0f, 100f) / 100f
    val lig = l.coerceIn(0f, 100f) / 100f
    val c = (1f - abs(2f * lig - 1f)) * sat
    val x = c * (1f - abs(((hue / 60f) % 2f) - 1f))
    val m = lig - c / 2f
    val (r, g, b) = when {
        hue < 60f -> Triple(c, x, 0f)
        hue < 120f -> Triple(x, c, 0f)
        hue < 180f -> Triple(0f, c, x)
        hue < 240f -> Triple(0f, x, c)
        hue < 300f -> Triple(x, 0f, c)
        else -> Triple(c, 0f, x)
    }
    return Color(
        red = (r + m).coerceIn(0f, 1f),
        green = (g + m).coerceIn(0f, 1f),
        blue = (b + m).coerceIn(0f, 1f)
    )
}

private fun relativeLuminance(color: Color): Float {
    fun chan(c: Float): Float =
        if (c <= 0.03928f) c / 12.92f else ((c + 0.055f) / 1.055f).pow(2.4f)
    return 0.2126f * chan(color.red) + 0.7152f * chan(color.green) + 0.0722f * chan(color.blue)
}

private fun deriveColorScheme(base: Color, isDark: Boolean): ColorScheme {
    val (h, rawS, _) = rgbToHsl(base.red, base.green, base.blue)
    val isNeutral = rawS < 12f

    if (isDark) {
        val neutralSat = if (isNeutral) rawS.coerceIn(6f, 12f) else (rawS * 0.28f).coerceIn(12f, 24f)
        val accentSat = if (isNeutral) rawS.coerceIn(8f, 18f) else (rawS * 0.9f).coerceIn(58f, 86f)
        val accent = hslToColor(h, accentSat, if (isNeutral) 76f else 72f)
        val onAccent = if (relativeLuminance(accent) > 0.35f) {
            hslToColor(h, (neutralSat + 10f).coerceIn(12f, 32f), 8f)
        } else {
            Color(0xFFF8FAFC)
        }
        val bg = hslToColor(h, neutralSat, 6f)
        val surface = hslToColor(h, neutralSat, 9f)
        val raise = hslToColor(h, neutralSat, 13.5f)
        val line = hslToColor(h, neutralSat.coerceIn(10f, 22f), 20f)
        val ink = hslToColor(h, (neutralSat * 0.5f).coerceIn(4f, 14f), 93f)
        val muted = hslToColor(h, (neutralSat * 0.6f).coerceIn(6f, 16f), 65f)
        val soft = hslToColor(h, if (isNeutral) 12f else (rawS * 0.45f).coerceIn(24f, 42f), 16f)

        return darkColorScheme(
            primary = accent,
            onPrimary = onAccent,
            primaryContainer = soft,
            onPrimaryContainer = accent,
            background = bg,
            onBackground = ink,
            surface = surface,
            onSurface = ink,
            surfaceVariant = raise,
            onSurfaceVariant = muted,
            outline = line,
            outlineVariant = line
        )
    }

    val neutralSat = if (isNeutral) rawS.coerceIn(6f, 12f) else (rawS * 0.16f).coerceIn(8f, 18f)
    val accentSat = if (isNeutral) rawS.coerceIn(10f, 22f) else rawS.coerceIn(48f, 85f)
    val accent = hslToColor(h, accentSat, if (isNeutral) 28f else 34f)
    val onAccent = if (relativeLuminance(accent) > 0.45f) {
        hslToColor(h, 20f, 10f)
    } else {
        hslToColor(h, 40f, 98f)
    }
    val bg = hslToColor(h, neutralSat, 96f)
    val surface = hslToColor(h, (neutralSat * 0.5f).coerceIn(4f, 12f), 99f)
    val raise = hslToColor(h, (neutralSat * 1.1f).coerceIn(8f, 20f), 92f)
    val line = hslToColor(h, (neutralSat * 1.1f).coerceIn(8f, 20f), 85f)
    val ink = hslToColor(h, (neutralSat + 6f).coerceIn(10f, 26f), 12f)
    val muted = hslToColor(h, neutralSat.coerceIn(8f, 18f), 36f)
    val soft = hslToColor(h, if (isNeutral) 10f else (rawS * 0.45f).coerceIn(26f, 48f), 90f)

    return lightColorScheme(
        primary = accent,
        onPrimary = onAccent,
        primaryContainer = soft,
        onPrimaryContainer = accent,
        background = bg,
        onBackground = ink,
        surface = surface,
        onSurface = ink,
        surfaceVariant = raise,
        onSurfaceVariant = muted,
        outline = line,
        outlineVariant = line
    )
}

@Composable
fun CalmToolsTheme(
    themeMode: ThemeMode = ThemeMode.SYSTEM,
    colorSchemeId: ColorSchemeId = ColorSchemeId.EMERALD,
    customAccentHex: String = DEFAULT_CUSTOM_ACCENT_HEX,
    content: @Composable () -> Unit
) {
    val useDark = when (themeMode) {
        ThemeMode.LIGHT -> false
        ThemeMode.DARK -> true
        ThemeMode.SYSTEM -> isSystemInDarkTheme()
    }

    val scheme = when (colorSchemeId) {
        ColorSchemeId.EMERALD -> if (useDark) CalmDarkColors else CalmLightColors
        ColorSchemeId.CUSTOM -> deriveColorScheme(parseHexColorOrDefault(customAccentHex), useDark)
        else -> deriveColorScheme(Color(colorSchemeId.swatchHex), useDark)
    }

    MaterialTheme(
        colorScheme = scheme,
        content = content
    )
}
