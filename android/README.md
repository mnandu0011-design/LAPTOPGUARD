# LaptopGuard Android app

Kotlin + Jetpack Compose (Material 3) client for the LaptopGuard laptop tracking/recovery backend
(Node/Express). Package `com.laptopguard.app`, minSdk 26, targetSdk 34.

The app never invents data: no location → "No location reported yet"; failed requests show the error;
detector status only advances on real Bluetooth/HTTP events. Detector sightings are drawn in a different
colour (orange) and labelled *"Detector sighting: position of the detecting phone, not the laptop's GPS"*.

> **Build status:** this project was written without an Android SDK/Gradle plugin access and has **not been
> compiled or run**. See "Verification status" at the bottom. Expect to fix small compile errors on first build.

## 1. Gradle wrapper

`gradle/wrapper/gradle-wrapper.properties` points to Gradle **8.7**, but the binary `gradle-wrapper.jar`
and the `gradlew` scripts could not be downloaded here and are not included. Generate them once with a
local Gradle 8.7 install:

```
cd android && gradle wrapper --gradle-version 8.7
```

(or open the folder in Android Studio, which sets this up). Requires JDK 17 and Android SDK platform 34.

## 2. Configuration (`local.properties`)

`local.defaults.properties` (committed) holds only placeholders:

```
MAPS_API_KEY=DEFAULT_API_KEY
LAPTOPGUARD_API_URL=http://10.0.2.2:4000
```

Create `android/local.properties` (git-ignored; Android Studio adds `sdk.dir` itself) and override:

```
sdk.dir=/path/to/Android/Sdk
MAPS_API_KEY=your-real-key
LAPTOPGUARD_API_URL=http://10.0.2.2:4000
```

* The secrets-gradle-plugin injects `MAPS_API_KEY` as manifest placeholder `${MAPS_API_KEY}` and both values
  as `BuildConfig` fields. **Never commit a real key.**
* Cleartext `http://` is allowed **only in the debug build type** (`app/src/debug/res/xml/network_security_config.xml`).
  Release builds require an `https://` backend URL.

## 3. Google Maps API key

