# CalmTools — Offline Android App

Native **Kotlin + Jetpack Compose + Material 3** app with full design parity to the Web PWA (`../web`).

## Wired Offline Engines (14 Live Native Tools)
- **`engines/MediaStoreHelper.kt`**: Scoped Storage saving to `Downloads/CalmTools` + Android Share Sheet launcher.
- **`engines/ImageEngine.kt`** (`image-converter`): Batch **WebP / JPG / PNG / BMP** (quality, scale %, background fill, duplicate-safe ZIP export).
- **`engines/ArchiveEngine.kt`** (`archive-extractor`, `archive-converter`): Pure Kotlin/JDK **ZIP / TAR (USTAR long-path safe) / TAR.GZ / GZ**.
- **`engines/AudioEngine.kt`** (`audio-trim`, `audio-volume`, `audio-reverse`, `audio-join`): `MediaExtractor` + `MediaCodec` PCM decode, 16-bit WAV encode, normalize, reverse, and equal-power crossfade join.
- **`engines/PdfEngine.kt`** (`pdf-to-jpg`, `pdf-to-png`, `jpg-to-pdf`, `png-to-pdf`, `pdf-merge`, `pdf-rotate`, `pdf-split`): Zero-dependency Android SDK `PdfRenderer` + `PdfDocument`.
- **`ui/ToolWorkspaceSheet.kt`**: Interactive Compose bottom sheet (`1 · Source` → `2 · Adjust` → `3 · Export`), background `Dispatchers.IO` execution, Save to Downloads, and Share button.
- **`core/OutputNaming.kt`**: Shared `<filename>_<target_config_in_snake_case>.<ext>` naming rule.

## Build & Run
1. Open `d:\Technical\Projects\all-in-one-utility\android` in Android Studio.
2. Gradle wrapper is pinned to **Gradle `8.11.1`** (compatible with **AGP `8.8.0`** and **Kotlin `2.1.0`**).
3. Click **Sync Project with Gradle Files** and run on a device or emulator.
