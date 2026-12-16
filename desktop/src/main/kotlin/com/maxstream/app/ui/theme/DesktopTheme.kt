package com.maxstream.app.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

// MaxStream brand palette — matches the TV app (Netflix-red primary, white
// on-primary) so the desktop client feels like the same product. Dark is the
// signature look; light keeps readable surfaces for the Settings toggle.
private val MaxRed = Color(0xFFE50914)
private val MaxRedDark = Color(0xFFB00710)
private val MaxCoral = Color(0xFFFF5A5F)

private val LightColors = lightColorScheme(
    primary = MaxRed,
    onPrimary = Color.White,
    primaryContainer = Color(0xFFFFDAD6),
    onPrimaryContainer = Color(0xFF410002),
    secondary = MaxCoral,
    onSecondary = Color.Black,
    secondaryContainer = Color(0xFFFFDAD6),
    onSecondaryContainer = Color(0xFF410002),
    tertiary = Color(0xFF7A5900),
    background = Color(0xFFF5F5F7),
    onBackground = Color(0xFF1C1B1F),
    surface = Color(0xFFFFFFFF),
    onSurface = Color(0xFF1C1B1F),
    surfaceVariant = Color(0xFFECECEC),
    onSurfaceVariant = Color(0xFF49454F),
    surfaceContainerLowest = Color(0xFFFFFFFF),
    surfaceContainerLow = Color(0xFFF5F5F7),
    surfaceContainer = Color(0xFFEFEFEF),
    surfaceContainerHigh = Color(0xFFE6E6E6),
    surfaceContainerHighest = Color(0xFFDCDCDC),
    outline = Color(0xFF79747E),
    outlineVariant = Color(0xFFCAC4D0),
    error = Color(0xFFB3261E),
    onError = Color.White,
)

private val DarkColors = darkColorScheme(
    primary = MaxRed,
    onPrimary = Color.White,
    primaryContainer = MaxRedDark,
    onPrimaryContainer = Color(0xFFFFDAD6),
    secondary = MaxCoral,
    onSecondary = Color.Black,
    secondaryContainer = Color(0xFF8C3D3F),
    onSecondaryContainer = Color(0xFFFFDAD6),
    tertiary = Color(0xFFF5C242),
    background = Color(0xFF101010),
    onBackground = Color(0xFFEFEFEF),
    surface = Color(0xFF121212),
    onSurface = Color(0xFFEFEFEF),
    surfaceVariant = Color(0xFF232328),
    onSurfaceVariant = Color(0xFFB3B3B3),
    surfaceContainerLowest = Color(0xFF0A0A0A),
    surfaceContainerLow = Color(0xFF141418),
    surfaceContainer = Color(0xFF1A1A1E),
    surfaceContainerHigh = Color(0xFF222228),
    surfaceContainerHighest = Color(0xFF2A2A32),
    outline = Color(0xFF74777F),
    outlineVariant = Color(0xFF444850),
    error = Color(0xFFCF6679),
    onError = Color.Black,
)

// Streaming-app scale: tight display sizes for heroes, comfortable body text.
private val MaxStreamTypography = Typography(
    displayLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Bold,
        fontSize = 48.sp,
        lineHeight = 54.sp,
        letterSpacing = (-0.5).sp,
    ),
    displayMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Bold,
        fontSize = 36.sp,
        lineHeight = 42.sp,
    ),
    headlineLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Bold,
        fontSize = 30.sp,
        lineHeight = 36.sp,
    ),
    headlineMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Bold,
        fontSize = 26.sp,
        lineHeight = 32.sp,
    ),
    headlineSmall = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Bold,
        fontSize = 22.sp,
        lineHeight = 28.sp,
    ),
    titleLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 18.sp,
        lineHeight = 24.sp,
    ),
    titleMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 16.sp,
        lineHeight = 22.sp,
        letterSpacing = 0.1.sp,
    ),
    titleSmall = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Medium,
        fontSize = 14.sp,
        lineHeight = 20.sp,
        letterSpacing = 0.1.sp,
    ),
    bodyLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 16.sp,
        lineHeight = 24.sp,
        letterSpacing = 0.3.sp,
    ),
    bodyMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 14.sp,
        lineHeight = 20.sp,
        letterSpacing = 0.2.sp,
    ),
    bodySmall = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 12.sp,
        lineHeight = 16.sp,
        letterSpacing = 0.2.sp,
    ),
    labelLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 14.sp,
        lineHeight = 20.sp,
        letterSpacing = 0.1.sp,
    ),
    labelMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Medium,
        fontSize = 12.sp,
        lineHeight = 16.sp,
        letterSpacing = 0.4.sp,
    ),
    labelSmall = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Medium,
        fontSize = 11.sp,
        lineHeight = 14.sp,
        letterSpacing = 0.4.sp,
    ),
)

