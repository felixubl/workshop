#!/usr/bin/env python3
"""Self-test for server/app.py: anonymous counters, validation, auth, and security."""
import json
import os
import sqlite3
import tempfile
import threading
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer

import app as workshop_server


def request(url, method="GET", body=None, headers=None):
    req = urllib.request.Request(url, method=method, data=body, headers=headers or {})
    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            return resp.status, resp.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as err:
        return err.code, err.read().decode("utf-8", errors="replace")


def main():
    repo_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    stats_html = os.path.join(os.path.dirname(os.path.abspath(__file__)), "stats.html")
    token = "test-secret-token-123"

    with tempfile.TemporaryDirectory() as tmp:
        db_path = os.path.join(tmp, "stats.sqlite")
        store = workshop_server.StatsStore(db_path)
        handler = workshop_server.make_handler(repo_root, store, token, True, stats_html)
        httpd = ThreadingHTTPServer(("127.0.0.1", 0), handler)
        port = httpd.server_address[1]
        base = f"http://127.0.0.1:{port}"
        thread = threading.Thread(target=httpd.serve_forever, daemon=True)
        thread.start()

        try:
            # 1. Static serving works for index & tool
            code, html = request(f"{base}/")
            assert code == 200 and "Felix'" in html, f"Expected 200 index, got {code}"
            code, html = request(f"{base}/bridge-days/")
            assert code == 200 and "Bridge Days" in html, f"Expected 200 bridge-days, got {code}"

            # 2. Private files & directories are strictly blocked
            for blocked in ("/server/app.py", "/.git/HEAD", "/DECISIONS.md", "/serve.py", "/server/stats.sqlite"):
                code, _ = request(f"{base}{blocked}")
                assert code == 404, f"Expected 404 for {blocked}, got {code}"

            # 3. Valid visit and use hits succeed with 204
            for payload in (
                {"page": "index", "type": "visit"},
                {"page": "bridge-days", "type": "visit"},
                {"page": "bridge-days", "type": "use"},
                {"page": "pdf-toolkit", "type": "visit"},
                {"page": "pdf-toolkit", "type": "visit"},
                {"page": "pdf-toolkit", "type": "use"},
            ):
                code, _ = request(
                    f"{base}/api/hit",
                    method="POST",
                    body=json.dumps(payload).encode("utf-8"),
                    headers={"Content-Type": "text/plain"},
                )
                assert code == 204, f"Expected 204 for {payload}, got {code}"

            # 4. Invalid payloads are rejected with 400
            for bad in (
                b'{"page":"unknown-slug","type":"visit"}',
                b'{"page":"bridge-days","type":"click"}',
                b'not-json',
                b'{"page":"index","type":"visit","pad":"' + b'x' * 600 + b'"}',
            ):
                code, _ = request(f"{base}/api/hit", method="POST", body=bad)
                assert code == 400, f"Expected 400 for {bad[:40]!r}, got {code}"

            # 5. /api/stats enforces token
            code, _ = request(f"{base}/api/stats")
            assert code == 401, f"Expected 401 without token, got {code}"
            code, _ = request(f"{base}/api/stats", headers={"Authorization": "Bearer wrong"})
            assert code == 401, f"Expected 401 with wrong token, got {code}"

            # 6. /api/stats returns accurate aggregate counts
            code, body = request(f"{base}/api/stats?days=7", headers={"Authorization": f"Bearer {token}"})
            assert code == 200, f"Expected 200 with valid token, got {code}"
            data = json.loads(body)
            assert data["totals"] == {"visits": 4, "uses": 2, "tool_visits": 3, "tool_uses": 2}, data["totals"]
            by_page = {r["page"]: r for r in data["by_page"]}
            assert by_page["bridge-days"]["visits"] == 1 and by_page["bridge-days"]["uses"] == 1
            assert by_page["bridge-days"]["rate"] == 100.0
            assert by_page["pdf-toolkit"]["visits"] == 2 and by_page["pdf-toolkit"]["uses"] == 1
            assert by_page["pdf-toolkit"]["rate"] == 50.0

            # 7. Private /stats dashboard HTML serves with 200
            code, html = request(f"{base}/stats")
            assert code == 200 and "Workshop Stats" in html

            # 8. Database schema holds strictly 4 non-identifying columns (day, page, kind, n)
            conn = sqlite3.connect(db_path)
            cols = [row[1] for row in conn.execute("PRAGMA table_info(counts)").fetchall()]
            conn.close()
            assert cols == ["day", "page", "kind", "n"], f"Unexpected columns: {cols}"

            print("PASS  All server/app.py tests passed (8 checks)")
        finally:
            httpd.shutdown()
            httpd.server_close()
            store.close()


if __name__ == "__main__":
    main()
