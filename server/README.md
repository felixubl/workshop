# Self-hosting Felix' Workshop on a VPS

`server/app.py` serves the static workshop and a tiny SQLite counter for anonymous **visits** and **tool uses** with zero external dependencies (Python 3 stdlib only).

## Privacy guarantees

The SQLite database has a single table with four columns:

```sql
counts(day TEXT, page TEXT, kind TEXT, n INTEGER)
```

- Only validated page slugs (`index` or one of the 23 tools) and `kind` (`visit` or `use`) are accepted.
- No IP addresses, cookies, User-Agents, referrers, timestamps, or user inputs are stored or logged.
- `server/`, `tools/`, `docs/`, `.git/`, and dotfiles are blocked from HTTP serving.

## Quick start on a Linux VPS

```bash
git clone https://github.com/felixubl/workshop.git /srv/workshop
sudo mkdir -p /var/lib/workshop && sudo chown $USER:$USER /var/lib/workshop

# Generate a private token for viewing /stats and /api/stats
export WORKSHOP_STATS_TOKEN="$(python3 -c 'import secrets; print(secrets.token_urlsafe(24))')"

python3 /srv/workshop/server/app.py \
  --host 127.0.0.1 \
  --port 8780 \
  --db /var/lib/workshop/stats.sqlite
```

### systemd service (`/etc/systemd/system/workshop.service`)

```ini
[Unit]
Description=Felix Workshop
After=network.target

[Service]
Type=simple
User=www-data
WorkingDirectory=/srv/workshop
Environment=WORKSHOP_STATS_TOKEN=replace-with-secret
ExecStart=/usr/bin/python3 /srv/workshop/server/app.py --host 127.0.0.1 --port 8780 --db /var/lib/workshop/stats.sqlite
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

### Caddy (`/etc/caddy/Caddyfile`)

```caddy
workshop.fubl.org {
    reverse_proxy 127.0.0.1:8780
}
```

### Nginx

```nginx
server {
    listen 443 ssl http2;
    server_name workshop.fubl.org;

    location / {
        proxy_pass http://127.0.0.1:8780;
        proxy_set_header Host $host;
    }
}
```

## Viewing stats

- **Web dashboard**: open `https://workshop.fubl.org/stats` and enter `WORKSHOP_STATS_TOKEN`.
- **Over SSH**:
  ```bash
  python3 /srv/workshop/server/app.py --db /var/lib/workshop/stats.sqlite --dump --days 30
  ```
- **JSON API**:
  ```bash
  curl -H "Authorization: Bearer $WORKSHOP_STATS_TOKEN" "https://workshop.fubl.org/api/stats?days=30"
  ```
