package com.laptopguard.app.ble

import android.Manifest
import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothManager
import android.bluetooth.le.BluetoothLeScanner
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanFilter
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.location.Location
import android.os.Build
import android.os.IBinder
import android.os.SystemClock
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import androidx.core.location.LocationManagerCompat
import com.google.android.gms.location.LocationServices
import com.laptopguard.app.BuildConfig
import com.laptopguard.app.R
import com.laptopguard.app.data.ApiClient
import com.laptopguard.app.data.ApiResult
import com.laptopguard.app.data.DetectionRequest
import com.laptopguard.app.data.SecureStore
import com.laptopguard.app.logic.BleIdentifier
import com.laptopguard.app.logic.BlePermissions
import com.laptopguard.app.logic.DetectionDeduper
import com.laptopguard.app.logic.DetectorStatus
import com.laptopguard.app.logic.TimeFormat
import com.laptopguard.app.ui.MainActivity
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await
import java.time.Instant

class DetectorService : Service() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private lateinit var store: SecureStore
    private lateinit var api: ApiClient
    private val deduper = DetectionDeduper()
    private var scanner: BluetoothLeScanner? = null
    private var scanRunning = false

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        store = SecureStore(this)
        api = ApiClient(BuildConfig.LAPTOPGUARD_API_URL) { null }
        val nm = getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(
            NotificationChannel(CHANNEL_ID, getString(R.string.detector_channel_name), NotificationManager.IMPORTANCE_LOW),
        )
        ContextCompat.registerReceiver(this, btReceiver, IntentFilter(BluetoothAdapter.ACTION_STATE_CHANGED), ContextCompat.RECEIVER_NOT_EXPORTED)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopSelf()
            return START_NOT_STICKY
        }
        // Must call startForeground promptly after startForegroundService().
        try {
            ServiceCompat.startForeground(this, NOTIFICATION_ID, buildNotification(), foregroundType())
        } catch (e: Exception) {
            DetectorStatusHolder.update { it.permissionDenied("Could not start foreground service: ${e.message}") }
            stopSelf()
            return START_NOT_STICKY
        }
        if (store.detectorToken == null) {
            DetectorStatusHolder.update { it.copy(detail = "No detector registered. Register in Detector mode first.", active = false) }
            stopSelf()
            return START_NOT_STICKY
        }
        beginScan()
        return START_NOT_STICKY
    }

    private fun hasPermission(p: String) = ContextCompat.checkSelfPermission(this, p) == PackageManager.PERMISSION_GRANTED

    private fun foregroundType(): Int {
        if (Build.VERSION.SDK_INT < 29) return 0
        var t = 0
        if (Build.VERSION.SDK_INT >= 30) t = t or ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE
        if (store.shareLocation && hasPermission(Manifest.permission.ACCESS_FINE_LOCATION)) {
            t = t or ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION
        }
        return if (t == 0) ServiceInfo.FOREGROUND_SERVICE_TYPE_MANIFEST else t
    }

    private fun buildNotification(): Notification {
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        val stop = PendingIntent.getService(this, 1, stopIntent(this), PendingIntent.FLAG_IMMUTABLE)
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(getString(R.string.detector_notification_title))
            .setContentText(getString(R.string.detector_notification_text))
            .setContentIntent(open)
            .addAction(0, getString(R.string.detector_notification_stop), stop)
            .setOngoing(true)
            .build()
    }

    @SuppressLint("MissingPermission")
    private fun beginScan() {
        if (scanRunning) return
        if (!packageManager.hasSystemFeature(PackageManager.FEATURE_BLUETOOTH_LE)) {
            DetectorStatusHolder.update { it.bluetoothUnsupported() }
            stopSelf(); return
        }
        val adapter = getSystemService(BluetoothManager::class.java)?.adapter
        if (adapter == null) {
            DetectorStatusHolder.update { it.bluetoothUnsupported() }
            stopSelf(); return
        }
        val missing = BlePermissions.missing(BlePermissions.required(Build.VERSION.SDK_INT)) { hasPermission(it) }
        if (missing.isNotEmpty()) {
            DetectorStatusHolder.update { it.permissionDenied("Missing: " + missing.joinToString { p -> p.substringAfterLast('.') }) }
            stopSelf(); return
        }
        if (!adapter.isEnabled) {
            // Stay alive: btReceiver restarts the scan when Bluetooth turns on.
            DetectorStatusHolder.update { it.bluetoothDisabled() }
            return
        }
        val lm = getSystemService(Context.LOCATION_SERVICE) as android.location.LocationManager
        if (!LocationManagerCompat.isLocationEnabled(lm)) {
            DetectorStatusHolder.update { it.permissionDenied("System Location is switched off. Android requires it for BLE scan results.") }
            stopSelf(); return
        }
        val sc = adapter.bluetoothLeScanner
        if (sc == null) {
            DetectorStatusHolder.update { it.bluetoothDisabled() }
            return
        }
        // Zero-filled data + zero mask of 16 bytes: matches company id 0xFFFF with a payload of >= 16 bytes.
        // The exact-16-byte rule is enforced in software in handleResult().
        val filter = ScanFilter.Builder()
            .setManufacturerData(BleIdentifier.MANUFACTURER_ID, ByteArray(BleIdentifier.PAYLOAD_LENGTH), ByteArray(BleIdentifier.PAYLOAD_LENGTH))
            .build()
        val settings = ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_BALANCED).build()
        try {
            sc.startScan(listOf(filter), settings, callback)
            scanner = sc
            scanRunning = true
            DetectorStatusHolder.update { it.scanStartRequested() }
        } catch (e: SecurityException) {
            DetectorStatusHolder.update { it.permissionDenied("SecurityException: ${e.message}") }
            stopSelf()
        } catch (e: IllegalStateException) {
            DetectorStatusHolder.update { it.copy(detail = "Could not start scan: ${e.message}", active = false) }
        }
    }

    @SuppressLint("MissingPermission")
    private fun endScan() {
        if (!scanRunning) return
        try { scanner?.stopScan(callback) } catch (e: Exception) { }
        scanRunning = false
        scanner = null
    }

    private val callback = object : ScanCallback() {
        override fun onScanResult(callbackType: Int, result: ScanResult) = handleResult(result)

        override fun onBatchScanResults(results: MutableList<ScanResult>) {
            results.forEach { handleResult(it) }
        }

        override fun onScanFailed(errorCode: Int) {
            scanRunning = false
            DetectorStatusHolder.update { it.scanFailed(errorCode) }
        }
    }

    private fun handleResult(result: ScanResult) {
        DetectorStatusHolder.update { it.scanResultSeen() } // a real advertisement was delivered
        val data = result.scanRecord?.getManufacturerSpecificData(BleIdentifier.MANUFACTURER_ID)
        val identifier = BleIdentifier.fromManufacturerData(data) ?: return // not exactly 16 bytes
        if (!deduper.shouldSubmit(identifier, SystemClock.elapsedRealtime())) return
        val rssi = result.rssi
        scope.launch { submit(identifier, rssi) }
    }

    private suspend fun submit(identifier: String, rssi: Int) {
        val token = store.detectorToken ?: return
        val loc = if (store.shareLocation && hasPermission(Manifest.permission.ACCESS_FINE_LOCATION)) lastFix() else null
        val req = DetectionRequest(
            identifier = identifier,
            latitude = loc?.latitude, longitude = loc?.longitude,
            accuracyM = loc?.takeIf { it.hasAccuracy() }?.accuracy?.toDouble(),
            rssi = rssi,
            detectedAt = TimeFormat.formatUtc(Instant.now()),
        )
        when (val r = api.postDetection(token, req)) {
            is ApiResult.Success -> DetectorStatusHolder.update { it.submitted() }
            is ApiResult.Failure -> DetectorStatusHolder.update {
                it.submitFailed(DetectorStatus.describeSubmitFailure(r.code, r.httpStatus, r.message))
            }
        }
    }

    /** The phone's last fused fix, only if recent. Never invents a location. */
    @SuppressLint("MissingPermission")
    private suspend fun lastFix(): Location? = try {
        val loc = LocationServices.getFusedLocationProviderClient(this).lastLocation.await()
        val ageMs = loc?.let { (SystemClock.elapsedRealtimeNanos() - it.elapsedRealtimeNanos) / 1_000_000L }
        if (loc != null && ageMs != null && BlePermissions.isFreshFix(ageMs)) loc else null
    } catch (e: Exception) {
        null
    }

    private val btReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            when (intent.getIntExtra(BluetoothAdapter.EXTRA_STATE, BluetoothAdapter.ERROR)) {
                BluetoothAdapter.STATE_OFF -> {
                    endScan()
                    DetectorStatusHolder.update { it.bluetoothDisabled() }
                }
                BluetoothAdapter.STATE_ON -> beginScan()
            }
        }
    }

    override fun onDestroy() {
        endScan()
        try { unregisterReceiver(btReceiver) } catch (e: Exception) { }
        scope.cancel()
        DetectorStatusHolder.update { it.stopped() }
        super.onDestroy()
    }

    companion object {
        const val ACTION_START = "com.laptopguard.app.action.START"
        const val ACTION_STOP = "com.laptopguard.app.action.STOP"
        private const val CHANNEL_ID = "detector"
        private const val NOTIFICATION_ID = 42

        fun startIntent(ctx: Context) = Intent(ctx, DetectorService::class.java).setAction(ACTION_START)
        fun stopIntent(ctx: Context) = Intent(ctx, DetectorService::class.java).setAction(ACTION_STOP)
    }
}
