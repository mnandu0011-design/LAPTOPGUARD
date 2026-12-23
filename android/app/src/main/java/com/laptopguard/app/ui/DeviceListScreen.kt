package com.laptopguard.app.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.laptopguard.app.data.Device
import com.laptopguard.app.logic.Connection
import com.laptopguard.app.logic.MapModel
import com.laptopguard.app.logic.SerialMask
import com.laptopguard.app.logic.TimeFormat
import com.laptopguard.app.logic.Tone
import com.laptopguard.app.logic.TrackingStatus
import com.laptopguard.app.logic.VerificationStatus
import java.time.Instant

@Composable
fun DeviceListScreen(vm: AppViewModel, onOpen: (String) -> Unit) {
    val state by vm.devices.collectAsState()
    val s = state
    val list = s.data
    Column(Modifier.fillMaxSize()) {
        Header("My laptops") {
            IconButton(onClick = { vm.refreshAll() }) { Icon(Icons.Filled.Refresh, contentDescription = "Refresh") }
        }
        when {
            list == null && s.error != null -> ErrorBanner(s.error, onRetry = { vm.refreshAll() })
            list == null -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
            else -> {
                if (s.error != null) ErrorBanner("Showing older data. ${s.error}", onRetry = { vm.refreshAll() })
                if (list.isEmpty()) {
                    Text("No laptops are registered to this account.", Modifier.padding(16.dp))
                } else {
                    LazyColumn(
                        contentPadding = androidx.compose.foundation.layout.PaddingValues(16.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        items(list, key = { it.id }) { d -> DeviceCard(d, onClick = { onOpen(d.id) }) }
                    }
                }
            }
        }
    }
}

@Composable
fun DeviceCard(d: Device, onClick: () -> Unit) {
    val now = Instant.now()
    val tracking = TrackingStatus.from(d.tracking?.status)
    val conn = Connection.from(d.tracking?.connection)
    val ver = VerificationStatus.from(d.verificationStatus)
    Card(Modifier.fillMaxWidth().clickable(onClick = onClick)) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(MapModel.displayName(d), style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                if (d.isDemo) StatusChip("DEMO", Tone.DEMO)
            }
            Text(listOfNotNull(d.brand, d.model).joinToString(" ").ifBlank { "Brand/model not reported" })
            Text("Serial: ${SerialMask.mask(d.serialNumber)}", style = MaterialTheme.typography.bodySmall)
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                StatusChip("Verification: ${VerificationStatus.chipText(d.verificationStatus)}", ver.tone)
            }
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                StatusChip(tracking.label, tracking.tone)
                StatusChip(conn.label, conn.tone)
            }
            Text(
                "Last seen: " + (d.tracking?.lastAgentSeenAt?.let { TimeFormat.relative(it, now) } ?: "never reported"),
                style = MaterialTheme.typography.bodySmall,
            )
        }
    }
}
