package com.laptopguard.app.ui

import android.app.Application
import android.content.Intent
import android.os.Build
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.laptopguard.app.BuildConfig
import com.laptopguard.app.ble.DetectorService
import com.laptopguard.app.data.ApiClient
import com.laptopguard.app.data.ApiResult
import com.laptopguard.app.data.BleOverview
import com.laptopguard.app.data.Device
import com.laptopguard.app.data.LocationFix
import com.laptopguard.app.data.SecureStore
import com.laptopguard.app.data.UserDto
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class Load<T>(val loading: Boolean = false, val data: T? = null, val error: String? = null)

data class LoginUi(val busy: Boolean = false, val error: String? = null)

data class DetectorUi(
    val registered: Boolean = false,
    val label: String? = null,
    val detectorId: String? = null,
    val consentAtMillis: Long? = null,
    val shareLocation: Boolean = false,
    val busy: Boolean = false,
    val error: String? = null,
    val notice: String? = null,
)

class AppViewModel(app: Application) : AndroidViewModel(app) {
    private val store = SecureStore(app)
    private val api = ApiClient(BuildConfig.LAPTOPGUARD_API_URL) { store.jwt }
    val apiUrl: String = BuildConfig.LAPTOPGUARD_API_URL

    private val _user = MutableStateFlow(store.loadUser())
    val user: StateFlow<UserDto?> = _user.asStateFlow()

    private val _loginUi = MutableStateFlow(LoginUi())
    val loginUi: StateFlow<LoginUi> = _loginUi.asStateFlow()

    private val _sessionNotice = MutableStateFlow<String?>(null)
    val sessionNotice: StateFlow<String?> = _sessionNotice.asStateFlow()

    private val _devices = MutableStateFlow(Load<List<Device>>())
    val devices: StateFlow<Load<List<Device>>> = _devices.asStateFlow()

    private val _overview = MutableStateFlow(Load<BleOverview>())
    val overview: StateFlow<Load<BleOverview>> = _overview.asStateFlow()

    private val _history = MutableStateFlow<Map<String, Load<List<LocationFix>>>>(emptyMap())
    val history: StateFlow<Map<String, Load<List<LocationFix>>>> = _history.asStateFlow()

    private val _selectedId = MutableStateFlow<String?>(null)
    val selectedId: StateFlow<String?> = _selectedId.asStateFlow()

    private val _detector = MutableStateFlow(readDetector())
    val detector: StateFlow<DetectorUi> = _detector.asStateFlow()

    private fun readDetector() = DetectorUi(
        registered = store.detectorToken != null,
        label = store.detectorLabel,
        detectorId = store.detectorId,
        consentAtMillis = store.consentAtMillis,
        shareLocation = store.shareLocation,
    )

    /** Returns true when the failure was a 401 and the session has been dropped. */
    private fun handleAuth(f: ApiResult.Failure): Boolean {
        if (f.httpStatus == 401) {
            signOutLocal("Session expired or rejected. Please sign in again.")
            return true
        }
        return false
    }

    fun login(email: String, password: String) {
        if (email.isBlank() || password.isEmpty()) {
            _loginUi.value = LoginUi(error = "Enter email and password.")
            return
        }
        viewModelScope.launch {
            _loginUi.value = LoginUi(busy = true)
            when (val r = api.login(email.trim(), password)) {
                is ApiResult.Success -> {
                    store.saveSession(r.data.token, r.data.user)
                    _sessionNotice.value = null
                    _loginUi.value = LoginUi()
                    _user.value = r.data.user
                    _detector.value = readDetector()
                    refreshAll()
                }
                is ApiResult.Failure -> _loginUi.value = LoginUi(error = "${r.message} (${r.code})")
            }
        }
    }

    fun refreshAll() {
        viewModelScope.launch {
            val d = async { refreshDevices() }
            val o = async { refreshOverview() }
            d.await(); o.await()
        }
    }

