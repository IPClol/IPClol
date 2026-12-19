package com.ipclol.sweep

import android.os.Environment
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File

enum class JunkKind(val title: String, val about: String, val selectedByDefault: Boolean) {
    APK("Old app installers", ".apk files left over after installing apps. Safe to delete.", true),
    TEMP("Temp & log files", ".tmp and .log files apps forgot to clean up.", true),
    THUMBS("Thumbnail caches", "Preview images your gallery rebuilds by itself.", true),
    EMPTY("Empty folders", "Folders with nothing in them.", true),
    LARGE("Big files (100 MB+)", "Videos, downloads, backups. Check before deleting: these may matter to you.", false),
}

data class JunkItem(val file: File, val kind: JunkKind, val size: Long)

object JunkScanner {
    private const val LARGE_BYTES = 100L * 1024 * 1024
    private const val MAX_DEPTH = 14

    /** Folders Android or other apps own; we never touch these. */
    private val skipDirs = setOf("Android/data", "Android/obb", "Android/media")

    /** Standard top-level folders: keep them even when empty. */
    private val keepEmpty = setOf(
        "Alarms", "Android", "Audiobooks", "DCIM", "Documents", "Download", "Movies", "Music",
        "Notifications", "Pictures", "Podcasts", "Recordings", "Ringtones",
    )

    suspend fun scan(): List<JunkItem> = withContext(Dispatchers.IO) {
        val root = Environment.getExternalStorageDirectory()
        val out = mutableListOf<JunkItem>()
        walk(root, root, 0, out)
        out.sortedByDescending { it.size }
    }

    /** Deletes the files. Returns (count deleted, bytes freed). */
    suspend fun delete(items: List<JunkItem>): Pair<Int, Long> = withContext(Dispatchers.IO) {
        var n = 0
        var bytes = 0L
        // Files first, then folders, deepest first, so folders are empty when we reach them.
        val ordered = items.sortedWith(compareBy<JunkItem> { it.kind == JunkKind.EMPTY }
            .thenByDescending { it.file.absolutePath.length })
        for (item in ordered) {
            val f = item.file
            val ok = if (f.isDirectory) (f.listFiles()?.isEmpty() == true) && f.delete() else f.delete()
            if (ok) { n++; bytes += item.size }
        }
        n to bytes
    }

    /** Returns true if [dir] ended up containing nothing worth keeping (used to find empty folders). */
    private fun walk(dir: File, root: File, depth: Int, out: MutableList<JunkItem>): Boolean {
        val rel = dir.relativeTo(root).path
        if (skipDirs.any { rel == it || rel.startsWith("$it/") }) return false
        val children = dir.listFiles() ?: return false
        if (depth > MAX_DEPTH) return false

        var empty = true
        val inThumbs = dir.name.equals(".thumbnails", ignoreCase = true) ||
            dir.path.contains("/.thumbnails/", ignoreCase = true)

        for (f in children) {
            if (f.isDirectory) {
                if (walk(f, root, depth + 1, out) && f.relativeTo(root).path !in keepEmpty) {
                    out += JunkItem(f, JunkKind.EMPTY, 0)
                } else {
                    empty = false
                }
                continue
            }
            empty = false
            val name = f.name.lowercase()
            val size = f.length()
            val kind = when {
                name.endsWith(".apk") || name.endsWith(".apks") || name.endsWith(".xapk") -> JunkKind.APK
                inThumbs -> JunkKind.THUMBS
                name.endsWith(".tmp") || name.endsWith(".temp") || name.endsWith(".log") -> JunkKind.TEMP
                size >= LARGE_BYTES -> JunkKind.LARGE
                else -> null
            }
            if (kind != null) out += JunkItem(f, kind, size)
        }
        return empty && dir != root
    }
}
