package com.ipclol.sweep.ui

import android.content.Intent
import android.net.Uri
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.ipclol.sweep.AppEntry
import com.ipclol.sweep.AppScanner
import com.ipclol.sweep.Perms
import com.ipclol.sweep.daysAgo
import com.ipclol.sweep.size

private val thresholds = listOf(30, 60, 90, 180)

@Composable
fun AppsScreen(modifier: Modifier, resumes: Int) {
    val ctx = LocalContext.current
    val hasAccess = remember(resumes) { Perms.hasUsageAccess(ctx) }
    if (!hasAccess) {
        PermissionCard(
            title = "Let Sweep see which apps you use",
            why = "To spot apps you never open, Android needs you to turn on \"Usage access\" for Sweep. " +
                "Find Sweep in the list and flip the switch, then come back. Nothing leaves your phone.",
            button = "Open Usage access",
            onGrant = { runCatching { ctx.startActivity(Perms.usageAccessIntent(ctx)) }
                .onFailure { ctx.startActivity(Intent(android.provider.Settings.ACTION_USAGE_ACCESS_SETTINGS)) } },
            modifier = modifier,
        )
        return
    }

    var apps by remember { mutableStateOf<List<AppEntry>?>(null) }
    var reload by remember { mutableIntStateOf(0) }
    var days by rememberSaveable { mutableIntStateOf(60) }
    var showAll by rememberSaveable { mutableStateOf(false) }
    val selected = remember { mutableStateListOf<String>() }

    // One-at-a-time uninstall queue: Android asks you to confirm each app.
    val queue = remember { mutableStateListOf<String>() }
    var removed by remember { mutableIntStateOf(0) }
    var freed by remember { mutableStateOf(0L) }

    LaunchedEffect(reload) {
        apps = null
        apps = AppScanner.scan(ctx)
        selected.retainAll(apps!!.map { it.pkg }.toSet())
    }

    lateinit var uninstallNext: () -> Unit
    val uninstaller = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) {
        val pkg = queue.removeFirstOrNull()
        if (pkg != null && !AppScanner.isInstalled(ctx, pkg)) {
            removed++
            freed += apps?.firstOrNull { it.pkg == pkg }?.let { it.sizeBytes + it.cacheBytes } ?: 0L
            selected.remove(pkg)
        }
        if (queue.isNotEmpty()) {
            uninstallNext()
        } else {
            Toast.makeText(ctx, "Removed $removed app(s), freed ${ctx.size(freed)}", Toast.LENGTH_LONG).show()
            reload++
        }
    }
    uninstallNext = {
        uninstaller.launch(Intent(Intent.ACTION_DELETE, Uri.parse("package:${queue.first()}")))
    }

    val list = apps
    if (list == null) {
        Box(modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                CircularProgressIndicator()
                Spacer(Modifier.padding(8.dp))
                Text("Checking your apps…")
            }
        }
        return
    }

    val now = System.currentTimeMillis()
    val unused = list.filter { AppScanner.isUnused(it, days, now) }
    val shown = (if (showAll) list else unused).sortedWith(
        compareByDescending<AppEntry> { AppScanner.isUnused(it, days, now) }
            .thenBy { if (it.lastUsed == 0L) 0L else it.lastUsed }
            .thenByDescending { it.sizeBytes },
    )
    val selBytes = list.filter { it.pkg in selected }.sumOf { it.sizeBytes + it.cacheBytes }

    Column(modifier.fillMaxSize()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(
                "${unused.size} apps you haven't opened in $days+ days",
                style = MaterialTheme.typography.titleLarge,
            )
            Text(
                "Together they take ${ctx.size(unused.sumOf { it.sizeBytes + it.cacheBytes })}.",
                style = MaterialTheme.typography.bodyMedium,
            )
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                thresholds.forEach { d ->
                    FilterChip(selected = days == d, onClick = { days = d }, label = { Text("$d days") })
                }
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Switch(checked = showAll, onCheckedChange = { showAll = it })
                Spacer(Modifier.width(8.dp))
                Text("Show all my apps")
                Spacer(Modifier.weight(1f))
                TextButton(onClick = {
                    val ids = unused.map { it.pkg }
                    if (ids.all { it in selected }) selected.removeAll(ids) else ids.forEach { if (it !in selected) selected.add(it) }
                }) { Text("Select unused") }
            }
        }
        HorizontalDivider()
        LazyColumn(Modifier.weight(1f)) {
            items(shown, key = { it.pkg }) { app ->
                AppRow(app, checked = app.pkg in selected, unused = AppScanner.isUnused(app, days, now), now = now) {
                    if (app.pkg in selected) selected.remove(app.pkg) else selected.add(app.pkg)
                }
            }
            if (shown.isEmpty()) item {
                Text(
                    "Nothing here. Every app you have, you've used in the last $days days. Clean living.",
                    Modifier.padding(24.dp),
                )
            }
        }
        Button(
            enabled = selected.isNotEmpty() && queue.isEmpty(),
            onClick = {
                removed = 0; freed = 0L
                queue.clear(); queue.addAll(selected)
                uninstallNext()
            },
            modifier = Modifier.fillMaxWidth().padding(16.dp),
        ) {
            Text(
                if (selected.isEmpty()) "Pick apps to uninstall"
                else "Uninstall ${selected.size} app(s) · frees ${ctx.size(selBytes)}",
            )
        }
    }
}

@Composable
private fun AppRow(app: AppEntry, checked: Boolean, unused: Boolean, now: Long, onToggle: () -> Unit) {
    val ctx = LocalContext.current
    Row(
        Modifier.fillMaxWidth().clickable(onClick = onToggle).padding(horizontal = 16.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Checkbox(checked = checked, onCheckedChange = { onToggle() })
        app.icon?.let { Image(it, contentDescription = null, modifier = Modifier.size(40.dp)) }
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(app.label, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
            val used = when {
                app.lastUsed == 0L -> "No record of you ever opening it"
                daysAgo(app.lastUsed, now) == 0L -> "Used today"
                else -> "Last used ${daysAgo(app.lastUsed, now)} days ago"
            }
            Text(
                used,
                style = MaterialTheme.typography.bodySmall,
                color = if (unused) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        Text(ctx.size(app.sizeBytes + app.cacheBytes), style = MaterialTheme.typography.bodyMedium)
    }
}
