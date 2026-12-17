# Host Appy on your server

You need a Linux server (Intel, AMD or ARM) with Docker, a domain or subdomain,
and enough disk space for your photos. 1 GB of memory is plenty.

Appy listens on port **1017**. A web server in front of it adds HTTPS: Caddy or
Nginx, both included, or one you already run.

## 1. Point your domain at the server

Add an `A` record for, say, `photos.example.com` with your server's IP address.
Ports 80 and 443 must be open in the server's firewall.

## 2. Install Docker, if the server does not have it

```
curl -fsSL https://get.docker.com | sh
```

## 3. Get Appy onto the server

```
git clone https://github.com/zRuvix/Appy.git /opt/appy
cd /opt/appy
cp deploy/env.example .env
```

This only fetches the settings files. Appy itself comes as a ready-made image,
`ghcr.io/zruvix/appy`, for Intel, AMD and ARM servers, so the server builds
nothing.

To build from the source instead, add `--build` to every
`docker compose up` below. To run without GitHub at all, make a bundle on your
computer with `npm run bundle`, copy `dist/appy.tar.gz` to `/opt`, and unpack it
with `tar xzf appy.tar.gz`. Its folder works the same way.

## 4. Choose the web server and start Appy

In `.env`, set `APP_PASSWORD`, `DOMAIN` and `COMPOSE_PROFILES`.

### Caddy (`COMPOSE_PROFILES=caddy`)

```
docker compose up -d
```

Open `https://` and your domain. The certificate arrives by itself within a
minute, and Caddy renews it.

### Nginx (`COMPOSE_PROFILES=nginx`)

Nginx needs a certificate before it starts. Get the first one once, with your
domain and email address:

```
docker compose run --rm -p 80:80 --entrypoint certbot certbot certonly --standalone -d photos.example.com -m you@example.com --agree-tos --no-eff-email
```

Then start everything:

```
docker compose up -d
```

The certificate is kept in `certs`. Certbot renews it by itself, and Nginx
picks up the new one within 6 hours.

### Your own web server (`COMPOSE_PROFILES=`)

```
docker compose up -d
```

Appy answers on `127.0.0.1:1017`. Point your web server there:

- **Caddy:** `photos.example.com { reverse_proxy 127.0.0.1:1017 }`
- **Nginx:** use [nginx/appy-host.conf](nginx/appy-host.conf). It explains
  where it goes and how `certbot --nginx` adds HTTPS.

Whatever the web server, let large uploads through and send the
`X-Forwarded-For` and `X-Forwarded-Proto` headers.

To reach Appy at `http://YOUR-SERVER-IP:1017` without a web server, for example
at home, set `APPY_LISTEN=1017`. Do not do that on the internet: the password
would travel without HTTPS.

## Where your photos are

In the `data` folder next to `compose.yml`. Each photo has its own folder with
the untouched original (`original`), its small versions, and what Appy knows
about it (`photo.json`).

**Back up that folder.** Your server's disk is now the only copy. The simple way
is Settings > Storage > Backup, which downloads everything as one file. For
large libraries this is faster, because it only copies what is new. Run it on
another computer:

```
rsync -a root@YOUR-SERVER-IP:/opt/appy/data/ appy-backup/
```

To restore, stop Appy, copy the folder back, and start it again. With a
downloaded backup:

```
cd /opt/appy && docker compose down
tar xf /opt/appy-backup-2026-01-31.tar
docker compose up -d
```

## Update

When a new version is out, Settings > About says so, along with what to run.
In Appy's folder on the server:

```
docker compose pull && docker compose up -d
```

That takes a few seconds, and only what changed restarts. `.env`, `data` and
`certs` stay as they are. A device that still has the old page open offers to
reload in Settings > About.

**Automatic updates:** to update every night at 4, run `crontab -e` and add:

```
0 4 * * * cd /opt/appy && docker compose pull -q && docker compose up -d
```

**Stay on one version:** set `APPY_VERSION=0.4` in `.env`. You then get only
fixes for 0.4, until you change it.

From the source: `git pull && docker compose up -d --build`. From a bundle:
unpack the new one over the old folder and run `docker compose up -d --build`.

## If something is wrong

```
docker compose logs appy
docker compose logs caddy
docker compose logs nginx
```

- **The page does not open:** check that the domain points to the server and
  that ports 80 and 443 are open. The Caddy or Nginx log says what is wrong.
- **Nginx stops right after starting:** it has no certificate yet. Run the
  certbot command above.
- **Uploads of large files fail behind Cloudflare:** its proxy stops files over
  100 MB on the free plan. Set the DNS record to "DNS only".

## Without Docker

With the bundle:

```
cd /opt && tar xzf appy.tar.gz && cd appy
cp env.example .env && nano .env
chmod 600 .env && chmod +x app/bin/*
cp appy.service /etc/systemd/system/
systemctl enable --now appy
```

Appy then listens on `127.0.0.1:1017` and keeps photos in `/var/lib/appy`. Put
Caddy or Nginx in front of it, as in "Your own web server" above.
