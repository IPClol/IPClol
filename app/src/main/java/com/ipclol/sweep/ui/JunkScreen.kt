package com.ipclol.sweep.ui

import android.os.Build
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.ipclol.sweep.JunkItem
import com.ipclol.sweep.JunkKind
import com.ipclol.sweep.JunkScanner
import com.ipclol.sweep.Perms
import com.ipclol.sweep.size
import kotlinx.coroutines.launch

@Composable
fun JunkScreen(modifier: Modifier, resumes: Int) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var permTick by remember { mutableIntStateOf(0) }
    val hasAccess = remember(resumes, permTick) { Perms.hasFilesAccess(ctx) }
    val legacyAsk = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { permTick++ }

    if (!hasAccess) {
        PermissionCard(
            title = "Let Sweep look for junk",
            why = "To find leftover installers, temp files and empty folders, Sweep needs access to your files. " +
                "It only deletes what you tick, after you confirm.",
            button = "Allow file access",
            onGrant = {
                if (Build.VERSION.SDK_INT >= 30) ctx.startActivity(Perms.filesAccessIntent(ctx))
                else legacyAsk.launch(Perms.legacyStoragePerms)
            },
            modifier = modifier,
        )
        return
    }

    var items by remember { mutableStateOf<List<JunkItem>?>(null) }
    var rescan by remember { mutableIntStateOf(0) }
    val unticked = remember { mutableStateListOf<String>() }  // paths you un-ticked
    val ticked = remember { mutableStateListOf<String>() }    // paths you ticked that are off by default
    var confirm by remember { mutableStateOf(false) }
    var deleting by remember { mutableStateOf(false) }

    LaunchedEffect(rescan) {
        items = null
        unticked.clear(); ticked.clear()
        items = JunkScanner.scan()
    }

    fun isSel(i: JunkItem): Boolean {
        val p = i.file.absolutePath
        return if (i.kind.selectedByDefault) p !in unticked else p in ticked
    }
    fun toggle(i: JunkItem) {
        val p = i.file.absolutePath
        val list = if (i.kind.selectedByDefault) unticked else ticked
        if (p in list) list.remove(p) else list.add(p)
    }

    val all = items
    if (all == null || deleting) {
        Box(modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                CircularProgressIndicator()
                Spacer(Modifier.padding(8.dp))
                Text(if (deleting) "Deleting…" else "Scanning your storage…")
            }
        }
        return
    }

    val chosen = all.filter(::isSel)
    val chosenBytes = chosen.sumOf { it.size }

    if (confirm) {
        AlertDialog(
            onDismissRequest = { confirm = false },
            title = { Text("Delete ${chosen.size} item(s)?") },
            text = { Text("This frees ${ctx.size(chosenBytes)}. Deleted files don't go to a trash bin, they're gone.") },
            confirmButton = {
                TextButton(onClick = {
                    confirm = false
                    deleting = true
                    scope.launch {
                        val (n, bytes) = JunkScanner.delete(chosen)
                        deleting = false
                        Toast.makeText(ctx, "Deleted $n item(s), freed ${ctx.size(bytes)}", Toast.LENGTH_LONG).show()
                        rescan++
                    }
                }) { Text("Delete") }
            },
            dismissButton = { TextButton(onClick = { confirm = false }) { Text("Cancel") } },
        )
    }

    Column(modifier.fillMaxSize()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text("Found ${ctx.size(all.sumOf { it.size })} of junk", style = MaterialTheme.typography.titleLarge)
            Text("Big files are left un-ticked: look before you delete those.", style = MaterialTheme.typography.bodyMedium)
            TextButton(onClick = { rescan++ }) { Text("Scan again") }
        }
        HorizontalDivider()
        LazyColumn(Modifier.weight(1f)) {
            JunkKind.entries.forEach { kind ->
                val group = all.filter { it.kind == kind }
                if (group.isEmpty()) return@forEach
                item(key = "h_${kind.name}") {
                    Column(Modifier.padding(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 4.dp)) {
                        Row {
                            Text(kind.title, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                            Text("${group.size} · ${ctx.size(group.sumOf { it.size })}")
                        }
                        Text(kind.about, style = MaterialTheme.typography.bodySmall)
                    }
                }
                items(group, key = { it.file.absolutePath }) { item ->
                    Row(
                        Modifier.fillMaxWidth().clickable { toggle(item) }.padding(horizontal = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Checkbox(checked = isSel(item), onCheckedChange = { toggle(item) })
                        Column(Modifier.weight(1f)) {
                            Text(item.file.name, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(
                                item.file.parent?.substringAfter("/emulated/0") ?: "",
                                style = MaterialTheme.typography.bodySmall,
                                maxLines = 1, overflow = TextOverflow.Ellipsis,
                            )
                        }
                        Spacer(Modifier.width(8.dp))
                        if (item.kind != JunkKind.EMPTY) Text(ctx.size(item.size), Modifier.padding(end = 8.dp))
                    }
                }
            }
            if (all.isEmpty()) item { Text("No junk found. Spotless.", Modifier.padding(24.dp)) }
        }
        Button(
            enabled = chosen.isNotEmpty(),
            onClick = { confirm = true },
            modifier = Modifier.fillMaxWidth().padding(16.dp),
        ) { Text(if (chosen.isEmpty()) "Nothing selected" else "Delete ${chosen.size} item(s) · frees ${ctx.size(chosenBytes)}") }
    }
}
