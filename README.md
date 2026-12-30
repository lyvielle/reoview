<p align="center">
  <img src="docs/images/banner.webp" alt="Reoview: live view, alerts and recordings for Reolink cameras" width="100%">
</p>

<p align="center">
  <a href="#quick-start"><b>Quick start</b></a> ·
  <a href="#access-from-outside-your-home">Remote access</a> ·
  <a href="#notifications">Notifications</a> ·
  <a href="#configuration">Configuration</a> ·
  <a href="https://github.com/lyvielle/reoview/releases/latest">Android app</a>
</p>

Reoview is a self-hosted web app for Reolink cameras. It shows all your cameras on one page, turns their motion detections into alerts with a photo and a video clip, and sends push notifications to your phone. It runs as a single Docker container, small enough for a Raspberry Pi, and your streams and recordings stay on your own network.

<p align="center">
  <img src="docs/images/cameras.webp" alt="All cameras on one page in the desktop browser" width="100%">
</p>

## Features

| Feature | What you get |
|---|---|
| **Live view** | Every camera on one page, in the browser or the Android app. Full screen with pinch zoom, spotlight and siren buttons, cameras in your own order. |
| **Alerts** | A camera detection becomes an alert with a snapshot, the live stream and the recorded clip. Mark it resolved when you have seen it. |
| **Filters** | Only alert at night (or any time window you set), only for people, animals or vehicles, or for everything while you are away from home. |
| **Push notifications** | To the Android app, or to the browser when Reoview is installed as a web app (PWA). |
| **Detection log** | The last 100 detections with what happened to each one, and a button that finds the matching recording. |
| **Storage cleanup** | Deletes old recordings from the camera upload folder by age or when the disk runs low. |
| **Languages** | English and German, chosen per device. |

## On your phone

<p align="center">
  <img src="docs/images/phones.webp" alt="Reoview on a phone: camera list, alerts and an opened alert" width="100%">
</p>

