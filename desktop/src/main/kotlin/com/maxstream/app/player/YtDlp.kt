package com.maxstream.app.player

import java.io.File
import java.nio.file.Files
import java.nio.file.StandardCopyOption

/**
 * Locates (and, if necessary, downloads) the yt-dlp executable that mpv's
 * ytdl_hook needs in order to resolve YouTube trailer URLs. mpv ships the
 * hook as a built-in script, but it shells out to yt-dlp at runtime, so a
 * missing binary is what produced "unrecognized file format" for trailers.
 */
object YtDlp {

    private val names: List<String> =
        if (System.getProperty("os.name").startsWith("Windows", ignoreCase = true))
            listOf("yt-dlp.exe", "yt-dlp.cmd", "yt-dlp.bat")
        else
            listOf("yt-dlp", "yt-dlp_linux")

    private val isWindows: Boolean
        get() = System.getProperty("os.name").startsWith("Windows", ignoreCase = true)

    @Volatile
    private var cached: String? = null

    @Volatile
    private var resolved: Boolean = false

    /** Returns an absolute path to a usable yt-dlp, downloading one if needed. */
    fun path(): String? {
        if (resolved) return cached
        synchronized(this) {
            if (resolved) return cached
            cached = find() ?: download()
            resolved = true
            return cached
        }
    }

    private fun find(): String? {
        // 1. Already extracted alongside libmpv.
        MpvRuntime.bundledDir?.let { dir ->
            for (name in names) {
                val f = File(dir, name)
                if (f.isFile) return f.absolutePath
            }
        }
        // 2. PATH
        val pathEnv = System.getenv("PATH").orEmpty()
        for (entry in pathEnv.split(File.pathSeparator)) {
            if (entry.isBlank()) continue
            for (name in names) {
                val f = File(entry, name)
                if (f.isFile) return f.absolutePath
            }
        }
        // 3. Common Python install locations (Windows).
        val roots = mutableListOf<File>()
        System.getenv("LOCALAPPDATA")?.let { roots += File(it, "Python") }
        System.getenv("ProgramFiles")?.let { roots += File(it, "Python") }
        System.getenv("ProgramFiles(x86)")?.let { roots += File(it, "Python") }
        for (root in roots) {
            if (!root.isDirectory) continue
            root.listFiles()?.forEach { versionDir ->
                val scripts = File(versionDir, "Scripts")
                if (!scripts.isDirectory) return@forEach
                for (name in names) {
                    val f = File(scripts, name)
                    if (f.isFile) return f.absolutePath
                }
            }
        }
        // 4. Common unix locations.
        for (p in listOf("/usr/local/bin", "/usr/bin", "/opt/homebrew/bin")) {
            for (name in names) {
                val f = File(p, name)
                if (f.isFile) return f.absolutePath
            }
        }
        return null
    }

    private fun download(): String? {
        val dir = MpvRuntime.bundledDir ?: run {
            val base = System.getenv("LOCALAPPDATA") ?: System.getProperty("user.home")
            File(base, "MaxStream${File.separator}mpv").also { it.mkdirs() }
        }
        dir.mkdirs()
        val destName = if (isWindows) "yt-dlp.exe" else "yt-dlp"
        val dest = File(dir, destName)
        if (dest.isFile) return dest.absolutePath
        val url = if (isWindows)
            "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe"
        else
            "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp"
        return try {
            java.net.URL(url).openStream().use { input ->
                Files.copy(input, dest.toPath(), StandardCopyOption.REPLACE_EXISTING)
            }
            if (dest.isFile) dest.absolutePath else null
        } catch (t: Throwable) {
            System.err.println("YtDlp: could not download yt-dlp: $t")
            null
        }
    }
}