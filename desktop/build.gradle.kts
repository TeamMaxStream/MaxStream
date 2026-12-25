import org.jetbrains.compose.desktop.application.dsl.TargetFormat
import java.io.File
import java.io.IOException
import java.util.Properties
import java.net.HttpURLConnection
import java.net.URI
import java.util.zip.ZipFile

plugins {
    kotlin("jvm") version "2.2.20"
    id("org.jetbrains.kotlin.plugin.compose") version "2.2.20"
    id("org.jetbrains.compose") version "1.8.2"
}

group = "com.maxstream"
// Shared product version across the phone, TV, and desktop apps. Keep the tag,
// pubspec.yaml, android/tvapp/build.gradle.kts, and AppConfig.APP_VERSION in
// sync; the release job in .github/workflows/build.yml enforces it.
version = "1.9.0"

// A rebuild must be installable over the previous one even when the product
// version did not change (e.g. re-publishing the same release after a fix).
// Windows Installer refuses a package whose ProductVersion is not newer than
// the installed one, so the *installer* version carries a monotonically
// increasing build number while the app version (AppConfig.APP_VERSION) stays
// the same. CI supplies GITHUB_RUN_NUMBER / BUILD_NUMBER; local builds fall
// back to the git commit count.
val installerBuildNumber: Int =
    providers.environmentVariable("GITHUB_RUN_NUMBER").orNull?.toIntOrNull()
        ?: providers.environmentVariable("BUILD_NUMBER").orNull?.toIntOrNull()
        ?: runCatching {
            val proc = ProcessBuilder("git", "rev-list", "--count", "HEAD")
                .directory(project.projectDir)
                .redirectErrorStream(true)
                .start()
            val out = proc.inputStream.bufferedReader().readText().trim()
            proc.waitFor()
            out.toIntOrNull()
        }.getOrNull()
        ?: 0

fun installerPackageVersion(appVersion: String): String {
    val parts = appVersion.split('.').mapNotNull { it.toIntOrNull() }
    val major = parts.getOrElse(0) { 1 }
    val minor = parts.getOrElse(1) { 0 }
    // MSI/EXE product versions allow three numeric fields, each below 65536.
    val build = (parts.getOrElse(2) { 0 } + installerBuildNumber).coerceIn(1, 65_535)
    return "$major.$minor.$build"
}

// Windows laptop app — its own desktop UX. Shares the com.maxstream.app package
// with the TV/mobile clients but does NOT use Google services (unavailable on
// desktop); the data layer is a swappable interface so a real backend (the same
// REST API the phone/Chromecast clients use) can be wired in later.
kotlin {
    jvmToolchain(17)
}

// Generated Res accessors for src/main/composeResources (replaces the
// deprecated painterResource("file") string API).
compose.resources {
    packageOfResClass = "com.maxstream.app.resources"
    // Default `auto` skips codegen in single-target JVM projects.
    generateResClass = always
}

java {
    toolchain {
        languageVersion = JavaLanguageVersion.of(17)
    }
}

dependencies {
    implementation(compose.desktop.currentOs)
    implementation(compose.material3)
    implementation(compose.materialIconsExtended)
    implementation(compose.ui)
    implementation(compose.foundation)
    implementation(compose.runtime)
    // Runtime for the generated Res accessors (compose.resources codegen).
    implementation("org.jetbrains.compose.components:components-resources:1.8.2")

    // Stream extraction (shared with the TV app): OkHttp + org.json.
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("org.json:json:20240303")

    // Coroutines incl. Swing (Dispatchers.Main) for the shared extractors.
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-core:1.9.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-swing:1.9.0")

    // Playback engine: libmpv via a tiny JNA binding (MpvLibrary /
    // PlayerController). The native library is bundled by syncMpvRuntime.
    implementation("net.java.dev.jna:jna:5.14.0")

    // Async image loading for TMDB posters/backdrops (Coil 3 = KMP/desktop).
    // Pin to 3.2.x: newer Coil ships kotlin-stdlib 2.4+ metadata, which the
    // Kotlin 2.2 compiler here cannot read.
    implementation("io.coil-kt.coil3:coil-compose:3.2.0")
    implementation("io.coil-kt.coil3:coil-network-okhttp:3.2.0")

    // Unit tests (kotlin.test on the default JUnit 4 runner — no extra config).
    testImplementation(kotlin("test"))
}

