# CalmTools — All-in-One Offline Utility Suite (Web + Android)

A personal, ad-free, **100% offline-first** utility suite consolidating **51 file tools** across **Video (18)**, **Audio (8)**, **PDF (17)**, and **Converters (8)** into one workspace for both **Web (PWA)** and **Android**.

- **Zero uploads & zero ads** — every operation runs locally on your device.
- **Design 2 system** — Sage-ivory light, deep forest-black dark, and system theme support.
- **Thumb-friendly mobile layout** — Sticky 5-slot bottom bar (`Tools` · `Actions` · **`+ File`** · `Search` · `More`) and bottom-sheet workspaces.
- **Consistent output naming** — Every exported file follows:
  ```text
  <filename>_<target_config_in_snake_case>.<ext>
  ```
  Examples: `song_trim_0_0s_to_40_0s.wav`, `photo_webp_q88_100pct.webp`, `report_merged_3_pdfs.pdf`.

---

## Repository Structure

```text
all-in-one-utility/
├── web/                  # Offline-first PWA (Vite + React 19 + TS + Tailwind + FFmpeg.wasm)
│   ├── public/wasm/      # Self-hosted ffmpeg-core.{js,wasm} (lazy-loaded & cached offline)
│   └── src/              # 51/51 live offline tools, engines, registry & PWA shell
├── android/              # Native Kotlin + Jetpack Compose + Material 3 app
│   └── app/src/main/     # 14 live native tools (Image, Archive, Audio, PDF) + 51-tool catalog
├── .gitignore            # Root monorepo ignore rules (Web + Android + secrets)
└── README.md
```

---

## Web App (`web/`)

### Prerequisites
- **Node.js 20+**
- **pnpm** (`npm install -g pnpm`)

### Local Development
```bash
cd web
pnpm install
pnpm run dev
```

### Typecheck & Production Build
```bash
cd web
pnpm run typecheck
pnpm run build        # outputs to web/dist/ with Service Worker & manifest
pnpm run preview      # serves web/dist/ locally with COOP/COEP headers
```

> **Offline Verification:** Run `pnpm run preview`, open DevTools → **Network** → check **Offline**, and reload. The app shell, `pdf.worker.min.mjs`, and previously used `/wasm/` assets stay cached via Workbox.

### Deploying the Web PWA

This app uses **FFmpeg.wasm**, so your host **must** return these headers on HTML responses:

