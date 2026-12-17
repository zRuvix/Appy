# Contributing to Appy

Thanks for helping. Small, focused changes are the easiest to review.

## Set up

You need Node.js 20 or newer and [Rust](https://rustup.rs).

```sh
cp .env.example .env.local   # set APP_PASSWORD
npm install
npm run dev                  # http://localhost:3000
```

## Before you open a pull request

```sh
npm run lint
npm test
```

Both also run on every pull request.

- New server routes that need an unlocked device go in `private` in
  `server/src/api.rs`.
- A setting for every device goes in both `lib/types.ts` and
  `server/src/model.rs`.
- Keep the app working without anything but the Appy server: no outside
  services, and no photo leaves the user's server. The update check in
  `lib/updates.ts` is the one exception, and it can be turned off.
- When you update `onnxruntime-web`, copy `ort-wasm-simd-threaded.wasm` and
  `ort-wasm-simd-threaded.asyncify.wasm` into `public/nudity-model` again.

## Releasing

1. Raise `version` in `package.json` (`npm version minor --no-git-tag-version`),
   write what changed under that version in `CHANGELOG.md`, and commit both.
2. Run `npm run release`. It tags the version and pushes the tag.

GitHub then builds `ghcr.io/zruvix/appy` for Intel/AMD and ARM and creates the
release. Every Appy that looks for updates shows it within a day.

## Reporting bugs

Open an issue with what you did, what you expected, and what happened. Say
which browser and device, and how Appy is hosted (Docker with Caddy, Nginx,
bundle, ...). For security problems, see [SECURITY.md](SECURITY.md).

By contributing, you agree that your work is released under the
[MIT License](LICENSE).