// libmpv is a single self-contained native library with all demuxers, codecs,
// HLS/DASH support and the GPU renderer compiled in. The official LGPL Windows
// build is pinned so installers are reproducible; CI downloads it once and
// Gradle caches the archive under ~/.gradle/caches.
//
// Override for a local build:
//   gradlew :desktop:syncMpvRuntime -PmpvLib="D:\path\to\libmpv-2.dll"
// On Linux/macOS development builds the task is skipped and MpvRuntime falls
// back to the system libmpv; package with -PmpvLib=... to ship it.
// The git-release assets rotate whenever upstream publishes a new development
// build. Keep a pinned, known-good archive as the primary source, and fall back
// to the current live asset list if GitHub has already removed it. This keeps
// release builds reproducible without breaking whenever the rolling assets
// change (which happens frequently).
val mpvVersion = "0.41.0-dev-gbaa3e11d4"
val mpvArchiveName =
    "libmpv-v0.41.0-dev-gbaa3e11d4-40141553607-x86_64-w64-mingw32-lgpl.zip"
val mpvArchiveUrl =
    "https://github.com/mpv-player/mpv/releases/download/git-release/$mpvArchiveName"
val mpvReleaseApi =
    "https://api.github.com/repos/mpv-player/mpv/releases/tags/git-release"

fun mpvHttpConnection(url: String): HttpURLConnection =
    (URI(url).toURL().openConnection() as HttpURLConnection).apply {
        connectTimeout = 30_000
        readTimeout = 300_000
        instanceFollowRedirects = true
        setRequestProperty("User-Agent", "MaxStream-desktop-build")
    }

fun fetchMpvReleaseJson(): String {
    val connection = mpvHttpConnection(mpvReleaseApi)
    connection.setRequestProperty("Accept", "application/vnd.github+json")
    System.getenv("GITHUB_TOKEN")
        ?.takeIf { it.isNotBlank() }
        ?.let { connection.setRequestProperty("Authorization", "Bearer $it") }
    return try {
        val code = connection.responseCode
        if (code !in 200..299) {
            throw IOException("GitHub API returned HTTP $code")
        }
        connection.inputStream.bufferedReader().use { it.readText() }
    } finally {
        connection.disconnect()
    }
}

fun currentLgplMpvAssetUrl(): String {
    val body = fetchMpvReleaseJson()
    val match = Regex(
        "\"browser_download_url\"\\s*:\\s*\"([^\"]*libmpv-[^\"]*-x86_64-w64-mingw32-lgpl\\.zip)\"",
    ).find(body) ?: throw IOException("No x86_64 LGPL libmpv asset in git-release")
    return match.groupValues[1]
}

fun downloadMpvArchive(url: String, destination: File) {
    val connection = mpvHttpConnection(url)
    connection.setRequestProperty("Accept", "application/octet-stream")
    try {
        val code = connection.responseCode
        if (code !in 200..299) {
            throw IOException("HTTP $code while downloading $url")
        }
        destination.parentFile.mkdirs()
        connection.inputStream.use { input ->
            destination.outputStream().use { output -> input.copyTo(output) }
        }
    } finally {
        connection.disconnect()
    }
}

// Build-time secrets. Supplied by CI (-PTMDB_API_KEY=... or env TMDB_API_KEY),
// or a local gradle.properties / environment. Never committed.
val localTmdbKey: String = run {
    val candidates = listOf(
        project.rootDir.resolve("local.properties"),
        file("../local.properties"),
    )
    candidates.firstOrNull { it.exists() }?.let { f ->
        val p = Properties()
        f.inputStream().use { p.load(it) }
        p.getProperty("TMDB_API_KEY")
    }?.takeIf { !it.isNullOrBlank() } ?: ""
}
val tmdbApiKeyProvider = providers.gradleProperty("TMDB_API_KEY")
    .orElse(providers.environmentVariable("TMDB_API_KEY"))
    .orElse(localTmdbKey)
val secretsRoot = layout.buildDirectory.dir("generated/secrets")
kotlin.sourceSets["main"].kotlin.srcDir(secretsRoot)

val generateBuildSecrets by tasks.registering {
    group = "maxstream"
    description = "Generates BuildSecrets.kt with the TMDb API key."
    val key = tmdbApiKeyProvider.orElse("")
    inputs.property("tmdbApiKey", key)
    outputs.dir(secretsRoot)

    doLast {
        val value = key.get().replace("\\", "\\\\").replace("\"", "\\\"")
        val file = secretsRoot.get()
            .file("com/maxstream/app/core/BuildSecrets.kt").asFile
        file.parentFile.mkdirs()
        file.writeText(
            """
            |package com.maxstream.app.core
            |
            |/** Generated by :generateBuildSecrets — do not edit. */
            |object BuildSecrets {
            |    const val TMDB_API_KEY = "$value"
            |}
            |""".trimMargin(),
        )
        if (value.isBlank()) {
            logger.warn(
                "generateBuildSecrets: TMDB_API_KEY is empty; TMDB requests will " +
                    "fail until it is passed with -PTMDB_API_KEY or TMDB_API_KEY.",
            )
        }
    }
}
tasks.named("compileKotlin") { dependsOn(generateBuildSecrets) }

