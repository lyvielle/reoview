# How Reoview works

Technical notes for people who want to read or change the code. For setup, see the [README](../README.md).

## Overview

One Flask app (`app.py`) served by gunicorn (1 worker, 16 threads) plus a vanilla-JS single page (`static/index.html`). No database: state is JSON files in `DATA_DIR`. All state is held in memory in a single process, which is why there is exactly one worker.

```
Camera ──RTSP / HTTP-FLV──► ffmpeg (one subprocess per camera) ──HLS segments──► /tmp/hls (tmpfs) ──► browser (hls.js)
Camera ──HTTP webhook──► POST /api/webhook ──► filter ──► alert (snapshot + video) ──► Web Push
Camera ──FTP──► (external FTP server) ──► /storage (mounted) ──► video copied into the alert
```

### Streams

For each camera, `ffmpeg` reads the RTSP stream over TCP (or, if the camera was added with protocol HTTP-FLV, `http://<ip>/flv?port=1935&app=bcs&stream=<stream>`; default stream `channel0_sub.bcs`, port 80) and writes a rolling HLS playlist (2 s segments, 6 kept) to `HLS_DIR`. By default the video is copied without re-encoding (`REOVIEW_TRANSCODE=0`); with `1` it is re-encoded to H.264 baseline, 640px wide, 15 fps. A monitor thread checks every 10 s and restarts a camera whose process exited or whose playlist was not updated for 20 s, with exponential backoff (10 s up to 120 s). ffmpeg's error output is logged with the camera password masked. On every restart a diagnostic line shows whether port 80 and the RTSP port answer. With `REOVIEW_AUTO_REBOOT=1`, a camera whose RTSP port refuses connections while its HTTP API answers is rebooted via the API (`Reboot`) after `REOVIEW_REBOOT_AFTER` failed restarts, at most once per `REOVIEW_REBOOT_COOLDOWN_MIN`. The reboot call is untested on real hardware. On shutdown all ffmpeg processes are stopped in parallel (SIGTERM, so RTSP TEARDOWN is sent; SIGKILL after 8 s); `stop_grace_period` is set to 30 s so Docker does not kill the container earlier. The page plays streams with hls.js (downloaded at image build time), only while the Camera(s) tab is open; in the Android app streams keep running while other tabs are open, so returning to the cameras does not reload them. A card shows a spinner on a grey background until its stream plays.

### Camera API

Snapshots, device name, spotlight and siren use the camera's HTTP API (`/cgi-bin/api.cgi`). Reoview logs in once per camera, caches the token (about 1 h) and serialises calls per camera, with one re-login on failure. Snapshots are retried up to 3 times. `Snap` uses the substream by default (`REOVIEW_SNAP_TYPE`).

### Webhook and filtering

`POST /api/webhook` maps the alert to an added camera by the sender's IP, or else by the device name in the payload. Reolink's `type` is mapped to a category: `PEOPLE`/`PERSON` → person, `VEHICLE`/`CAR` → vehicle, `DOG_CAT`/`ANIMAL`/`PET` → animal, everything else → other. An alert is created only if (a) "away from home" is on or the current local time is inside the configured window (equal start and end means all day) and (b) "any" or that category is enabled. A per-camera, per-type cooldown (`REOVIEW_COOLDOWN`) suppresses repeats. Every webhook, whatever its outcome, is added to the detection log (last 100).

### Alerts

An alert stores a snapshot (plus a 640px thumbnail) and, if the camera has a storage folder, a video. At most 5 unresolved alerts per type are kept; older ones are dropped with their files. Resolved alerts can be deleted and are removed automatically after `REOVIEW_RESOLVED_DAYS`. The total size of `DATA_DIR/alerts` is capped by `REOVIEW_MAX_ALERT_GB` (resolved alerts are removed first, then the oldest).

### Video capture

The newest video file in the camera's storage folder (searched recursively) is used; if it is smaller than `REOVIEW_MIN_VIDEO_KB`, the second newest is used. Reoview waits until the file stops changing (up to `REOVIEW_VIDEO_WAIT_S`), then rewrites it with ffmpeg (`-c copy`, faststart) to repair truncated files. If the clip is not H.264/AAC or wider than 1920px, a 1280px H.264/AAC copy is made in the background for playback; downloads give the original.

