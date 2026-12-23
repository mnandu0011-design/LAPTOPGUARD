package com.laptopguard.app.ble

import com.laptopguard.app.logic.DetectorStatus
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

/** Process-wide live status, written by the service/UI from real events only. */
object DetectorStatusHolder {
    private val _status = MutableStateFlow(DetectorStatus())
    val status: StateFlow<DetectorStatus> = _status.asStateFlow()

    fun update(transform: (DetectorStatus) -> DetectorStatus) {
        _status.update(transform)
    }
}
