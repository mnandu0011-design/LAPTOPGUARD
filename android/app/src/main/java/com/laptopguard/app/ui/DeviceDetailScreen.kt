package com.laptopguard.app.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.laptopguard.app.logic.Connection
import com.laptopguard.app.logic.MapModel
import com.laptopguard.app.logic.SerialMask
import com.laptopguard.app.logic.TimeFormat
import com.laptopguard.app.logic.Tone
import com.laptopguard.app.logic.TrackingStatus
import com.laptopguard.app.logic.VerificationStatus
import java.time.Instant

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DeviceDetailScreen(vm: AppViewModel, id: String, onBack: () -> Unit, onShowMap: () -> Unit) {
    val devices by vm.devices.collectAsState()
    val history by vm.history.collectAsState()
    val device = devices.data?.firstOrNull { it.id == id }
    var sheet by remember { mutableStateOf(false) }
    LaunchedEffect(id) { vm.loadHistory(id) }
    val now = Instant.now()

    Column(Modifier.fillMaxSize()) {
        Header(device?.let { MapModel.displayName(it) } ?: "Laptop", onBack = onBack)
        if (device == null) {
            Text("This laptop is not in the loaded list.", Modifier.padding(16.dp))
            return@Column
        }
        Column(Modifier.verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            if (device.isDemo) StatusChip("DEMO device: data is not from a real laptop", Tone.DEMO)
            LabeledRow("Brand / model", listOfNotNull(device.brand, device.model).joinToString(" ").ifBlank { "not reported" })
            LabeledRow("Serial", SerialMask.mask(device.serialNumber))
            HorizontalDivider()
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                StatusChip("Verification: ${VerificationStatus.chipText(device.verificationStatus)}", VerificationStatus.from(device.verificationStatus).tone)
            }
            LabeledRow("Method", device.verificationMethod ?: "not reported")
            LabeledRow("Verified on", device.verificationDate?.let { TimeFormat.absolute(TimeFormat.parse(it)) } ?: "not reported")
            HorizontalDivider()
            val t = TrackingStatus.from(device.tracking?.status)
            val c = Connection.from(device.tracking?.connection)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { StatusChip(t.label, t.tone); StatusChip(c.label, c.tone) }
            LabeledRow("Agent last seen", device.tracking?.lastAgentSeenAt?.let { TimeFormat.relative(it, now) } ?: "never reported")
            LabeledRow("Sleep status", device.tracking?.sleepStatus ?: "not reported")
            LabeledRow("Bluetooth", device.bluetoothStatus ?: "not reported")
            LabeledRow("Wi-Fi", device.wifiStatus ?: "not reported")
            HorizontalDivider()
            val loc = device.latestLocation
            if (loc == null) {
                Text("No location reported yet", style = MaterialTheme.typography.titleSmall)
            } else {
                LabeledRow("Latest location", "%.5f, %.5f".format(java.util.Locale.US, loc.latitude, loc.longitude))
                LabeledRow("Source / accuracy", "${loc.source ?: "unknown"} · ${MapModel.accuracyText(loc.accuracyM)}")
                LabeledRow("Recorded", TimeFormat.relative(loc.recordedAt, now))
                if (device.tracking?.approximate == true) Text("This position is approximate.")
            }
            val det = device.latestDetection
            if (det != null) {
                Text(MapModel.SIGHTING_DISCLAIMER, style = MaterialTheme.typography.labelMedium)
                LabeledRow("Last detector sighting", (det.detectedAt?.let { TimeFormat.relative(it, now) } ?: "time unknown") + (det.rssi?.let { " · RSSI $it dBm" } ?: ""))
            }
            Button(onClick = onShowMap, enabled = loc != null, modifier = Modifier.fillMaxWidth()) { Text("Show on map") }
            OutlinedButton(onClick = { sheet = true }, modifier = Modifier.fillMaxWidth()) { Text("Recent locations") }
        }
    }

    if (sheet) {
        val h = history[id]
        ModalBottomSheet(onDismissRequest = { sheet = false }, sheetState = rememberModalBottomSheetState()) {
            Column(Modifier.padding(horizontal = 16.dp)) {
                Text("Recent locations (newest first)", style = MaterialTheme.typography.titleMedium)
                val rows = h?.data
                val err = h?.error
                when {
                    h == null || (h.loading && rows == null) -> Text("Loading…", Modifier.padding(vertical = 16.dp))
                    rows == null && err != null -> Text(err, color = MaterialTheme.colorScheme.error, modifier = Modifier.padding(vertical = 16.dp))
                    rows.isNullOrEmpty() -> Text("No location reported yet", Modifier.padding(vertical = 16.dp))
                    else -> LazyColumn(Modifier.padding(bottom = 24.dp)) {
                        itemsIndexed(rows.orEmpty()) { _, f ->
                            Column(Modifier.padding(vertical = 8.dp)) {
                                Text("%.5f, %.5f".format(java.util.Locale.US, f.latitude, f.longitude) + if (f.isDemo) "  (DEMO)" else "")
                                Text(
                                    "${f.source ?: "unknown"} · ${MapModel.accuracyText(f.accuracyM)} · ${TimeFormat.absolute(TimeFormat.parse(f.recordedAt))}",
                                    style = MaterialTheme.typography.bodySmall,
                                )
                            }
                            HorizontalDivider()
                        }
                    }
                }
            }
        }
    }
}
