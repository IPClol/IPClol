package com.ipclol.sweep

import android.app.ActivityManager
import android.app.usage.StorageStatsManager
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.os.Build
import android.os.Process
import android.os.storage.StorageManager
import android.provider.Settings
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.core.graphics.drawable.toBitmap
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

data class AppEntry(
    val pkg: String,
    val label: String,
    val icon: ImageBitmap?,
    /** Last time you used the app, or 0 if Android has no record of you ever opening it. */
    val lastUsed: Long,
    val installedAt: Long,
    /** App + data + cache, in bytes. */
    val sizeBytes: Long,
    val cacheBytes: Long,
)

object AppScanner {

    /** Every app you installed yourself (no system apps, not Sweep itself, not your launcher or keyboard). */
    suspend fun scan(ctx: Context): List<AppEntry> = withContext(Dispatchers.IO) {
        val pm = ctx.packageManager
        val now = System.currentTimeMillis()
        val lastUsed = lastUsedTimes(ctx, now)
        val protected = protectedPackages(ctx)
        val storage = ctx.getSystemService(StorageStatsManager::class.java)

        installedUserApps(ctx)
            .filter { it.packageName !in protected }
            .map { ai ->
                val installedAt = runCatching { pm.getPackageInfo(ai.packageName, 0).firstInstallTime }.getOrDefault(0L)
                val stats = runCatching {
                    storage.queryStatsForPackage(StorageManager.UUID_DEFAULT, ai.packageName, Process.myUserHandle())
                }.getOrNull()
                AppEntry(
                    pkg = ai.packageName,
                    label = pm.getApplicationLabel(ai).toString(),
                    icon = runCatching { pm.getApplicationIcon(ai).toBitmap(96, 96).asImageBitmap() }.getOrNull(),
                    lastUsed = lastUsed[ai.packageName] ?: 0L,
                    installedAt = installedAt,
                    sizeBytes = stats?.let { it.appBytes + it.dataBytes } ?: 0L,
                    cacheBytes = stats?.cacheBytes ?: 0L,
                )
            }
    }

    fun isUnused(app: AppEntry, thresholdDays: Int, now: Long = System.currentTimeMillis()): Boolean {
        val limit = thresholdDays * DAY_MS
        // Don't flag something you only just installed.
        if (app.installedAt > 0 && now - app.installedAt < limit) return false
        return app.lastUsed == 0L || now - app.lastUsed >= limit
    }

    fun isInstalled(ctx: Context, pkg: String): Boolean =
        runCatching { ctx.packageManager.getPackageInfo(pkg, 0); true }.getOrDefault(false)

    /** Asks Android to stop background processes of other apps. Returns RAM freed, in bytes. */
    suspend fun closeBackgroundApps(ctx: Context): Long = withContext(Dispatchers.IO) {
        val am = ctx.getSystemService(ActivityManager::class.java)
        val before = availableRam(ctx)
        installedUserApps(ctx).forEach { runCatching { am.killBackgroundProcesses(it.packageName) } }
        Thread.sleep(800)
        (availableRam(ctx) - before).coerceAtLeast(0)
    }

    fun availableRam(ctx: Context): Long = memInfo(ctx).availMem
    fun totalRam(ctx: Context): Long = memInfo(ctx).totalMem

    private fun memInfo(ctx: Context) = ActivityManager.MemoryInfo().also {
        ctx.getSystemService(ActivityManager::class.java).getMemoryInfo(it)
    }

    private fun installedUserApps(ctx: Context): List<ApplicationInfo> =
        ctx.packageManager.getInstalledApplications(0).filter {
            it.flags and ApplicationInfo.FLAG_SYSTEM == 0 && it.packageName != ctx.packageName
        }

    /** Newest "last used" time per package, from up to ~2 years of usage history. */
    private fun lastUsedTimes(ctx: Context, now: Long): Map<String, Long> {
        val usm = ctx.getSystemService(UsageStatsManager::class.java)
        val result = HashMap<String, Long>()
        val stats = runCatching {
            usm.queryUsageStats(UsageStatsManager.INTERVAL_BEST, now - 730 * DAY_MS, now)
        }.getOrNull().orEmpty()
        for (s in stats) {
            // Only count real use: the app was on screen.
            if (s.totalTimeInForeground <= 0) continue
            var t = s.lastTimeUsed
            if (Build.VERSION.SDK_INT >= 29) t = maxOf(t, s.lastTimeVisible)
            if (t <= 0 || t > now) continue
            if (t > (result[s.packageName] ?: 0L)) result[s.packageName] = t
        }
        return result
    }

    /** Your home screen app and keyboard: removing these by accident would be a bad day. */
    private fun protectedPackages(ctx: Context): Set<String> {
        val out = mutableSetOf<String>()
        val home = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
        ctx.packageManager.resolveActivity(home, PackageManager.MATCH_DEFAULT_ONLY)
            ?.activityInfo?.packageName?.let(out::add)
        Settings.Secure.getString(ctx.contentResolver, Settings.Secure.DEFAULT_INPUT_METHOD)
            ?.substringBefore('/')?.let(out::add)
        return out
    }
}
