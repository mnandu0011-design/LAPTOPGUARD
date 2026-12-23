package com.laptopguard.app.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.AssistChip
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import com.google.android.gms.maps.CameraUpdateFactory
import com.google.android.gms.maps.model.BitmapDescriptorFactory
import com.google.android.gms.maps.model.LatLng
import com.google.maps.android.compose.Circle
import com.google.maps.android.compose.GoogleMap
import com.google.maps.android.compose.MapProperties
import com.google.maps.android.compose.MapType
import com.google.maps.android.compose.MapUiSettings
import com.google.maps.android.compose.Marker
import com.google.maps.android.compose.Polyline
import com.google.maps.android.compose.rememberCameraPositionState
import com.google.maps.android.compose.rememberMarkerState
import com.laptopguard.app.logic.MapModel
import java.time.Instant

private val mapTypes = listOf(MapType.NORMAL to "Normal", MapType.SATELLITE to "Satellite", MapType.HYBRID to "Hybrid", MapType.TERRAIN to "Terrain")

@Composable
fun MapScreen(vm: AppViewModel, onOpenDetail: (String) -> Unit) {
    val devicesLoad by vm.devices.collectAsState()
    val overview by vm.overview.collectAsState()
    val selectedId by vm.selectedId.collectAsState()
    val history by vm.history.collectAsState()
    var typeIndex by rememberSaveable { mutableStateOf(0) }

    val devices = devicesLoad.data.orEmpty()
    val markers = remember(devices) { MapModel.deviceMarkers(devices, Instant.now()) }
    val sightings = remember(devices, overview.data) { MapModel.sightings(devices, overview.data, Instant.now()) }
    val selectedMarker = markers.firstOrNull { it.deviceId == selectedId }
    val selectedDevice = devices.firstOrNull { it.id == selectedId }
    val trail = history[selectedId]?.data.orEmpty().reversed().map { LatLng(it.latitude, it.longitude) }

    val camera = rememberCameraPositionState()
    // Focus: selected laptop if it has a location, otherwise the first laptop that has one. Never a made-up point.
    val focus = selectedMarker ?: if (selectedId == null) markers.firstOrNull() else null
    LaunchedEffect(focus?.deviceId, focus?.lat, focus?.lng) {
        focus?.let { camera.animate(CameraUpdateFactory.newLatLngZoom(LatLng(it.lat, it.lng), 15f)) }
    }

    Box(Modifier.fillMaxSize()) {
        GoogleMap(
            modifier = Modifier.fillMaxSize(),
            cameraPositionState = camera,
            properties = MapProperties(mapType = mapTypes[typeIndex].first),
            uiSettings = MapUiSettings(zoomControlsEnabled = true, zoomGesturesEnabled = true, mapToolbarEnabled = false),
        ) {
            markers.forEach { m ->
                val pos = LatLng(m.lat, m.lng)
                Marker(
                    state = rememberMarkerState(key = "${m.deviceId}@${m.lat},${m.lng}", position = pos),
                    title = m.title,
                    snippet = m.snippet,
                    icon = BitmapDescriptorFactory.defaultMarker(if (m.isDemo) BitmapDescriptorFactory.HUE_VIOLET else BitmapDescriptorFactory.HUE_AZURE),
                    onClick = { vm.selectDevice(m.deviceId); false },
                )
                m.accuracyM?.let {
                    Circle(center = pos, radius = it, fillColor = Color(0x221E88E5), strokeColor = Color(0xFF1E88E5), strokeWidth = 2f)
                }
            }
            sightings.forEach { s ->
                val pos = LatLng(s.lat, s.lng)
                Marker(
                    state = rememberMarkerState(key = s.key, position = pos),
                    title = s.title,
                    snippet = s.snippet,
                    icon = BitmapDescriptorFactory.defaultMarker(BitmapDescriptorFactory.HUE_ORANGE),
                )
                s.accuracyM?.let {
                    Circle(center = pos, radius = it, fillColor = Color(0x22FB8C00), strokeColor = Color(0xFFFB8C00), strokeWidth = 2f)
                }
            }
            if (trail.size >= 2) Polyline(points = trail, color = Color(0xFF1E88E5), width = 6f)
        }

        Column(Modifier.align(Alignment.TopStart).fillMaxWidth().padding(8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                items(devices, key = { it.id }) { d ->
                    val has = d.latestLocation != null
                    FilterChip(
                        selected = d.id == selectedId,
                        onClick = { vm.selectDevice(d.id) },
                        label = { Text(MapModel.displayName(d) + if (d.isDemo) " (DEMO)" else if (!has) " · no location" else "") },
                    )
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                AssistChip(onClick = { typeIndex = (typeIndex + 1) % mapTypes.size }, label = { Text("Map: ${mapTypes[typeIndex].second}") })
                if (selectedDevice != null) AssistChip(onClick = { onOpenDetail(selectedDevice.id) }, label = { Text("Details") })
            }
            val message = when {
                devicesLoad.data == null && devicesLoad.error != null -> "Could not load laptops: ${devicesLoad.error}"
                devicesLoad.data == null -> "Loading…"
                devices.isEmpty() -> "No laptops registered. Nothing to show."
                selectedDevice != null && selectedMarker == null -> "No location reported yet for ${MapModel.displayName(selectedDevice)}."
                markers.isEmpty() -> "No location reported yet. No laptop has reported a position, so none is shown (nothing is estimated)."
                else -> null
            }
            if (message != null) {
                Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                    Text(message, Modifier.padding(12.dp), style = MaterialTheme.typography.bodyMedium)
                }
            }
        }

        Card(
            Modifier.align(Alignment.BottomStart).padding(8.dp).fillMaxWidth(0.72f),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        ) {
            Column(Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text("Blue / purple (DEMO) pin: laptop's own reported location", style = MaterialTheme.typography.labelSmall)
                Text("Orange pin: ${MapModel.SIGHTING_DISCLAIMER}", style = MaterialTheme.typography.labelSmall)
                Text("Shaded circle: reported accuracy. Line: location history of the selected laptop.", style = MaterialTheme.typography.labelSmall)
            }
        }
    }
}
