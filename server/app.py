#!/usr/bin/env python3
"""Felix' Workshop — Self-hosted static file + anonymous counter server.

Zero external dependencies (Python 3 stdlib + SQLite).
Stores ONLY aggregate daily counts (day, page, kind, n) where kind is
'visit' or 'use' — no IPs, no cookies, no user agents, no session IDs.

Usage:
    # Run behind Caddy / Nginx on a VPS (recommended):
    WORKSHOP_STATS_TOKEN="your-secret" python3 server/app.py --host 127.0.0.1 --port 8780 --db /var/lib/workshop/stats.sqlite

    # Local preview with no-store cache headers:
    python3 server/app.py --port 8771 --dev

    # Print stats table directly in the terminal (e.g. over SSH):
    python3 server/app.py --db /var/lib/workshop/stats.sqlite --dump --days 30
"""
import argparse
import datetime
import hmac
import json
import mimetypes
import os
import posixpath
import sqlite3
import sys
import threading
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, unquote, urlparse

VALID_PAGES = frozenset([
    "index",
    "abecedarian",
    "bingo-cards",
    "bridge-days",
    "chiptune-tracker",
    "draw-svg",
    "eclipse-countdown",
    "eclipse-recon",
    "expression-problem",
    "fourier-atelier",
    "fourier-bench",
    "metadata-cleaner",
    "morse-bench",
    "morse-key",
    "network-inspector",
    "neuron-bench",
    "odometer",
    "overprint",
    "pdf-toolkit",
    "portrait",
    "random-numbers",
    "room-planner",
    "route-sheet",
    "star-chart",
])

VALID_KINDS = frozenset(["visit", "use"])

BLOCKED_PREFIXES = (
    "server",
    "tools",
    "docs",
    ".git",
    ".claude",
    ".ruff_cache",
)

BLOCKED_FILES = frozenset([
    "serve.py",
    "decisions.md",
    "readme.md",
    "cname",
    ".gitignore",
    ".nojekyll",
])

# Ensure modern web MIME types on minimal Linux VPS images
mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("application/javascript", ".mjs")
mimetypes.add_type("application/wasm", ".wasm")
mimetypes.add_type("image/svg+xml", ".svg")
mimetypes.add_type("font/woff2", ".woff2")
mimetypes.add_type("text/css", ".css")
mimetypes.add_type("application/json", ".json")


class StatsStore:
    """Thread-safe SQLite counter storing strictly (day, page, kind, n)."""

    def __init__(self, db_path):
        self.db_path = db_path
        parent = os.path.dirname(os.path.abspath(db_path))
        if parent and db_path != ":memory:":
            os.makedirs(parent, exist_ok=True)
        self._lock = threading.Lock()
        self._conn = sqlite3.connect(db_path, check_same_thread=False, timeout=5.0)
        self._conn.execute("PRAGMA journal_mode=WAL")
        self._conn.execute("PRAGMA synchronous=NORMAL")
        self._conn.execute(
            """
            CREATE TABLE IF NOT EXISTS counts (
                day  TEXT NOT NULL,
                page TEXT NOT NULL,
                kind TEXT NOT NULL,
                n    INTEGER NOT NULL DEFAULT 0,
                PRIMARY KEY (day, page, kind)
            )
            """
        )
        self._conn.commit()

    def record(self, page, kind, day=None):
        if page not in VALID_PAGES or kind not in VALID_KINDS:
            return False
        if day is None:
            day = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d")
        with self._lock:
            self._conn.execute(
                """
                INSERT INTO counts (day, page, kind, n)
                VALUES (?, ?, ?, 1)
                ON CONFLICT(day, page, kind) DO UPDATE SET n = n + 1
                """,
                (day, page, kind),
            )
            self._conn.commit()
        return True

    def query(self, days=30):
        since = None
        if days is not None and days > 0:
            cutoff = datetime.datetime.now(datetime.timezone.utc).date() - datetime.timedelta(days=days - 1)
            since = cutoff.strftime("%Y-%m-%d")

        with self._lock:
            if since:
                rows = self._conn.execute(
                    "SELECT day, page, kind, n FROM counts WHERE day >= ? ORDER BY day ASC",
                    (since,),
                ).fetchall()
            else:
                rows = self._conn.execute(
                    "SELECT day, page, kind, n FROM counts ORDER BY day ASC"
                ).fetchall()

        by_page = {p: {"page": p, "visits": 0, "uses": 0} for p in VALID_PAGES}
        by_day = {}
        totals = {"visits": 0, "uses": 0, "tool_visits": 0, "tool_uses": 0}

        for day, page, kind, n in rows:
            if page not in by_page:
                continue
            d_entry = by_day.setdefault(day, {"day": day, "visits": 0, "uses": 0})
            if kind == "visit":
                by_page[page]["visits"] += n
                d_entry["visits"] += n
                totals["visits"] += n
                if page != "index":
                    totals["tool_visits"] += n
            elif kind == "use":
                by_page[page]["uses"] += n
                d_entry["uses"] += n
                totals["uses"] += n
                if page != "index":
                    totals["tool_uses"] += n

        pages_list = []
        for entry in by_page.values():
            v = entry["visits"]
            u = entry["uses"]
            entry["rate"] = round((u / v) * 100.0, 1) if (entry["page"] != "index" and v > 0) else None
            pages_list.append(entry)

        pages_list.sort(key=lambda r: (-r["uses"], -r["visits"], r["page"]))
        days_list = [by_day[k] for k in sorted(by_day.keys())]

        return {
            "days": days if (days is not None and days > 0) else "all",
            "since": since,
            "totals": totals,
            "by_page": pages_list,
            "by_day": days_list,
        }

    def close(self):
        with self._lock:
            self._conn.close()