```text
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

| Host | Notes |
|---|---|
| **Vercel** | Set Root Directory to `web`, Build Command `pnpm run build`, Output `dist`. Add COOP/COEP headers in `web/vercel.json`. |
| **Netlify** | Set Base Directory to `web`, Build Command `pnpm run build`, Publish `dist`. Add COOP/COEP headers in `web/public/_headers`. |
| **Cloudflare Pages** | Add COOP/COEP in `web/public/_headers`. **Note:** Cloudflare Pages has a **25 MiB per-file limit** and `ffmpeg-core.wasm` is `34.7 MB`, so host `ffmpeg-core.wasm` on **Cloudflare R2** (same domain) if deploying there. |
| **GitHub Pages** | Not recommended — does not support custom COOP/COEP response headers. |

Example `web/public/_headers` (Netlify / Cloudflare):
```text
/*
  Cross-Origin-Opener-Policy: same-origin
  Cross-Origin-Embedder-Policy: require-corp
```

Example `web/vercel.json` (Vercel):
```json
{
  "headers": [
    {
      "source": "/(.*)",
      "headers": [
        { "key": "Cross-Origin-Opener-Policy", "value": "same-origin" },
        { "key": "Cross-Origin-Embedder-Policy", "value": "require-corp" }
      ]
    }
  ]
}
```

### Current Web Status
- **51 / 51 tools live offline**:
  - **Audio (8/8)**: Web Audio DSP & PCM WAV export (trim, volume/normalize, speed, pitch, 10-band EQ, reverse, mic recorder, crossfade joiner).
  - **PDF (17/17)**: `pdf-lib`, local `pdfjs-dist` worker, real password encryption via `@cantoo/pdf-lib`, and OOXML `.docx`/`.xlsx`/`.pptx` converters.
  - **Video (18/18)**: Screen/webcam capture (`MediaRecorder`), offline TTS (`speechSynthesis`), self-hosted `FFmpeg.wasm` video transforms, merge, stabilize (`deshake`), logo remove (`delogo`/blur), and multi-clip Video Editor.
  - **Converters (8/8)**: Canvas image converter (`WebP`/`JPG`/`PNG`/`BMP`), pure-JS `ZIP`/`TAR`/`TAR.GZ`/`GZ` archives, `TTF`/`OTF` ↔ `WOFF v1` fonts, `EPUB` ↔ `PDF`/`HTML`/`TXT` ebooks, and dedicated Audio/Video converters.

---

## Android App (`android/`)

### Prerequisites
- **Android Studio** (recent stable release)
- **JDK 17**
- **Android SDK 35** (`minSdk = 26`, `targetSdk = 35`)
- Gradle wrapper pinned to **Gradle `8.11.1`** (paired with **AGP `8.8.0`** and **Kotlin `2.1.0`**)

### Build & Run in Android Studio
1. Open `d:\Technical\Projects\all-in-one-utility\android` in Android Studio.
2. Click **Sync Project with Gradle Files**.
3. Select an emulator or physical device and click **Run**.

### Build via Command Line (Debug / Release APK)
```bash
cd android

# Windows PowerShell
.\gradlew.bat assembleDebug
.\gradlew.bat assembleRelease

# macOS / Linux
./gradlew assembleDebug
./gradlew assembleRelease
```

Outputs are generated under `android/app/build/outputs/apk/`.  
All in-app exports save directly to **`Downloads/CalmTools/`** via Scoped Storage (`MediaStore`).

### Current Android Status
- **14 native tools wired & live** (zero external native binary bloat):
  - **Image**: `image-converter` (`WebP`/`JPG`/`PNG`/`BMP` + batch ZIP)
  - **Archives**: `archive-extractor`, `archive-converter` (`ZIP`/`TAR`/`TAR.GZ`/`GZ`)
  - **Audio**: `audio-trim`, `audio-volume`, `audio-reverse`, `audio-join` (`MediaExtractor` + `MediaCodec` + PCM WAV)
  - **PDF**: `pdf-to-jpg`, `pdf-to-png`, `jpg-to-pdf`, `png-to-pdf`, `pdf-merge`, `pdf-rotate`, `pdf-split` (`PdfRenderer` + `PdfDocument`)
- **System Share Sheet**: Supports `ACTION_SEND` & `ACTION_SEND_MULTIPLE` to auto-suggest matching tools for shared files.
- **Next native milestones**: Voice Recorder (`AudioRecord`), CameraX Video Recorder, Android `TextToSpeech`, and Video/Media3 Transformer.

---

## Automated Deployment on GitHub Push (CI/CD)

Use two path-filtered workflows so Web and Android deploy independently:

1. **`.github/workflows/deploy-web.yml`** (`paths: ['web/**']`)
   - Installs pnpm + Node 20, runs `pnpm install && pnpm run build` inside `web/`, and deploys `web/dist/` to Vercel / Netlify / Cloudflare.
2. **`.github/workflows/build-android.yml`** (`paths: ['android/**']`)
   - Sets up JDK 17 + Android SDK, decodes your signing keystore from GitHub Secrets (`KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`, `KEY_ALIAS`, `KEY_PASSWORD`), runs `./gradlew assembleRelease`, and attaches the signed APK to a **GitHub Release** (or Firebase App Distribution / Google Play).

> **Security:** Never commit `*.jks`, `*.keystore`, `keystore.properties`, `local.properties`, or `.env` files — all are excluded in [`.gitignore`](.gitignore).
