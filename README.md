# Appy

A private photo and video library for phones and desktops. It runs on your own
server, keeps everything on that server's disk, and one password opens it.

One small Rust program does all the work. It serves the app, checks the
password, receives uploads and streams videos. There is no database and no
other service.

## Put it on your server

```
npm install
npm run bundle
```

This makes `dist/appy.tar.gz` for Linux servers with Intel, AMD or ARM.
[deploy/HOSTING.md](deploy/HOSTING.md) explains the rest, step by step.

## Run it on your computer

You need Node.js 20 or newer and [Rust](https://rustup.rs).

1. Copy `.env.example` to `.env.local` and set `APP_PASSWORD`.
2. Run `npm install`, then `npm run dev`, and open http://localhost:3000.

Photos are kept in `data`. To run the finished app instead of the development
version, use `npm run build` and then `npm start`.

## How it works

The app is in `app`, `components` and `lib`. Next.js turns it into plain files,
so nothing of it runs on the server. The server is in `server/src`:

- `main.rs` reads the settings and starts everything.
- `session.rs` is the lock. A signed cookie opens a device for 30 days. After
  ten wrong passwords, an address has to wait ten minutes.
- `api.rs` has the routes and checks what they are sent. Routes in `private`
  need an unlocked device, so put new routes there.
- `files.rs` receives uploads and sends photos and videos.
- `store.rs` keeps the records, and describes the folder layout at its top.
- `pages.rs` serves the app's own files.
- `backup.rs` sends the whole library as one file.
- `info.rs` tells the Settings page about the server.

The version is in `package.json`, for the app and the server together.

`npm test` runs the server's tests.

In the browser:

- **Settings:** choices for every device are in `Settings` in `lib/types.ts` and
  `server/src/model.rs`. Choices for one device are in `lib/preferences.ts`.
- **Metadata:** `lib/metadata.ts` reads the date, camera, lens, exposure and
  location before the upload.
- **Uploads:** `lib/uploads.ts` runs three at a time, makes a thumbnail and a
  preview, skips files already in the library, and can cancel and retry.
- **People:** `lib/face-scanner.ts` finds faces in a background worker, with
  models from `public/face-models`. `lib/face-groups.ts` decides who is who.
  Each photo is only scanned once. "Delete face data" on the Settings page
  erases all of it.
- **Nudity:** `lib/nudity.ts` runs two models in a background worker. A quick one
  ([Marqo's, exported by ICIJ](https://huggingface.co/ICIJ/nsfw-image-detection-384-onnx),
  Apache 2.0) checks every photo before it is added. A careful one
  ([Freepik's](https://huggingface.co/doppeltilde/nsfw_image_detector-ONNX), MIT)
  decides about suspicious photos. `lib/sensitive.ts` decides what to blur.
  When you update `onnxruntime-web`, copy `ort-wasm-simd-threaded.wasm` and
  `ort-wasm-simd-threaded.asyncify.wasm` to `public/nudity-model` again.
- **Trash:** the server deletes items for good after 30 days.

Photos in formats the browser cannot read, such as HEIC in Chrome, are stored
in full but have no thumbnail.

## Look

Colours and corner sizes are in `app/globals.css`. Icons come from Reicon:
`<Heart weight="Filled" />`. All text uses the Nunito font, set
in `app/layout.tsx`.
