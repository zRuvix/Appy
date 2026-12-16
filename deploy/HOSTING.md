# Host Appy on your VPS

You need a Linux server (Intel, AMD or ARM), a domain or subdomain, and enough
disk space for your photos. 1 GB of memory is plenty.

## 1. Point your domain at the server

Add an `A` record for, say, `photos.example.com` with your server's IP address.
Ports 80 and 443 must be open in the server's firewall.

## 2. Copy the bundle to the server

On your computer, in the project folder:

```
scp dist/appy.tar.gz root@YOUR-SERVER-IP:/opt/
```

## 3. Install Docker, if the server does not have it

On the server:

```
curl -fsSL https://get.docker.com | sh
```

## 4. Start Appy

On the server:

```
cd /opt
tar xzf appy.tar.gz
cd appy
cp env.example .env
nano .env
docker compose up -d --build
```

In `.env`, set `APP_PASSWORD` and `DOMAIN`. Then open `https://` and your
domain. The HTTPS certificate arrives by itself within a minute.

## Where your photos are

In `/opt/appy/data`. Each photo has its own folder with the untouched original
(`original`), its small versions, and what Appy knows about it (`photo.json`).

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

Make a new bundle with `npm run bundle`, copy it to `/opt`, and run the same
commands again. `.env` and `data` are not in the bundle, so they stay:

```
cd /opt && tar xzf appy.tar.gz && cd appy && docker compose up -d --build
```

## If something is wrong

```
docker compose logs appy
docker compose logs caddy
```

- **The page does not open:** check that the domain points to the server and
  that ports 80 and 443 are open. The Caddy log says what it waits for.
- **Uploads of large files fail behind Cloudflare:** its proxy stops files over
  100 MB on the free plan. Set the DNS record to "DNS only".

## Without Docker

```
cd /opt && tar xzf appy.tar.gz && cd appy
cp env.example .env && nano .env
chmod 600 .env && chmod +x app/bin/*
cp appy.service /etc/systemd/system/
systemctl enable --now appy
```

Appy then listens on `127.0.0.1:8080` and keeps photos in `/var/lib/appy`. Put
a web server with HTTPS in front of it. With Caddy installed, this is the whole
`/etc/caddy/Caddyfile`:

```
photos.example.com {
	reverse_proxy 127.0.0.1:8080
}
```