val mpvSource = providers.gradleProperty("mpvLib")
val mpvResourceRoot = layout.buildDirectory.dir("generated/mpv-resources")
val mpvResourceDir = mpvResourceRoot.map { it.dir("mpv") }

sourceSets["main"].resources.srcDir(mpvResourceRoot)

tasks.register("syncMpvRuntime") {
    group = "maxstream"
    description = "Bundles libmpv into the desktop app resources."
    inputs.property("mpvVersion", mpvVersion)
    inputs.property("mpvLib", mpvSource.orElse(""))
    outputs.dir(mpvResourceRoot)

    doLast {
        val out = mpvResourceDir.get().asFile
        out.deleteRecursively()
        out.mkdirs()

        val custom = mpvSource.orNull?.takeIf { it.isNotBlank() }?.let(::File)
        val isWindows = System.getProperty("os.name").startsWith("Windows", ignoreCase = true)
        val copied = mutableListOf<String>()
        var bundledVersion = mpvVersion

        if (custom != null) {
            require(custom.isFile) { "mpvLib does not point at a file: $custom" }
            val name = if (isWindows) "libmpv-2.dll" else custom.name
            custom.copyTo(File(out, name), overwrite = true)
            copied.add(name)
        } else if (isWindows) {
            val cacheRoot = File(gradle.gradleUserHomeDir, "caches/maxstream-mpv")

            fun archivePath(name: String): File =
                File(File(cacheRoot, name.removeSuffix(".zip")), name)

            fun usableArchive(file: File): Boolean =
                file.isFile &&
                    file.length() >= 1_000_000L &&
                    runCatching {
                        ZipFile(file).use { zip ->
                            zip.getEntry("libmpv-2.dll") != null &&
                                zip.getEntry("LICENSE.LGPL") != null
                        }
                    }.getOrDefault(false)

            fun ensureArchive(url: String, name: String): File {
                val file = archivePath(name)
                if (usableArchive(file)) return file
                file.delete()
                file.parentFile.mkdirs()
                println("syncMpvRuntime: downloading $url")
                downloadMpvArchive(url, file)
                if (!usableArchive(file)) {
                    file.delete()
                    throw IOException("Downloaded libmpv archive is invalid: $url")
                }
                return file
            }

            var selectedName = mpvArchiveName
            val archive = try {
                ensureArchive(mpvArchiveUrl, selectedName)
            } catch (primary: Exception) {
                logger.warn(
                    "syncMpvRuntime: pinned libmpv archive unavailable " +
                        "(${primary.message}); resolving the current LGPL build",
                )
                val fallbackUrl = try {
                    currentLgplMpvAssetUrl()
                } catch (lookup: Exception) {
                    throw GradleException(
                        "Could not download pinned libmpv or resolve a replacement",
                        lookup,
                    )
                }
                selectedName = fallbackUrl.substringAfterLast('/')
                ensureArchive(fallbackUrl, selectedName)
            }

            bundledVersion = Regex(
                "libmpv-v(.+?)-\\d+-x86_64-w64-mingw32-lgpl\\.zip",
            ).find(selectedName)?.groupValues?.get(1) ?: mpvVersion

            ZipFile(archive).use { zip ->
                for (entryName in listOf("libmpv-2.dll", "LICENSE.LGPL")) {
                    val entry = zip.getEntry(entryName)
                        ?: throw GradleException("$archive is missing $entryName")
                    zip.getInputStream(entry).use { input ->
                        File(out, entryName).outputStream().use { output -> input.copyTo(output) }
                    }
                    copied.add(entryName)
                }
            }
        } else {
            logger.lifecycle(
                "syncMpvRuntime: skipped on non-Windows host (system libmpv is used for " +
                    "development). Pass -PmpvLib=/path/to/libmpv.so.2 to bundle one.",
            )
            return@doLast
        }

        val dll = copied.firstOrNull { it.endsWith(".dll") || it.contains(".so") || it.endsWith(".dylib") }
        val version = if (dll != null) "$bundledVersion:${File(out, dll).length()}" else bundledVersion
        File(out, "VERSION.txt").writeText(version)
        val names = copied.sorted()
        File(out, "FILES.txt").writeText(names.joinToString("\n"))
        val mb = names.sumOf { File(out, it).length() } / (1024.0 * 1024.0)
        println(
            "syncMpvRuntime: bundled ${names.size} files (${"%.1f".format(mb)} MB) " +
                "into resources/mpv",
        )
    }
}
// Ensure the native library is in place before resources are packaged.
tasks.named("processResources") { dependsOn("syncMpvRuntime") }

