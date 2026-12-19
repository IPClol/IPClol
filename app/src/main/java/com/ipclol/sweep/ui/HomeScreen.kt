package com.ipclol.sweep.ui

import android.app.Activity
import android.content.Intent
import android.os.Build
import android.os.Environment
import android.os.StatFs
import android.os.storage.StorageManager
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.ipclol.sweep.AppScanner
import com.ipclol.sweep.Perms
import com.ipclol.sweep.size
import kotlinx.coroutines.launch

@Composable
fun HomeScreen(modifier: Modifier, resumes: Int, goTo: (Int) -> Unit) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var refresh by remember { mutableIntStateOf(0) }
    var busy by remember { mutableStateOf(false) }

    // Re-read on every resume / refresh.
    val stat = remember(resumes, refresh) { StatFs(Environment.getDataDirectory().path) }
    val total = stat.totalBytes
    val free = stat.availableBytes
    val usedFrac = if (total > 0) 1f - free.toFloat() / total else 0f
    val ramTotal = remember { AppScanner.totalRam(ctx) }
    val ramFree = remember(resumes, refresh) { AppScanner.availableRam(ctx) }

    val clearCache = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { r ->
        refresh++
        if (r.resultCode == Activity.RESULT_OK) Toast.makeText(ctx, "App caches cleared", Toast.LENGTH_SHORT).show()
    }

    Column(
        modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text("Sweep", style = MaterialTheme.typography.displaySmall, fontWeight = FontWeight.Bold)
        Text("Let's make this phone fast again.", style = MaterialTheme.typography.bodyLarge)

        // Storage
        val full = usedFrac >= 0.85f
        Card(
            colors = if (full) CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.errorContainer)
            else CardDefaults.cardColors(),
        ) {
            Column(Modifier.padding(20.dp).fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Storage", style = MaterialTheme.typography.titleMedium)
                Text("${ctx.size(total - free)} used of ${ctx.size(total)}  ·  ${ctx.size(free)} free")
                LinearProgressIndicator(progress = { usedFrac }, modifier = Modifier.fillMaxWidth())
                Text(
                    if (full) "Your storage is ${(usedFrac * 100).toInt()}% full. That alone makes Android slow. Delete unused apps and junk below."
                    else "${(usedFrac * 100).toInt()}% full. Under 85% is the healthy zone.",
                    style = MaterialTheme.typography.bodySmall,
                )
            }
        }

        // Memory
        Card {
            Column(Modifier.padding(20.dp).fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Memory (RAM)", style = MaterialTheme.typography.titleMedium)
                Text("${ctx.size(ramTotal - ramFree)} in use of ${ctx.size(ramTotal)}")
                LinearProgressIndicator(
                    progress = { if (ramTotal > 0) 1f - ramFree.toFloat() / ramTotal else 0f },
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedButton(enabled = !busy, onClick = {
                    busy = true
                    scope.launch {
                        val freed = AppScanner.closeBackgroundApps(ctx)
                        busy = false
                        refresh++
                        Toast.makeText(ctx, "Closed background apps, freed ${ctx.size(freed)}", Toast.LENGTH_SHORT).show()
                    }
                }) { Text(if (busy) "Closing…" else "Close background apps") }
            }
        }

        // Actions
        Card {
            Column(Modifier.padding(20.dp).fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("Clean up", style = MaterialTheme.typography.titleMedium)
                Button(onClick = { goTo(1) }, modifier = Modifier.fillMaxWidth()) { Text("Find apps I never use") }
                Button(onClick = { goTo(2) }, modifier = Modifier.fillMaxWidth()) { Text("Scan for junk files") }
                if (Build.VERSION.SDK_INT >= 30) {
                    OutlinedButton(modifier = Modifier.fillMaxWidth(), onClick = {
                        if (!Perms.hasFilesAccess(ctx)) {
                            Toast.makeText(ctx, "Allow \"All files access\" for Sweep first", Toast.LENGTH_LONG).show()
                            ctx.startActivity(Perms.filesAccessIntent(ctx))
                        } else {
                            clearCache.launch(Intent(StorageManager.ACTION_CLEAR_APP_CACHE))
                        }
                    }) { Text("Clear all app caches") }
                }
            }
        }

        // Honest tips
        Card {
            Column(Modifier.padding(20.dp).fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("What actually speeds a phone up", style = MaterialTheme.typography.titleMedium)
                listOf(
                    "Keep at least 15% of storage free. A nearly full phone is a slow phone.",
                    "Uninstall apps you don't use. Many run in the background even when closed.",
                    "Restart your phone about once a week.",
                    "Install system updates (Settings → System → Software update).",
                    "Drop live wallpapers and heavy home-screen widgets.",
                    "Speed trick: Developer options → set the 3 animation scales to 0.5x.",
                ).forEach { Text("•  $it", style = MaterialTheme.typography.bodyMedium) }
            }
        }
    }
}