Use the Android app (download it from the **Get the app** page in Reoview's sidebar) or open Reoview in your phone's browser and add it to the home screen. On a phone, tap a stream for full screen, hold a camera card to edit or remove it, and swipe right to open the menu.

## Alerts

<p align="center">
  <img src="docs/images/alert.webp" alt="An opened alert with photo, live and video tabs" width="100%">
</p>

Each alert keeps the snapshot taken at the moment of detection, a live view of the camera, and the clip the camera recorded. Up to five open alerts are kept per type; resolved alerts are deleted after a week by default.

## What you need

- **A computer that is always on** with Docker and Docker Compose, such as a Raspberry Pi (32-bit works) or a home server.
- **Reolink cameras on your home network** with RTSP or HTTP-FLV turned on. Reoview was developed with the Reolink Duo 2 WiFi; other models should work but may differ in details.
- **Optional, for video clips:** an FTP server on the same computer that receives the camera's recordings. Reoview reads the clips from that folder. Any FTP server works; it is not part of Reoview.

## Quick start

**1. Start Reoview**

```bash
git clone https://github.com/lyvielle/reoview
cd reoview
docker compose up -d --build
```

The first build takes a while on a Raspberry Pi. To change the port, data folder or recordings folder, see [Configuration](#configuration).

**2. Add your cameras**

Open `http://<server-ip>:8000`, click **+ Add camera** and enter the camera's IP address, login and stream protocol. If the camera uploads recordings by FTP, pick its subfolder so alerts get a video clip.

**3. Point the cameras at Reoview**

In each camera's settings (Reolink app or web interface), go to **Push → Webhook** and add:

```
http://<server-ip>:8000/api/webhook
```

Leave the content on **Default**. Use the server's local IP address here, not a domain or the reverse proxy: Reoview recognises the camera by the address the webhook comes from.

**4. Choose when you want to be alerted**

Under **Settings**, set the alert time window, the detection types and the storage rules. These apply to everyone who uses this Reoview server.

<p align="center">
  <img src="docs/images/settings.webp" alt="Settings: alert schedule, storage cleanup and detection types" width="70%">
</p>

## Access from outside your home

> [!IMPORTANT]
> Reoview has no login. Anyone who can reach it can watch your cameras, change settings and delete recordings. Never forward its port to the internet.

The intended setup is Reoview behind a **reverse proxy** that adds HTTPS, reachable from outside only through a **VPN**:

```mermaid
flowchart LR
    phone["Phone or laptop"] -- "VPN" --> proxy["Reverse proxy (HTTPS)"]
    proxy --> reoview["Reoview :8000"]
    cams["Reolink cameras"] -- "webhook (LAN)" --> reoview
    reoview -- "live streams" --> cams
```

- **Reverse proxy:** any proxy works, for example Caddy, nginx, Nginx Proxy Manager or Traefik. Forward a host name to `http://<server-ip>:8000`; no special settings are needed. HTTPS is required for installing Reoview as a web app and for browser notifications. Plain HTTP is enough to watch the cameras.
- **VPN:** use the one you already have or prefer, such as WireGuard, NetBird, Tailscale, Headscale or ZeroTier. Some of them can also provide the HTTPS address for you, so a separate proxy is optional.
- The cameras keep sending webhooks straight to `http://<server-ip>:8000` on your local network.

## Notifications

**Browser (PWA).** Open Reoview over HTTPS, then turn on **Settings → This device → Alert notifications**. On iPhone and iPad, add Reoview to the Home Screen first; Safari only allows notifications for installed web apps.

**Android app.** The app is a small wrapper around the web page with native notifications. Reoview downloads new releases from GitHub by itself and offers them on its **Get the app** page; once installed, the app shows an **Update** button when a newer version is available. It needs Android 10 or newer.

The released app sends notifications through a Firebase project that belongs to this repository, so your own server cannot use it. For app notifications from your server, build your own copy of the app. Here is how:

<details>
<summary><b>Build your own Android app with notifications</b></summary>

1. **Fork this repository** on GitHub and enable Actions in the fork.
2. **Create a Firebase project** in the [Firebase console](https://console.firebase.google.com) (Analytics is not needed) and add an Android app with the package name `io.github.lyvielle.reoview`.
3. **Store the app config** as a repository secret in your fork:
   ```bash
   gh secret set GOOGLE_SERVICES_JSON < google-services.json
   ```
4. **Create a signing key** and store it as secrets. Keep a backup: without the same key, updates cannot be installed over the previous version.
   ```bash
   keytool -genkeypair -keystore reoview.jks -storetype PKCS12 -alias reoview -keyalg RSA -keysize 2048 -validity 10000
   base64 -w0 reoview.jks | gh secret set ANDROID_KEYSTORE_BASE64
   gh secret set ANDROID_KEYSTORE_PASSWORD   # the password you chose above
   ```
5. **Build the app:** run the *Android APK* workflow from the Actions tab. Each run publishes a release with the APK.
6. **Connect your server:** in Firebase under *Project settings → Service accounts*, generate a private key and save it as `fcm-service-account.json` in Reoview's data folder. Set `REOVIEW_APK_REPO` to your fork (for example `yourname/reoview`) and restart Reoview.

The service account key can send notifications to every installed copy of your app. Keep it private.

</details>

## Detection log

<p align="center">
  <img src="docs/images/logs.webp" alt="Detection log with results and Find video buttons" width="100%">
</p>

Every detection a camera reports is listed, including those that did not become an alert and why (outside the time window, type turned off, or too soon after the previous one). **Find video** looks for the recording from that moment and plays it.

## Configuration

Settings that apply to the server are environment variables. The easiest way to set them is a `.env` file next to `docker-compose.yml`, for example:

```ini
TZ=Europe/London
REOVIEW_PORT=8080
DATA_DIR=/srv/reoview
STORAGE_DIR=/srv/ftp/cameras
```

Then run `docker compose up -d` again. Everything else (alert window, away mode, detection types, storage cleanup) is set in the web interface.

**Basics**

| Variable | Default | Meaning |
|---|---|---|
| `TZ` | `Europe/Berlin` | Time zone for the alert window and times shown |
| `REOVIEW_PORT` | `8000` | Port Reoview is reachable on |
| `DATA_DIR` | `./data` | Folder on the host for Reoview's data: cameras, settings, alerts, keys |
| `STORAGE_DIR` | `/media/reolink` | Folder on the host where the FTP server stores the camera recordings, one subfolder per camera |
| `REOVIEW_WEBHOOK_SECRET` | empty | If set, the webhook's JSON body must contain a `secret` field with this value |
| `REOVIEW_VAPID_SUB` | `mailto:reoview@example.com` | Contact address sent to browser push services; set your own |

**Alerts and video**

| Variable | Default | Meaning |
|---|---|---|
| `REOVIEW_COOLDOWN` | `30` | Seconds before the same camera can alert again for the same type |
| `REOVIEW_SNAP_TYPE` | `sub` | Alert photo from the `sub` stream (fast) or the `main` stream (full resolution) |
| `REOVIEW_RESOLVED_DAYS` | `7` | Days before resolved alerts are deleted |
| `REOVIEW_MAX_ALERT_GB` | `3` | Size limit for stored alert photos and videos |
| `REOVIEW_MIN_VIDEO_KB` | `500` | If the newest clip is smaller than this, the one before it is used |
| `REOVIEW_VIDEO_WAIT_S` | `300` | Longest wait for a clip to finish recording |
| `REOVIEW_VIDEO_SETTLE_S` | `10` | Seconds a clip must stay unchanged to count as finished |

**Streams and cameras**

| Variable | Default | Meaning |
|---|---|---|
| `REOVIEW_TRANSCODE` | `0` | `0` passes the camera stream through, `1` re-encodes it to 640px at 15 fps (uses much more CPU) |
| `REOVIEW_AUTO_REBOOT` | `0` | `1` reboots a camera whose stream stays unavailable while the camera itself still answers |
| `REOVIEW_REBOOT_AFTER` | `5` | Failed stream restarts in a row before such a reboot |
| `REOVIEW_REBOOT_COOLDOWN_MIN` | `60` | Minimum minutes between two reboots of the same camera |

**Android app and container**

| Variable | Default | Meaning |
|---|---|---|
| `REOVIEW_APK_REPO` | `lyvielle/reoview` | GitHub repository whose latest release provides the Android app |
| `REOVIEW_APK_CHECK_H` | `6` | Hours between checks for a new app release; `0` turns it off |
| `REOVIEW_STOP_GRACE` | `30s` | Time Docker gives Reoview to close the camera streams on shutdown |

## Security

- **No login.** Keep Reoview on your home network and use a VPN for remote access (see [above](#access-from-outside-your-home)).
- **No built-in HTTPS.** Reoview speaks plain HTTP; HTTPS comes from your reverse proxy or VPN.
- **Camera passwords are stored in plain text** in the data folder and are visible in the server's process list. Protect that folder, and don't post Reoview's logs publicly.
- **Webhooks are open by default.** Anyone on your network can send fake alerts unless you set `REOVIEW_WEBHOOK_SECRET`.
- **Reoview can delete recordings** in the storage folder when storage cleanup is turned on. It only touches video and image files.
- **Anyone who can reach Reoview can sign up for notifications**, which include camera names and detection types.

## Limitations

- Developed with Reolink Duo 2 WiFi cameras. Other models may use different stream paths or webhook content.
- Person and animal detections are tested with real cameras. Vehicle detection, some pet type names, the siren and the automatic reboot are built from Reolink's documentation and not yet tested on a real camera.
- The siren's state cannot be read from the camera, so its button only shows what was pressed in Reoview.
- Settings, cameras and alerts are shared by everyone; there are no user accounts.
- Converting very large clips (for example 4608px wide) for playback can take minutes on a Raspberry Pi.
- In the Android app, wait for a **Find video** download to finish before closing the video window.

## More

Curious how it works inside, or want to change the code? See [How Reoview works](docs/how-it-works.md).
