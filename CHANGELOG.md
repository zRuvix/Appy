# Changelog

What changed in each release of Appy. Versions follow the `version` in
`package.json`, which the app and the server share.

## 0.9.0

### Added

- **Year in colour**: a new page where every day of the year is a small
  square painted with the colours of that day's photos. The days bloom in
  one after another, a ribbon sweeps through the year's colours, and the
  page says what colour the year mostly was. Hover a day to see its first
  photo, and click it to open that day.
- **Search by colour**: colour swatches in the Photos filters, and colour
  words such as "blue" or "orange" in the search box.

## 0.8.1

### Changed

- Folders open under the pointer: the front tips toward you and the photos
  inside rise out and fan, instead of the card lifting. Folders now look
  like folders, with a tab, a back and a front, at rest too.

## 0.8.0

### Added

- **Folder settings**, from the button at the top right of a folder: choose
  whether its photos also show in Photos and Memories, rename it or delete
  it. Folders keep their photos out of Photos until this is turned on.

## 0.7.0

### Added

- **Folders**: upload straight into a folder from its page, by its button or
  by dropping files on it, or pick a folder on the Upload page. Photos in a
  folder live only there and stay out of Photos and Memories, without a PIN
  like Hidden. Selected photos can be moved into a folder or back to Photos,
  and deleting a folder sends its photos back to Photos.

## 0.6.0

### Added

- **Hidden**: move photos out of Photos, albums, Memories, People, search and
  Trash. They open only with a PIN, on one device at a time, and Hidden
  locks again on leaving it or after 15 minutes without use. The server
  enforces it: hidden photos, their files and their faces are not sent
  until the PIN is given, and their files are never cached.
- The Hidden PIN is set and changed in Settings > Security with the Appy
  password, which also resets a forgotten PIN. Hidden can be left out of
  the menu on each device.
- **Search filters** on the Photos page: people, a date range, camera,
  with or without location, and favorites. They work together with the
  search box, which now also shows how many items match.

### Changed

- A backup needs Hidden to be open when there are hidden photos, since it
  includes them.

## 0.5.0

### Added

- **Devices** in Settings lists every unlocked device: phones, tablets,
  computers and Appy's own Android app, with the browser or model, when it
  was last used and its address. Any one of them can be locked on its own,
  so a lost phone no longer means locking everyone.
- Apps can identify themselves with `X-Appy-Client: android/<version>` (and
  `X-Appy-Device: <model>`), or with `AppyApp/<version>` in a WebView's
  User-Agent. They are shown with an **App** badge.
- Apps that send `X-Appy-Client` get their token in the unlock answer and
  can send it as `Authorization: Bearer <token>` instead of a cookie.
- `GET /api/sessions` and `DELETE /api/sessions/{id}`.

### Changed

- Unlocking now starts a session that is kept in `data/sessions.json`.
  "Lock this device" ends it, and "Lock every device" ends them all. Sessions
  whose time ran out are removed every hour.

### Upgrading

- Tokens from 0.4 are not accepted, so **every device asks for the password
  once** after the update.

## 0.4.0

### Added

- Prebuilt images at `ghcr.io/zruvix/appy` for amd64 and arm64. Updating is
  `docker compose pull && docker compose up -d`, and `APPY_VERSION` can hold
  a server at one version.
- A daily check for new releases, shown as a toast and in Settings > About.
  Each device can turn it off.
- `npm run release` tags the version in `package.json` to publish it.

### Fixed

- Docker builds use `rust-lld` only when cross-compiling.

## Earlier

- Hosting with Docker on port 1017 behind Caddy or Nginx.
- The Rust server: the password lock, uploads, and serving photos and videos.
- MIT license, README, contributing guide and CI.