    private suspend fun refreshDevices() {
        _devices.update { it.copy(loading = true, error = null) }
        when (val r = api.devices()) {
            is ApiResult.Success -> {
                _devices.value = Load(data = r.data)
            }
            is ApiResult.Failure -> if (!handleAuth(r)) _devices.update { it.copy(loading = false, error = "${r.message} (${r.code})") }
        }
    }

    private suspend fun refreshOverview() {
        _overview.update { it.copy(loading = true, error = null) }
        when (val r = api.bleOverview()) {
            is ApiResult.Success -> _overview.value = Load(data = r.data)
            is ApiResult.Failure -> if (!handleAuth(r)) _overview.update { it.copy(loading = false, error = "${r.message} (${r.code})") }
        }
    }

    fun selectDevice(id: String?) {
        _selectedId.value = id
        if (id != null) loadHistory(id)
    }

    fun loadHistory(id: String) {
        viewModelScope.launch {
            _history.update { it + (id to Load(loading = true, data = it[id]?.data)) }
            when (val r = api.locations(id, 100)) {
                is ApiResult.Success -> _history.update { it + (id to Load(data = r.data)) }
                is ApiResult.Failure -> if (!handleAuth(r)) {
                    _history.update { it + (id to Load(data = it[id]?.data, error = "${r.message} (${r.code})")) }
                }
            }
        }
    }

    fun registerDetector(shareLocation: Boolean) {
        viewModelScope.launch {
            _detector.update { it.copy(busy = true, error = null, notice = null) }
            val label = "${Build.MANUFACTURER} ${Build.MODEL}".trim()
            when (val r = api.registerDetector(label)) {
                is ApiResult.Success -> {
                    if (!r.data.token.startsWith("lgd_")) {
                        _detector.update { it.copy(busy = false, error = "Server returned an unexpected detector token; not saved.") }
                    } else {
                        store.saveDetector(r.data.id, r.data.token, r.data.label ?: label, System.currentTimeMillis(), shareLocation)
                        _detector.value = readDetector()
                    }
                }
                is ApiResult.Failure -> if (!handleAuth(r)) _detector.update { it.copy(busy = false, error = "${r.message} (${r.code})") }
            }
        }
    }

    fun setShareLocation(share: Boolean) {
        store.shareLocation = share
        _detector.value = readDetector().copy(notice = "Takes full effect for background scanning after you stop and start scanning again.")
    }

    fun revokeDetector() {
        val id = store.detectorId ?: return
        viewModelScope.launch {
            _detector.update { it.copy(busy = true, error = null, notice = null) }
            when (val r = api.revokeDetector(id)) {
                is ApiResult.Success -> {
                    stopService()
                    store.clearDetector()
                    _detector.value = readDetector().copy(notice = "Detector revoked on the server and removed from this phone.")
                    refreshOverview()
                }
                is ApiResult.Failure -> {
                    if (handleAuth(r)) return@launch
                    if (r.httpStatus == 404) {
                        stopService()
                        store.clearDetector()
                        _detector.value = readDetector().copy(notice = "The server no longer knows this detector (404); local data removed.")
                    } else {
                        _detector.update { it.copy(busy = false, error = "Revoke failed, detector still active: ${r.message} (${r.code})") }
                    }
                }
            }
        }
    }

    fun stopService() {
        getApplication<Application>().stopService(Intent(getApplication(), DetectorService::class.java))
    }

    fun logout() {
        viewModelScope.launch {
            api.logout() // best effort; local sign-out happens regardless
            signOutLocal(null)
        }
    }

    private fun signOutLocal(notice: String?) {
        getApplication<Application>().stopService(Intent(getApplication(), DetectorService::class.java))
        store.clearAll()
        _user.value = null
        _devices.value = Load()
        _overview.value = Load()
        _history.value = emptyMap()
        _selectedId.value = null
        _detector.value = readDetector()
        _sessionNotice.value = notice
    }
}
