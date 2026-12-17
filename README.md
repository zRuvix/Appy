<div align="center">

<img src="public/icon-192.png" width="96" height="96" alt="Appy">

# Appy

**Your own private photo and video library.**
It runs on your server, keeps every file on your disk, and one password opens it.

[![CI](https://github.com/zRuvix/Appy/actions/workflows/ci.yml/badge.svg)](https://github.com/zRuvix/Appy/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Docker](https://img.shields.io/badge/docker-ready-2496ED?logo=docker&logoColor=white)

</div>

---

Appy is a photo library for phones and desktops that you host yourself. No
cloud account, no database, no tracking. One small Rust program serves the app,
checks the password, receives uploads and streams videos, and your photos stay
as plain files in one folder you can back up.

## Features

- **Photos and videos** in a fast, justified grid that works on any screen size,
  with a full-screen viewer and a video player.
- **Albums, favorites and memories:** photos from this time of year, in earlier years.
- **People:** finds faces and groups them by person, entirely in your browser.
- **Sensitive photos** are detected and blurred until you choose to see them.
- **Details** from each photo: date, camera, lens, exposure and location.
- **Uploads** that skip duplicates, run three at a time, and can be cancelled
  and retried.
- **Trash** that empties itself after 30 days.
- **One password** for the whole library. Devices stay unlocked for as long as
  you choose, and repeated wrong guesses are slowed down.
- **Hidden**: photos kept out of the library behind a PIN, enforced by the
  server.
- **Search** by words, or filter by people, dates, camera and location.
- **Devices** in Settings: every unlocked phone, tablet, computer and app,
  each of which can be locked on its own.
- **Backup** of everything as one file, from the Settings page.
- **Installable** as an app on phones and desktops.
- **Update notices** when a new version is out, and one command to update.

Face and nudity detection run on your device in the browser. No photo is ever
sent anywhere but your own server. The only other request is the daily update
check to GitHub, which you can turn off in Settings > About.

## Quick start with Docker

On a Linux server with Docker and a domain pointing at it:

```sh
git clone https://github.com/zRuvix/Appy.git
cd Appy
cp deploy/env.example .env
nano .env            # set APP_PASSWORD and DOMAIN
docker compose up -d
```

Open `https://` and your domain. Caddy fetches the HTTPS certificate by itself.
The image, `ghcr.io/zruvix/appy`, runs on Intel, AMD and ARM servers. Add
`--build` to build it from the source instead.

### Updating

Appy tells you in Settings > About when a new version is out. To update:

```sh
docker compose pull && docker compose up -d
```

Your photos and settings stay. A nightly cron job can do it for you, and
`APPY_VERSION` in `.env` can hold Appy at one version; see
[deploy/HOSTING.md](deploy/HOSTING.md#update).

Appy listens on port **1017**. In front of it you can use:

| `COMPOSE_PROFILES` | Web server | HTTPS certificate |
| ------------------ | ---------- | ----------------- |
| `caddy`            | Caddy, in Docker | automatic |
| `nginx`            | Nginx, in Docker | Certbot, after one first command |
| *(empty)*          | your own, pointed at `127.0.0.1:1017` | your own |

[deploy/HOSTING.md](deploy/HOSTING.md) walks through each one, plus backups,
updates and running without Docker.

## Configuration

| Variable | Meaning | Default |
| -------- | ------- | ------- |
| `APP_PASSWORD` | Opens the app. Changing it locks every device. | *required* |
| `DOMAIN` | The address of the app, for Caddy or Nginx. | |
| `COMPOSE_PROFILES` | `caddy`, `nginx` or empty. | `caddy` |
| `APPY_LISTEN` | Where port 1017 is published on the host. | `127.0.0.1:1017` |
| `APPY_VERSION` | The release to run, such as `0.4`. | `latest` |
| `APPY_DATA` | Where photos are kept, outside Docker. | `data` |
| `APPY_ADDRESS` | Where the server listens, outside Docker. | `127.0.0.1:1017` |

## Run it on your computer

You need [Node.js](https://nodejs.org) 20 or newer and [Rust](https://rustup.rs).

```sh
cp .env.example .env.local   # set APP_PASSWORD
npm install
npm run dev
```

Open http://localhost:3000. Photos are kept in `data`.

| Command | What it does |
| ------- | ------------ |
| `npm run dev` | The server and the app with live reload. |
| `npm run build` then `npm start` | The finished app, on this computer. |
| `npm run bundle` | `dist/appy.tar.gz`: ready-built for Linux servers with Intel, AMD or ARM. |
| `npm run lint` | Checks the app's code. |
| `npm test` | Runs the server's tests. |
| `npm run release` | Publishes the version in `package.json` as a release. |

## How it works

```
Browser ── HTTPS ──> Caddy or Nginx ──> Appy (Rust, port 1017) ──> data/
```

Next.js turns the app into plain files at build time, so no JavaScript runs on
the server. The app is in `app`, `components` and `lib`. The server is in
`server/src`:

| File | Job |
| ---- | --- |
| `main.rs` | Reads the settings and starts everything. |
| `session.rs` | The lock. Unlocking starts a session, and a signed token for it opens the device for up to 90 days: as a cookie in browsers, or as `Authorization: Bearer` from an app that sends `X-Appy-Client`. After ten wrong passwords, an address waits ten minutes. |
| `hidden.rs` | Hidden: the PIN, and which sessions have it open. Hidden photos stay out of the library, faces and backups until then. |
| `device.rs` | Tells from the request headers whether a session is a phone, tablet, computer or Appy's own app. |
| `api.rs` | The routes, and checks on what they are sent. Routes in `private` need an unlocked device. |
| `files.rs` | Receives uploads and sends photos and videos. |
| `store.rs` | Keeps the records. Its top describes the folder layout. |
| `pages.rs` | Serves the app's own files. |
| `backup.rs` | Sends the whole library as one file. |
| `info.rs` | Tells the Settings page about the server. |

In the browser:

- **Settings** for every device are in `lib/types.ts` and
  `server/src/model.rs`; settings for one device are in `lib/preferences.ts`.
- **Metadata:** `lib/metadata.ts` reads date, camera and location before upload.
- **Uploads:** `lib/uploads.ts` makes a thumbnail and a preview of each file.
- **People:** `lib/face-scanner.ts` finds faces in a background worker, and
  `lib/face-groups.ts` decides who is who. Each photo is scanned once.
- **Nudity:** `lib/nudity.ts` runs a quick model on every photo and a careful
  one on suspicious photos. `lib/sensitive.ts` decides what to blur.

The version in `package.json` is shared by the app and the server. Colours and
corner sizes are in `app/globals.css`, and all text uses the Nunito font.

### Your photos on disk

Each photo has its own folder in `data` with the untouched original, its small
versions, and a `photo.json` with what Appy knows about it. Nothing is locked
into a format only Appy can read.

## Known limits

- Photos in formats the browser cannot read, such as HEIC in Chrome, are stored
  in full but have no thumbnail.
- Appy is built for one person or one household: there is one password, not
  separate accounts.

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md),
and report security problems as [SECURITY.md](SECURITY.md) describes.

## Credits

- Face detection: [face-api](https://github.com/vladmandic/face-api) by
  Vladimir Mandic (MIT).
- Nudity detection: [Marqo's model, exported by ICIJ](https://huggingface.co/ICIJ/nsfw-image-detection-384-onnx)
  (Apache 2.0) and [Freepik's model](https://huggingface.co/doppeltilde/nsfw_image_detector-ONNX)
  (MIT), run with [ONNX Runtime Web](https://onnxruntime.ai).
- Icons: [Reicon](https://www.npmjs.com/package/reicon-react).

## License

[MIT](LICENSE). The bundled models keep their own licenses, listed above.
