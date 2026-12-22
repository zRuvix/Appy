# syntax=docker/dockerfile:1
# Builds Appy from this folder: `docker compose up -d --build`.
# Releases are built from it too, for Intel/AMD and ARM, and published as
# ghcr.io/zruvix/appy. For the bundle from `npm run bundle`, see
# deploy/Dockerfile.

# The app's pages, as plain files. They are the same on every processor.
FROM --platform=$BUILDPLATFORM node:25-alpine AS pages
WORKDIR /src
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci
COPY . .
RUN node --input-type=module -e "import { buildPages } from './scripts/pages.mjs'; await buildPages();" \
 # The app loads its own copy of these from `nudity-model`.
 && rm -f out/_next/static/media/ort-wasm*.wasm

# The server, as one program that needs nothing else. It is built on this
# machine's processor for the image's, which is much faster than emulating it.
FROM --platform=$BUILDPLATFORM rust:1-alpine AS server
ARG TARGETARCH
RUN case "$TARGETARCH" in \
      amd64) target=x86_64-unknown-linux-musl ;; \
      arm64) target=aarch64-unknown-linux-musl ;; \
      *) echo "Appy does not build for $TARGETARCH." >&2; exit 1 ;; \
    esac \
 && echo "$target" > /target \
 && rustup target add "$target"
WORKDIR /src/server
# build.rs takes the version from package.json.
COPY package.json /src/package.json
COPY server/Cargo.toml server/Cargo.lock server/build.rs ./
COPY server/src ./src
# The amd64 and arm64 builds run at once and share these caches. Locked,
# they take turns instead of unpacking the same crate together.
RUN --mount=type=cache,target=/usr/local/cargo/registry,sharing=locked \
    --mount=type=cache,target=/src/server/target,sharing=locked \
    target=$(cat /target) \
 # Another processor's program is linked with Rust's own linker.
 && if [ "$target" != "$(rustc -vV | sed -n 's/^host: //p')" ]; then \
      export CARGO_TARGET_$(echo "$target" | tr a-z- A-Z_)_LINKER=rust-lld; \
    fi \
 && cargo build --release --locked --target "$target" \
 && cp "target/$target/release/appy" /appy

FROM scratch
COPY --from=server /appy /appy
COPY --from=pages /src/out /web
ENV APPY_WEB=/web APPY_DATA=/data APPY_ADDRESS=0.0.0.0:1017
EXPOSE 1017
ENTRYPOINT ["/appy"]
