# syntax=docker/dockerfile:1
# The program is already built, so this only puts the files together.
FROM scratch
ARG TARGETARCH
COPY --chmod=755 bin/appy-${TARGETARCH} /appy
COPY web /web
ENV APPY_WEB=/web APPY_DATA=/data APPY_ADDRESS=0.0.0.0:8080
EXPOSE 8080
ENTRYPOINT ["/appy"]
