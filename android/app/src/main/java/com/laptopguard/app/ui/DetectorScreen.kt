package com.laptopguard.app.ui

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import com.laptopguard.app.ble.DetectorService
import com.laptopguard.app.ble.DetectorStatusHolder
import com.laptopguard.app.logic.BlePermissions
import com.laptopguard.app.logic.DetectorState

private fun missingRequired(ctx: Context): List<String> =
    BlePermissions.missing(BlePermissions.required(Build.VERSION.SDK_INT)) {
        ContextCompat.checkSelfPermission(ctx, it) == PackageManager.PERMISSION_GRANTED
    }

private fun startScanning(ctx: Context) {
    val missing = missingRequired(ctx)
    if (missing.isNotEmpty()) {
        DetectorStatusHolder.update { it.permissionDenied("Denied: " + missing.joinToString { p -> p.substringAfterLast('.') }) }
        return
    }
    try {
        ContextCompat.startForegroundService(ctx, DetectorService.startIntent(ctx))
    } catch (e: Exception) {
        DetectorStatusHolder.update { it.submitFailed("Could not start the foreground service: ${e.message}") }
    }
}

@Composable
fun DetectorScreen(vm: AppViewModel) {
    val ctx = LocalContext.current
    val det by vm.detector.collectAsState()
    val status by DetectorStatusHolder.status.collectAsState()
    var consent by rememberSaveable { mutableStateOf(false) }
    var share by rememberSaveable { mutableStateOf(false) }

    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
        startScanning(ctx)
    }

    Column(Modifier.fillMaxSize()) {
        Header("Detector mode")
        Column(Modifier.verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (!det.registered) {
                Text("Use this phone to help find laptops", style = MaterialTheme.typography.titleMedium)
                Text(
                    "When this phone hears a LaptopGuard laptop's Bluetooth beacon nearby, it sends the beacon's 32-character identifier " +
                        "and signal strength (RSSI) plus the time to the LaptopGuard server. If you also switch on location sharing below, " +
                        "it sends this PHONE's last known location (latitude, longitude, accuracy). It never sends contacts, messages, or " +
                        "other Bluetooth devices. A sighting shows where the phone was, not the laptop's GPS position. " +
                        "You can revoke this detector at any time in Settings.",
                )
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Switch(checked = consent, onCheckedChange = { consent = it })
                    Text("I understand and agree to share this data from this phone", Modifier.weight(1f))
                }
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Switch(checked = share, onCheckedChange = { share = it })
                    Text("Share my location with detections (optional, off by default)", Modifier.weight(1f))
                }
                det.error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
                Button(
                    onClick = { vm.registerDetector(share) },
                    enabled = consent && !det.busy,
                    modifier = Modifier.fillMaxWidth(),
                ) { Text(if (det.busy) "Registering…" else "Register this phone as a detector") }
            } else {
                Text("Registered as: ${det.label ?: "detector"}", style = MaterialTheme.typography.titleMedium)
                Text(
                    if (det.shareLocation) "Location sharing: ON. Each detection includes this phone's last location (if recent)."
                    else "Location sharing: OFF. Detections contain only the identifier, signal strength and time.",
                )
                Card(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text("Status", style = MaterialTheme.typography.labelMedium)
                        Text(status.statusLine(), style = MaterialTheme.typography.titleMedium)
                        status.detail?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
                    }
                }
                Text(
                    "Android needs Bluetooth scan permission and the Location permission with system Location switched on to deliver " +
                        "Bluetooth scan results. Granting it does not share your location; sharing is controlled only by the switch above.",
                    style = MaterialTheme.typography.bodySmall,
                )
                if (!status.active) {
                    Button(
                        onClick = {
                            if (missingRequired(ctx).isEmpty()) startScanning(ctx)
                            else launcher.launch(BlePermissions.requestable(Build.VERSION.SDK_INT).toTypedArray())
                        },
                        modifier = Modifier.fillMaxWidth(),
                    ) { Text("Start scanning") }
                } else {
                    OutlinedButton(onClick = { vm.stopService() }, modifier = Modifier.fillMaxWidth()) { Text("Stop scanning") }
                }
                if (status.state == DetectorState.PERMISSION_DENIED) {
                    OutlinedButton(
                        onClick = {
                            ctx.startActivity(
                                Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${ctx.packageName}"))
                                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                            )
                        },
                        modifier = Modifier.fillMaxWidth(),
                    ) { Text("Open app settings") }
                }
                det.notice?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
            }
        }
    }
}