def is_blocked_path(url_path):
    clean = posixpath.normpath(unquote(url_path))
    parts = [p for p in clean.split("/") if p]
    if not parts:
        return False
    first = parts[0].lower()
    if first in BLOCKED_PREFIXES:
        return True
    if any(p.startswith(".") for p in parts):
        return True
    if len(parts) == 1 and first in BLOCKED_FILES:
        return True
    last = parts[-1].lower()
    if last.endswith((".sqlite", ".sqlite3", ".db", ".db-wal", ".db-shm", ".py", ".env")):
        return True
    return False


def make_handler(root_dir, store, token, dev_mode, stats_html_path):
    class WorkshopHandler(SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=root_dir, **kwargs)

        def log_message(self, fmt, *args):
            # Intentionally omit client IP from access logs
            if dev_mode:
                sys.stderr.write("[workshop] %s\n" % (fmt % args))

        def _check_token(self, query_params):
            if not token:
                return True
            auth = self.headers.get("Authorization", "")
            supplied = ""
            if auth.startswith("Bearer "):
                supplied = auth[7:].strip()
            elif "token" in query_params and query_params["token"]:
                supplied = query_params["token"][0]
            return bool(supplied) and hmac.compare_digest(supplied, token)

        def _send_json(self, status, data):
            body = json.dumps(data, separators=(",", ":")).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Robots-Tag", "noindex")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def _send_empty(self, status):
            self.send_response(status)
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", "0")
            self.end_headers()

        def end_headers(self):
            if dev_mode:
                self.send_header("Cache-Control", "no-store, must-revalidate")
                self.send_header("Expires", "0")
            super().end_headers()

        def send_header(self, keyword, value):
            if dev_mode and keyword.lower() in ("last-modified", "etag"):
                return
            super().send_header(keyword, value)

        def do_POST(self):
            parsed = urlparse(self.path)
            if parsed.path != "/api/hit":
                self._send_empty(HTTPStatus.NOT_FOUND)
                return

            try:
                length = int(self.headers.get("Content-Length", "0"))
            except ValueError:
                self._send_empty(HTTPStatus.BAD_REQUEST)
                return

            if length <= 0 or length > 512:
                self._send_empty(HTTPStatus.BAD_REQUEST)
                return

            raw = self.rfile.read(length)
            try:
                payload = json.loads(raw.decode("utf-8"))
            except (UnicodeDecodeError, json.JSONDecodeError):
                self._send_empty(HTTPStatus.BAD_REQUEST)
                return

            if not isinstance(payload, dict):
                self._send_empty(HTTPStatus.BAD_REQUEST)
                return

            page = payload.get("page")
            kind = payload.get("type")
            if not isinstance(page, str) or not isinstance(kind, str):
                self._send_empty(HTTPStatus.BAD_REQUEST)
                return

            if not store.record(page, kind):
                self._send_empty(HTTPStatus.BAD_REQUEST)
                return

            self._send_empty(HTTPStatus.NO_CONTENT)

        def do_GET(self):
            parsed = urlparse(self.path)
            path = parsed.path

            if path == "/api/stats":
                params = parse_qs(parsed.query)
                if not self._check_token(params):
                    self._send_json(HTTPStatus.UNAUTHORIZED, {"error": "unauthorized"})
                    return
                days_raw = params.get("days", ["30"])[0]
                if days_raw == "all":
                    days = 0
                else:
                    try:
                        days = max(1, min(3650, int(days_raw)))
                    except ValueError:
                        days = 30
                self._send_json(HTTPStatus.OK, store.query(days=days))
                return

            if path in ("/stats", "/stats/"):
                if not os.path.isfile(stats_html_path):
                    self._send_empty(HTTPStatus.NOT_FOUND)
                    return
                with open(stats_html_path, "rb") as f:
                    body = f.read()
                self.send_response(HTTPStatus.OK)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Cache-Control", "no-store")
                self.send_header("X-Robots-Tag", "noindex")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return

            if path.startswith("/api/"):
                self._send_empty(HTTPStatus.NOT_FOUND)
                return

            if is_blocked_path(path):
                self._send_empty(HTTPStatus.NOT_FOUND)
                return

            super().do_GET()

        def do_HEAD(self):
            parsed = urlparse(self.path)
            if parsed.path.startswith("/api/") or is_blocked_path(parsed.path):
                self._send_empty(HTTPStatus.NOT_FOUND)
                return
            super().do_HEAD()

    return WorkshopHandler


