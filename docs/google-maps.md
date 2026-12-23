# Google Maps setup

LaptopGuard uses **two separate keys**. Neither is in the repository. If a key was ever pasted into a chat, ticket or file, treat it as exposed: **delete it in Google Cloud and create a new one.**

## Google Cloud (you must do this; it needs your account and billing)
1. Create/select a project and **enable billing** (Maps Platform requires a billing account; there is a monthly free credit, check current pricing).
2. APIs & Services → Library → enable **Maps JavaScript API** (website) and **Maps SDK for Android** (phone app).
3. Credentials → create two API keys.

## Website key → `VITE_GOOGLE_MAPS_API_KEY`
* Application restriction: **Websites (HTTP referrers)**: `http://localhost:5173/*`, `https://YOUR-APP.onrender.com/*`.
* API restriction: **Maps JavaScript API** only.
* Local: put it in `frontend/.env.local` (git-ignored). Render: set it as an environment variable **before the build** (Vite embeds it at build time; changing it needs a redeploy).
* A browser key is visible to anyone who opens the site, which is why the referrer + API restrictions matter.

## Android key → `MAPS_API_KEY`
* Application restriction: **Android apps**: package `com.laptopguard.app` (check `android/app/build.gradle.kts`) and your **SHA-1/SHA-256** signing fingerprint (`./gradlew signingReport`; debug and release fingerprints differ, add both).
* API restriction: **Maps SDK for Android**.
* Put it in `android/local.properties` (git-ignored) as `MAPS_API_KEY=...`.

## Behaviour without a key
The Live Tracking page shows "Google Maps is not configured" plus a plain list of the real coordinates. It never draws a fake map or invents positions. If Google rejects the key, an error is shown.

## What is tested
Automated: our code's calls into a **stub** of the Google script (marker position, label, accuracy circle, controls, live updates, no-location message, auth failure). **Not tested:** rendering with a real key (needs your key and a real browser session). See `manual-hardware-checklist.md`.