// ProGuard: shrinks + obfuscates the JVM code on the release build type.
// CI must use `packageReleaseMsi` (not `packageMsi`): the default build type
// skips this block and ships the whole ~37 MB material-icons-extended jar.
compose.desktop {
    application {
        buildTypes {
            release {
                proguard {
                    // Disabled to match the working AuraMusic desktop build: ProGuard
                    // obfuscation was stripping a class needed at startup and the
                    // installed app died before main with "Failed to run JVM".
                    isEnabled.set(false)
                    obfuscate.set(false)
                    // Shrink (drop unused code) is on by default; code *optimization*
                    // is off because JNA/OkHttp rely on reflection.
                    optimize.set(false)
                    version.set("7.4.2")
                    configurationFiles.from(project.files("proguard-rules.pro"))
                }
            }
        }
    }
}

// Promotes the packaged app to the user's Desktop (shortcut) and launches it.
// Run after a successful packageReleaseMsi / manual MSI install:
//   gradlew desktop:promoteAndLaunch
tasks.register<DefaultTask>("promoteAndLaunch") {
    group = "maxstream"
    description = "Places a MaxStream shortcut on the Desktop and launches the app."
    doLast {
        val exeCandidates = listOf(
            "C:\\Program Files\\MaxStream\\MaxStream.exe",
            System.getenv("LOCALAPPDATA") + "\\Programs\\MaxStream\\MaxStream.exe",
        )
        val exe = exeCandidates.firstOrNull { File(it).exists() }
            ?: throw GradleException("MaxStream.exe not found after install. Run packageReleaseMsi (or the MSI) first.")
        val script = layout.projectDirectory.file("..\\scripts\\desktop-shortcut.ps1").asFile
        require(script.exists()) { "Missing scripts/desktop-shortcut.ps1 — required by promoteAndLaunch" }
        val proc = ProcessBuilder(
            "powershell", "-NoProfile", "-ExecutionPolicy", "Bypass",
            "-File", script.absolutePath, exe,
        )
            .directory(layout.projectDirectory.asFile)
            .redirectErrorStream(true)
            .start()
        val output = proc.inputStream.bufferedReader().readText()
        proc.waitFor()
        if (proc.exitValue() != 0) throw GradleException("Shortcut script failed:\n$output")
        println("Shortcut placed on Desktop and app launched: $exe")
    }
}

compose.desktop {
    application {
        mainClass = "com.maxstream.app.MainKt"
        nativeDistributions {
            // MSI is the reliable silent-update payload; EXE gives the manually
            // uploaded MaxStream-Dex.exe an installer to run. Both package the
            // full app image (launcher + runtime + jars + libmpv).
            targetFormats(TargetFormat.Msi, TargetFormat.Exe, TargetFormat.Dmg, TargetFormat.Deb)
            packageName = "MaxStream"
            // Must be MAJOR>0 for the macOS Dmg packager (0.1.0 is rejected).
            packageVersion = "1.9.0"
            description = "MaxStream for Windows — desktop catalog & playback client"
            vendor = "MaxStream"
            // Ship the whole JDK module set instead of a hand-maintained list.
            // Compose only auto-detects modules from *dependencies*, so a module
            // our own code (or a library) resolves by name at runtime is stripped
            // by jlink and the installed app dies before main with the jpackage
            // launcher dialog "Failed to launch JVM". The classic trap is
            // jdk.accessibility: when Java Access Bridge is enabled
            // (%USERPROFILE%\.accessibility.properties, created by a screen
            // reader or the Ease of Access settings), AWT loads
            // com.sun.java.accessibility.AccessBridge at toolkit init and throws
            // AWTError on a runtime that lacks the module — so the app works on
            // most machines and never starts on some, with no log anywhere.
            //
            // java.net.http (PlayerScreen subtitle fetch), java.naming +
            // jdk.naming.dns (OkHttp/JNDI), jdk.crypto.ec (TLS ECDHE), jdk.zipfs,
            // jdk.charsets and jdk.unsupported (JNA/sun.misc.Unsafe) are all in
            // the full set too, so this also replaces the curated list below it.
            // The runtime image and installers get bigger; an app that starts on
            // every Windows machine is worth that trade.
            includeAllModules = true
            windows {
                // Installer-only versions: a newer build number on every build,
                // so a rebuild with an unchanged app version replaces the
                // previous installation instead of being rejected as "the same
                // version". The app version shown in the UI is unaffected.
                msiPackageVersion = installerPackageVersion(packageVersion ?: "1.9.0")
                exePackageVersion = installerPackageVersion(packageVersion ?: "1.9.0")
                // Start Menu + Desktop/launch shortcuts so the app is easy to find.
                menu = true
                shortcut = true
                menuGroup = "MaxStream"
                upgradeUuid = "d07b3db8-2e2a-4a27-8e0f-1f0dc37f1f4c"
                // App icon shown for the installed exe / taskbar / Start Menu
                // (app_icon.png = M mark only; maxstream_logo.png is the wordmark).
                iconFile.set(layout.projectDirectory.file("icon.ico"))
            }
        }
    }
}