def dump_cli(store, days):
    data = store.query(days=days)
    label = f"last {days} days" if days and days > 0 else "all time"
    t = data["totals"]
    print(f"Felix' Workshop stats ({label})")
    print(f"Total visits: {t['visits']}  |  Tool visits: {t['tool_visits']}  |  Tool uses: {t['tool_uses']}")
    print()
    print(f"{'PAGE':<22} {'VISITS':>8} {'USES':>8} {'USE %':>8}")
    print("-" * 50)
    for row in data["by_page"]:
        if row["visits"] == 0 and row["uses"] == 0:
            continue
        rate = f"{row['rate']:.1f}%" if row["rate"] is not None else "—"
        print(f"{row['page']:<22} {row['visits']:>8} {row['uses']:>8} {rate:>8}")


def main():
    script_dir = os.path.dirname(os.path.abspath(__file__))
    default_root = os.path.dirname(script_dir)
    default_db = os.path.join(script_dir, "stats.sqlite")

    parser = argparse.ArgumentParser(description="Felix' Workshop static + anonymous stats server")
    parser.add_argument("--host", default="127.0.0.1", help="Bind host (default 127.0.0.1)")
    parser.add_argument("--port", type=int, default=8780, help="Bind port (default 8780)")
    parser.add_argument("--root", default=default_root, help="Static site root directory")
    parser.add_argument("--db", default=os.environ.get("WORKSHOP_STATS_DB", default_db), help="SQLite database path")
    parser.add_argument("--token", default=os.environ.get("WORKSHOP_STATS_TOKEN", ""), help="Bearer token for /api/stats")
    parser.add_argument("--dev", action="store_true", help="Disable HTTP caching and log requests")
    parser.add_argument("--dump", action="store_true", help="Print stats summary and exit")
    parser.add_argument("--days", type=int, default=30, help="Window in days for --dump (0 = all time)")
    args = parser.parse_args()

    store = StatsStore(args.db)
    if args.dump:
        dump_cli(store, args.days)
        store.close()
        return

    if args.host not in ("127.0.0.1", "localhost", "::1") and not args.token:
        sys.stderr.write("Warning: running on non-loopback host without WORKSHOP_STATS_TOKEN!\n")

    stats_html = os.path.join(script_dir, "stats.html")
    handler_cls = make_handler(os.path.abspath(args.root), store, args.token, args.dev, stats_html)
    httpd = ThreadingHTTPServer((args.host, args.port), handler_cls)
    mode = "dev/no-store" if args.dev else "prod"
    print(f"Felix' Workshop on http://{args.host}:{args.port} ({mode}, db={args.db})")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nstopped")
    finally:
        httpd.server_close()
        store.close()


if __name__ == "__main__":
    main()
