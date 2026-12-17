# Security

Appy guards private photos, so security problems matter most.

## Reporting a problem

Please do not open a public issue. Use
[GitHub's private vulnerability reporting](https://github.com/zRuvix/Appy/security/advisories/new)
instead, with the steps to reproduce it and what an attacker could reach.
You will get an answer as soon as possible, and credit in the fix if you want it.

## Supported versions

Only the latest release gets security fixes.

## Running Appy safely

- Use a long `APP_PASSWORD`, at least 10 characters.
- Always put HTTPS in front of Appy on the internet: Caddy or Nginx from
  `compose.yml`, or your own. Do not publish port 1017 to the internet directly.
- Back up the `data` folder. It is the only copy of your photos.
