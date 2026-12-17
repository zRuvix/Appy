# syntax=docker/dockerfile:1
# Builds Appy from this folder: `docker compose up -d --build`.
# For the ready-made bundle from `npm run bundle`, see deploy/Dockerfile.

# The app's pages, as plain files.
FROM node:22-alpine AS pages
WORKDIR /src
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci
COPY . .
RUN node --input-type=module -e "import { buildPages } from './scripts/pages.mjs'; await buildPages();" \
 # The app loads its own copy of these from `nudity-model`.
 && rm -f out/_next/static/media/ort-wasm*.wasm

# The server, as one program that needs nothing else.
FROM rust:1-alpine AS server
RUN apk add --no-cache musl-dev
WORKDIR /src/server
# build.rs takes the version from package.json.
COPY package.json /src/package.json
COPY server/Cargo.toml server/Cargo.lock server/build.rs ./
COPY server/src ./src
RUN --mount=type=cache,target=/usr/local/cargo/registry \
    --mount=type=cache,target=/src/server/target \
    cargo build --release --locked \
 && cp target/release/appy /appy

FROM scratch
COPY --from=server /appy /appy
COPY --from=pages /src/out /web
ENV APPY_WEB=/web APPY_DATA=/data APPY_ADDRESS=0.0.0.0:1017
EXPOSE 1017
ENTRYPOINT ["/appy"]