### Find video

For a log entry, Reoview looks for the clip that was recording at that time (file mtime minus duration), repairs it and makes a small preview (640px, 10 fps), starting at the detection. Only one search/convert runs at a time. The preview is deleted when the window is closed, after 30 minutes, and at container start.

### Storage management

Optional age-based deletion and a free-space guard (deletes oldest files first, never files modified in the last 10 minutes), run every 10 minutes and on settings save, plus a one-time prune that shows a count before deleting. Only `.mp4 .mov .avi .mkv .jpg .jpeg .png` are touched. This needs the storage mount to be writable.

### Android app

`android/` is a small Kotlin app: one WebView showing the Reoview server (address entered on first start; when the server cannot be reached, an offline screen offers Retry and Change server), a Firebase messaging service and a download handler that hands file downloads (videos, photos, APKs) to Android's download manager, saving them in Downloads. Video fullscreen and the back button work; any full screen view turns the phone to landscape. A long press on an alert photo or thumbnail opens a menu with "Download photo" (the original snapshot). On start the app registers its FCM token with `POST /api/fcm/register`; tokens are stored in `fcm_tokens.json` and removed when FCM reports them as unregistered. Each alert is sent to every token as a high-priority data message, and the app shows it as a notification that opens the Alerts tab. FCM is used only if `DATA_DIR/fcm-service-account.json` (a Firebase service-account key) exists; web push keeps working alongside. The web UI recognises the app by `ReoviewApp/<version>` in the user agent and hides the PWA notification switch and the "Get the app" button there. In its place it shows "Update to <version>" when the server holds a newer APK (checked on start and every 10 minutes); tapping it downloads the APK and the app opens the Android installer when the download finishes (Android asks once to allow installs from Reoview). Requires Android 10 or newer.

### App releases

The workflow `.github/workflows/android.yml` runs on every push to `main` that changes `android/` (or by hand from the Actions tab). It builds a signed APK and creates a GitHub release `v<version>` with the asset `reoview-<version>.apk`. The version is `<major.minor from android/VERSION>.<workflow run number>`, the run number is also the Android `versionCode`, so every build is newer than the last. Bump `android/VERSION` for bigger changes. The server checks the latest release of `REOVIEW_APK_REPO` every `REOVIEW_APK_CHECK_H` hours, downloads a newer APK to `DATA_DIR/apk/` (the previous one is deleted) and serves it on the "Get the app" page (`/download/app`). An APK named `reoview-<version>.apk` that you place in that folder yourself is offered too.

### Push

A VAPID key pair is generated on first start (`DATA_DIR/vapid_private.pem`). Each device subscribes from Settings; subscriptions are stored in `subscriptions.json` and removed when the push service reports 404/410. Pushes are sent with urgency high and a 1 h TTL. Browsers require HTTPS (or localhost) for service workers and push; on iOS the app must be added to the Home Screen.

## Repository layout

```
app.py                      Flask app: API, ffmpeg streams, webhook, alerts, storage, push
static/index.html           Single-page UI (HTML, CSS, JS)
static/sw.js                Service worker: shell cache, push, notification click
static/manifest.webmanifest PWA manifest
static/icon-*.png           PWA / favicon icons
Dockerfile                  Image (Debian bookworm, ffmpeg, gunicorn)
docker-compose.yml          Service, env vars, volumes, tmpfs
requirements.txt            pywebpush, py-vapid, http-ece (installed with --no-deps)
tests/test_app.py           Server tests (reorder, FCM, APK download); run in the image, see the file header
tests/test_zoom.js          Pinch-zoom math of the page (node tests/test_zoom.js)
android/                    Android app (Kotlin, Gradle); VERSION holds major.minor
.github/workflows/android.yml  Builds, signs and releases the APK
```

`DATA_DIR` contents at runtime: `cameras.json`, `settings.json`, `alerts.json`, `detections.json`, `subscriptions.json`, `vapid_private.pem`, `fcm_tokens.json`, `fcm-service-account.json` (you add it), `alerts/`, `find/`, `apk/`.
