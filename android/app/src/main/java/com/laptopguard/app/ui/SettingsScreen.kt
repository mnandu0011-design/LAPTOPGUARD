package com.laptopguard.app.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.laptopguard.app.logic.TimeFormat
import java.time.Instant

@Composable
fun SettingsScreen(vm: AppViewModel) {
    val user by vm.user.collectAsState()
    val det by vm.detector.collectAsState()
    var confirmRevoke by remember { mutableStateOf(false) }
    var confirmLogout by remember { mutableStateOf(false) }

    Column(Modifier.fillMaxSize()) {
        Header("Settings")
        Column(Modifier.verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            LabeledRow("Signed in as", user?.let { it.displayName?.let { n -> "$n (${it.email})" } ?: it.email } ?: "-")
            LabeledRow("Server", vm.apiUrl)
            HorizontalDivider()
            Text("Detector consent", style = MaterialTheme.typography.titleMedium)
            if (det.registered) {
                LabeledRow("Consent", "Given on " + TimeFormat.absolute(det.consentAtMillis?.let { Instant.ofEpochMilli(it) }))
                LabeledRow("Detector", det.label ?: "-")
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Switch(checked = det.shareLocation, onCheckedChange = { vm.setShareLocation(it) })
                    Text("Share my location with detections", Modifier.weight(1f))
                }
                det.error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
                OutlinedButton(onClick = { confirmRevoke = true }, enabled = !det.busy, modifier = Modifier.fillMaxWidth()) {
                    Text(if (det.busy) "Working…" else "Revoke detector")
                }
            } else {
                Text("No consent recorded: this phone is not registered as a detector.")
                det.error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
            }
            det.notice?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
            HorizontalDivider()
            Button(onClick = { confirmLogout = true }, modifier = Modifier.fillMaxWidth()) { Text("Log out") }
        }
    }

    if (confirmRevoke) {
        AlertDialog(
            onDismissRequest = { confirmRevoke = false },
            title = { Text("Revoke detector?") },
            text = { Text("The server will stop accepting detections from this phone and scanning will stop. You can register again later.") },
            confirmButton = { TextButton(onClick = { confirmRevoke = false; vm.revokeDetector() }) { Text("Revoke") } },
            dismissButton = { TextButton(onClick = { confirmRevoke = false }) { Text("Cancel") } },
        )
    }
    if (confirmLogout) {
        AlertDialog(
            onDismissRequest = { confirmLogout = false },
            title = { Text("Log out?") },
            text = {
                Text(
                    "Scanning stops and this phone forgets its detector token. The detector is NOT revoked on the server; " +
                        "revoke it first if you want it disabled.",
                )
            },
            confirmButton = { TextButton(onClick = { confirmLogout = false; vm.logout() }) { Text("Log out") } },
            dismissButton = { TextButton(onClick = { confirmLogout = false }) { Text("Cancel") } },
        )
    }
}