private val MaxStreamShapes = Shapes(
    extraSmall = RoundedCornerShape(16.dp),
    small = RoundedCornerShape(20.dp),
    medium = RoundedCornerShape(24.dp),
    large = RoundedCornerShape(28.dp),
    extraLarge = RoundedCornerShape(32.dp),
)

/**
 * Spacing scale. Use these instead of magic dp literals so gutters and
 * vertical rhythm stay consistent (the codebase had 20dp vs 24dp gutters and
 * 6/10/14/16/18/20/22/24dp one-off spacers).
 */
object AppSpacing {
    val xs = 4.dp
    val sm = 8.dp
    val md = 12.dp
    val lg = 16.dp
    val gutter = 16.dp // page/content horizontal padding
    val xl = 24.dp
    val xxl = 32.dp
}

// Kids profiles get a brighter, more playful palette (same emerald/cyan/amber
// accents as the phone and TV apps) while keeping the same layout.
private val KidsDarkColors = darkColorScheme(
    primary = Color(0xFF10B981),
    onPrimary = Color(0xFF04140D),
    primaryContainer = Color(0xFF064E3B),
    onPrimaryContainer = Color(0xFFD1FAE5),
    secondary = Color(0xFF06B6D4),
    onSecondary = Color(0xFF00202A),
    secondaryContainer = Color(0xFF164E63),
    onSecondaryContainer = Color(0xFFCFFAFE),
    tertiary = Color(0xFFF59E0B),
    background = Color(0xFF071826),
    onBackground = Color.White,
    surface = Color(0xFF0D2437),
    onSurface = Color.White,
    surfaceVariant = Color(0xFF14344C),
    onSurfaceVariant = Color(0xFFB7E4DA),
    outline = Color(0xFF4A7C6F),
    outlineVariant = Color(0xFF1E4A5F),
    error = Color(0xFFFF8A80),
    onError = Color(0xFF3B0908),
)

private val KidsLightColors = lightColorScheme(
    primary = Color(0xFF047857),
    onPrimary = Color.White,
    primaryContainer = Color(0xFFA7F3D0),
    onPrimaryContainer = Color(0xFF002117),
    secondary = Color(0xFF0E7490),
    onSecondary = Color.White,
    secondaryContainer = Color(0xFFCFFAFE),
    onSecondaryContainer = Color(0xFF00363F),
    tertiary = Color(0xFFB45309),
    background = Color(0xFFF0FDF9),
    onBackground = Color(0xFF0B1F1A),
    surface = Color(0xFFFFFFFF),
    onSurface = Color(0xFF0B1F1A),
    surfaceVariant = Color(0xFFD9F4EC),
    onSurfaceVariant = Color(0xFF365C53),
    outline = Color(0xFF5E8B80),
    outlineVariant = Color(0xFFB9DDD4),
    error = Color(0xFFB3261E),
    onError = Color.White,
)

/** Extra brand/data colors that don't belong in the Material color scheme. */
object AppColors {
    val ratingGold = Color(0xFFF5C518)
    val seriesBadge = Color(0xFF6366F1)
    val movieBadge = Color(0xFF2563EB)
    val success = Color(0xFF4ADE80)
    val warning = Color(0xFFFFB74D)

    /** Legible error red for text on photo/glass surfaces (scheme.error is too dark there). */
    val errorBright = Color(0xFFFF6B6B)
}

@Composable
fun DesktopTheme(
    useDarkTheme: Boolean = isSystemInDarkTheme(),
    kids: Boolean = false,
    content: @Composable () -> Unit,
) {
    val colors = when {
        kids && useDarkTheme -> KidsDarkColors
        kids -> KidsLightColors
        useDarkTheme -> DarkColors
        else -> LightColors
    }
    MaterialTheme(
        colorScheme = colors,
        typography = MaxStreamTypography,
        shapes = MaxStreamShapes,
        content = content,
    )
}