1. In Google Cloud Console create/select a project and **enable billing** (Maps requires a billing account, even within the free tier).
2. APIs & Services → Library → enable **Maps SDK for Android**.
3. Credentials → Create API key. Under *Application restrictions* choose **Android apps** and add:
   * package name `com.laptopguard.app`
   * the **SHA-1** (and, if you wish, SHA-256) fingerprint of the signing certificate. Get it with
     `./gradlew signingReport` (the `debug` variant shows the debug keystore fingerprints; add the release
     keystore's fingerprint separately for release builds).
4. Under *API restrictions* restrict the key to **Maps SDK for Android**.
5. Put the key in `local.properties`. If the map is blank/grey, check Logcat for `Authorization failure`
   (wrong package/SHA-1, API not enabled, or billing off).

## 4. Running

* **Emulator:** use a *Google APIs / Google Play* system image. `http://10.0.2.2:4000` reaches the host
  machine's backend. **BLE scanning does not work on emulators** (no radio): Detector mode will show an error
  or never reach SCANNING; use a physical phone for it.
* **Physical phone:** the phone cannot reach `10.0.2.2`. Set `LAPTOPGUARD_API_URL` to your computer's LAN IP
  (`http://192.168.x.y:4000`, debug build only) or an https URL, enable USB debugging, run from Android Studio
  or `./gradlew installDebug`. Backend must listen on `0.0.0.0` and the firewall must allow the port.
* Unit tests: `./gradlew testDebugUnitTest` (pure JVM tests in `app/src/test`).

## 5. Permission design (BLE)

* `BLUETOOTH_SCAN` (API 31+) is declared **without** `neverForLocation`. The app can optionally attach the
  phone's location to detections, so claiming "never derived from location" would be inaccurate. Consequence
  (Android rule): without that flag, scan results also require `ACCESS_FINE_LOCATION` granted and system
  Location switched on. The app therefore requests: API 26–30 → `ACCESS_FINE_LOCATION`; API 31+ →
  `BLUETOOTH_SCAN` + `ACCESS_FINE_LOCATION`; API 33+ also `POST_NOTIFICATIONS` (optional, notification display).
* **Holding the location permission is not sharing.** The location is read and sent only if the user turned
  on "Share my location with detections" *and* the permission is granted *and* the fused last fix is ≤ 5 min old.
  Otherwise the detection is sent without coordinates.
* Foreground service types: `connectedDevice` always (API 30+), plus `location` only while sharing is on.
  Toggling sharing while scanning is running only fully applies after stopping/starting scanning.
* Scan filter: manufacturer id `0xFFFF`, data/mask of 16 zero bytes (matches payload ≥ 16 bytes). Software then
  accepts **exactly** 16 bytes, hex-encodes (lowercase, 32 chars) and de-duplicates the same identifier for 10 s.
* Android has no "scan started" success callback. The status therefore stays `NOT TESTED` (with a note) until
  `onScanResult` fires, then `SCANNING`; `onScanFailed` shows its numeric code; after a 201 from the server it
  becomes `DETECTION SUBMITTED (n)`.
* Logout stops scanning and wipes local secrets (including the detector token) but does **not** revoke the
  detector on the server; use Settings → Revoke detector first.

## 6. Layout

```
app/src/main/java/com/laptopguard/app/
  data/   Models.kt, Envelope.kt (contract parsing), ApiClient.kt (OkHttp), SecureStore.kt (EncryptedSharedPreferences)
  logic/  pure Kotlin (no Android): BleIdentifier, SerialMask, StatusMapping, Dedupe, DetectorStatus, MapModel, TimeFormat, BlePermissions
  ble/    DetectorService (foreground scanner), DetectorStatusHolder
  ui/     Compose screens + AppViewModel
app/src/test/  JVM tests for data/ + logic/
```

## 7. MANUAL TEST CHECKLIST (physical phone + physical laptop required)

Setup: backend running; laptop agent installed on a real laptop and paired; Android phone (API ≥ 26, BLE) on same network.

- [ ] Login with valid credentials works; wrong password shows the server's error, no crash.
- [ ] Laptop list shows the real laptop: name, brand/model, serial masked to last 4, verification chip with the
      exact status word, tracking chip, ONLINE/OFFLINE, "Last seen" matching the agent's heartbeat.
- [ ] Stop the agent: after the backend's timeout the status changes (OFFLINE / LAST SEEN); nothing shows as LIVE.
- [ ] Map: marker appears at the laptop's real position (compare with another map app); title/snippet show
      status, source, accuracy, time; accuracy circle drawn; selecting the laptop recentres; zoom +/- and
      map-type toggle work; history polyline appears after several reports/moves.
- [ ] Laptop with no location (new/unpaired or location denied on laptop): map shows "No location reported yet",
      no marker anywhere.
- [ ] Demo device (if seeded) is labelled DEMO everywhere and uses a distinct marker.
- [ ] Device detail: verification status/method/date, Bluetooth/Wi-Fi strings, "Recent locations" sheet matches `/locations`.
- [ ] Detector mode: consent switch OFF keeps "Register" disabled; ON registers (backend shows the detector);
      token stored (not visible in plain `shared_prefs`).
- [ ] Deny permissions → status `PERMISSION DENIED`; grant → Start scanning. Turn Bluetooth off → `BLUETOOTH DISABLED`;
      on → scanning resumes. Switch system Location off → clear message.
- [ ] Status shows `NOT TESTED` right after start and only `SCANNING` after the first real advertisement from the laptop agent.
- [ ] Bring phone near the laptop (agent broadcasting): `DETECTION SUBMITTED (n)` increments; repeats of the same
      laptop are ≥ 10 s apart; backend row has the expected identifier, RSSI.
- [ ] Location sharing OFF: detection has no latitude/longitude on the backend. ON: detection has the phone's
      coordinates; the map shows an ORANGE sighting marker labelled "…position of the detecting phone, not the laptop's GPS".
- [ ] Walk 50 m away with sharing ON: sighting marker moves to the phone's position, laptop marker does not.
- [ ] Notification is visible while scanning; "Stop" in notification stops the service; status returns to NOT TESTED.
- [ ] Revoke detector (Settings): server marks it revoked, scanning stops, further `POST /api/detections` with the old token → 401.
- [ ] Log out returns to Login; relaunch stays logged out. Kill backend mid-session: errors are shown, not fake data.
- [ ] Android 14 device: starting the foreground service from the UI works with and without location sharing.

## 8. Verification status

See the report that accompanied this delivery: no Kotlin compiler or Android SDK was available and Gradle
plugin/Maven hosts were unreachable, so **nothing was compiled and no tests were executed**. All files were
reviewed by hand only.
