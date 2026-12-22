#!/usr/bin/env python3
import json
import os
import threading
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit, parse_qsl, urlencode

UPSTREAM = os.environ.get("NCM_UPSTREAM", "http://127.0.0.1:3002").rstrip("/")
LISTEN_HOST = os.environ.get("NCM_LISTEN_HOST", "127.0.0.1")
LISTEN_PORT = int(os.environ.get("NCM_LISTEN_PORT", "3000"))
SEARCH_MIN_INTERVAL = float(os.environ.get("NCM_MIN_INTERVAL", "0.25"))
CACHE_TTL = float(os.environ.get("NCM_CACHE_TTL", "300"))
PLAYLIST_CACHE_TTL = float(os.environ.get("NCM_PLAYLIST_CACHE_TTL", "1800"))
PREWARM_FILE = os.environ.get("NCM_PREWARM_FILE", os.path.join(os.path.dirname(os.path.abspath(__file__)), "prewarm_playlists.json"))
PREWARM_INTERVAL = float(os.environ.get("NCM_PREWARM_INTERVAL", "1500"))
PREWARM_PACE = float(os.environ.get("NCM_PREWARM_PACE", "1.5"))
NEGATIVE_URL_TTL = float(os.environ.get("NCM_NEG_URL_TTL", "600"))
RETRY_BACKOFF = float(os.environ.get("NCM_RETRY_BACKOFF", "1.0"))

SEARCH_PREFIXES = ("/search", "/cloudsearch")
EXPRESS_PREFIXES = ("/song/url", "/playlist/", "/login", "/user/", "/scrobble")
CACHEABLE_PREFIXES = (
    "/search",
    "/cloudsearch",
    "/artist/",
    "/artists",
    "/album",
    "/song/detail",
    "/lyric",
    "/simi/",
    "/playlist/track/all",
)
NO_CACHE_PREFIXES = (
    "/login",
    "/song/url",
    "/user/",
    "/scrobble",
    "/logout",
    "/register",
)

class ProxyState:
    def __init__(self, upstream=UPSTREAM, min_interval=SEARCH_MIN_INTERVAL, cache_ttl=CACHE_TTL, retry_backoff=RETRY_BACKOFF, neg_url_ttl=NEGATIVE_URL_TTL):
        self.upstream = upstream.rstrip("/")
        self.min_interval = min_interval
        self.cache_ttl = cache_ttl
        self.neg_url_ttl = neg_url_ttl
        self.retry_backoff = retry_backoff
        self.cache = {}       # key -> (expire_ts, status, headers, body)
        self.neg_url_cache = {}  # track_id -> (expire_ts, status, headers, body)
        self.playlist_eof = {}   # playlist_id -> (expire_ts, eof_offset)
        self.inflight = {}    # key -> threading.Event
        self.lock = threading.Lock()
        self.search_pace_lock = threading.Lock()
        self.meta_sem = threading.Semaphore(4)
        self.last_search_call = 0.0
        self.stats = {"cache_hits": 0, "neg_cache_hits": 0, "filtered_unplayable": 0, "eof_shortcircuit_hits": 0, "prewarm_pages": 0, "dedup_hits": 0, "upstream_calls": 0, "retries_405": 0, "express_calls": 0}

    def is_cacheable(self, path_only):
        if any(path_only.startswith(p) for p in NO_CACHE_PREFIXES):
            return False
        return any(path_only.startswith(p) for p in CACHEABLE_PREFIXES)

    def normalize_key(self, raw_path):
        sp = urlsplit(raw_path)
        qs = [(k, v) for k, v in parse_qsl(sp.query, keep_blank_values=True) if k not in ("timestamp", "cookie")]
        qs.sort()
        return sp.path + ("?" + urlencode(qs) if qs else "")

    def _do_http(self, method, raw_path, headers, body):
        with self.lock:
            self.stats["upstream_calls"] += 1
        url = self.upstream + raw_path
        fwd_headers = {}
        for k in ("Cookie", "User-Agent", "Content-Type", "Accept"):
            if k in headers:
                fwd_headers[k] = headers[k]
        req = urllib.request.Request(url, data=body, headers=fwd_headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=8) as resp:
                status = resp.status
                resp_body = resp.read()
                ct = resp.headers.get("Content-Type", "application/json; charset=utf-8")
                return status, [("Content-Type", ct)], resp_body
        except urllib.error.HTTPError as e:
            resp_body = e.read()
            ct = e.headers.get("Content-Type", "application/json; charset=utf-8") if e.headers else "application/json"
            return e.code, [("Content-Type", ct)], resp_body
        except Exception as e:
            err = json.dumps({"code": 502, "msg": str(e)}).encode()
            return 502, [("Content-Type", "application/json")], err

    def _call_upstream_once(self, method, raw_path, path_only, headers, body):
        # 1. Express Fast Lane: playback URLs & playlists NEVER wait behind search/metadata!
        if any(path_only.startswith(p) for p in EXPRESS_PREFIXES):
            with self.lock:
                self.stats["express_calls"] += 1
            return self._do_http(method, raw_path, headers, body)

        # 2. Search Lane: gentle serial pacing to prevent NetEase 405 burst rate-limit
        if any(path_only.startswith(p) for p in SEARCH_PREFIXES):
            with self.search_pace_lock:
                now = time.monotonic()
                wait = self.min_interval - (now - self.last_search_call)
                if wait > 0:
                    time.sleep(wait)
                self.last_search_call = time.monotonic()
            return self._do_http(method, raw_path, headers, body)

        # 3. Metadata Lane: bounded concurrency (4 parallel) without serial bottleneck
        with self.meta_sem:
            return self._do_http(method, raw_path, headers, body)

    def _is_retryable(self, status, body):
        if status in (405, 502, 503, 504):
            return True
        try:
            d = json.loads(body)
            if isinstance(d, dict) and d.get("code") in (405, -601):
                return True
        except Exception:
            pass
        return False

    def _extract_single_song_url_id(self, path_only, query):
        if not path_only.startswith("/song/url"):
            return None
        for k, v in parse_qsl(query, keep_blank_values=False):
            if k == "id":
                v = v.strip()
                if v and "," not in v:
                    return v
                return None
        return None

    def _parse_playlist_page(self, path_only, query):
        if path_only != "/playlist/track/all":
            return None
        qs = dict(parse_qsl(query, keep_blank_values=False))
        pid = qs.get("id", "").strip()
        if not pid:
            return None
        try:
            limit = int(qs.get("limit", "500"))
            offset = int(qs.get("offset", "0"))
        except ValueError:
            return None
        return pid, limit, offset

    def _record_playlist_eof_if_short(self, page_info, status, raw_body):
        if page_info is None or status != 200:
            return
        pid, limit, offset = page_info
        if limit <= 0:
            return
        try:
            d = json.loads(raw_body)
            if isinstance(d, dict) and d.get("code") == 200 and isinstance(d.get("songs"), list):
                raw_count = len(d["songs"])
                # Conservative threshold (0.8 * limit) avoids false EOF when NetEase drops a few deleted IDs from a full 500-song page
                if raw_count < int(limit * 0.8):
                    with self.lock:
                        self.playlist_eof[pid] = (time.monotonic() + PLAYLIST_CACHE_TTL, offset + limit)
        except Exception:
            pass

    def _is_priv_unplayable(self, priv):
        if not isinstance(priv, dict):
            return False
        return priv.get("subp") == 0 and (priv.get("pl") or 0) == 0 and not priv.get("cs")

    def _filter_unplayable_tracks(self, path_only, status, body):
        if status != 200 or path_only not in ("/playlist/track/all", "/album"):
            return body
        try:
            d = json.loads(body)
        except Exception:
            return body
        if not isinstance(d, dict) or d.get("code") != 200:
            return body
        songs = d.get("songs")
        if not isinstance(songs, list) or not songs:
            return body

        removed = 0
        if path_only == "/playlist/track/all":
            privs = d.get("privileges")
            if not isinstance(privs, list) or not privs:
                return body
            priv_by_id = {p.get("id"): p for p in privs if isinstance(p, dict) and p.get("id") is not None}
            new_songs = []
            kept_ids = set()
            for s in songs:
                if not isinstance(s, dict):
                    continue
                sid = s.get("id")
                if self._is_priv_unplayable(priv_by_id.get(sid)):
                    removed += 1
                    continue
                new_songs.append(s)
                kept_ids.add(sid)
            if removed == 0:
                return body
            d["songs"] = new_songs
            d["privileges"] = [p for p in privs if isinstance(p, dict) and p.get("id") in kept_ids]
        elif path_only == "/album":
            new_songs = []
            for s in songs:
                if not isinstance(s, dict):
                    continue
                if self._is_priv_unplayable(s.get("privilege")):
                    removed += 1
                    continue
                new_songs.append(s)
            if removed == 0:
                return body
            d["songs"] = new_songs

        with self.lock:
            self.stats["filtered_unplayable"] += removed
        return json.dumps(d, ensure_ascii=False, separators=(",", ":")).encode("utf-8")

    def _is_unplayable_song_url_resp(self, status, body):
        if status != 200:
            return False
        try:
            d = json.loads(body)
            if isinstance(d, dict) and d.get("code") == 200:
                data = d.get("data")
                if isinstance(data, list) and len(data) == 1 and isinstance(data[0], dict):
                    return data[0].get("url") is None
        except Exception:
            pass
        return False

    def handle(self, method, raw_path, headers, body):
        sp = urlsplit(raw_path)
        path_only = sp.path
        if path_only == "/_proxy_health":
            with self.lock:
                payload = json.dumps({"ok": True, **self.stats}).encode()
            return 200, [("Content-Type", "application/json")], payload

        neg_track_id = self._extract_single_song_url_id(path_only, sp.query) if method == "GET" else None
        if neg_track_id is not None:
            with self.lock:
                hit = self.neg_url_cache.get(neg_track_id)
                if hit and hit[0] > time.monotonic():
                    self.stats["neg_cache_hits"] += 1
                    return hit[1], hit[2], hit[3]

        page_info = self._parse_playlist_page(path_only, sp.query) if method == "GET" else None
        if page_info is not None and page_info[2] > 0:
            pid, _limit, offset = page_info
            with self.lock:
                eof = self.playlist_eof.get(pid)
                if eof and eof[0] > time.monotonic() and offset >= eof[1]:
                    self.stats["eof_shortcircuit_hits"] += 1
                    return 200, [("Content-Type", "application/json; charset=utf-8")], b'{"code":200,"songs":[],"privileges":[]}'

        cacheable = (method == "GET") and self.is_cacheable(path_only)
        key = self.normalize_key(raw_path) if cacheable else None
        ttl = PLAYLIST_CACHE_TTL if path_only.startswith("/playlist/") else self.cache_ttl

        if cacheable:
            while True:
                with self.lock:
                    now = time.monotonic()
                    hit = self.cache.get(key)
                    if hit and hit[0] > now:
                        self.stats["cache_hits"] += 1
                        return hit[1], hit[2], hit[3]
                    ev = self.inflight.get(key)
                    if ev is None:
                        ev = threading.Event()
                        self.inflight[key] = ev
                        owner = True
                        break
                    owner = False
                ev.wait(timeout=15)
                with self.lock:
                    hit = self.cache.get(key)
                    if hit and hit[0] > time.monotonic():
                        self.stats["dedup_hits"] += 1
                        return hit[1], hit[2], hit[3]
                break
        else:
            owner = False
            ev = None

        try:
            status, resp_headers, resp_body = self._call_upstream_once(method, raw_path, path_only, headers, body)
            if self._is_retryable(status, resp_body):
                with self.lock:
                    self.stats["retries_405"] += 1
                backoff = min(self.retry_backoff, 0.3) if any(path_only.startswith(p) for p in EXPRESS_PREFIXES) else self.retry_backoff
                time.sleep(backoff)
                status, resp_headers, resp_body = self._call_upstream_once(method, raw_path, path_only, headers, body)

            self._record_playlist_eof_if_short(page_info, status, resp_body)
            resp_body = self._filter_unplayable_tracks(path_only, status, resp_body)

            if neg_track_id is not None and self._is_unplayable_song_url_resp(status, resp_body):
                with self.lock:
                    if len(self.neg_url_cache) > 2000:
                        self.neg_url_cache.clear()
                    self.neg_url_cache[neg_track_id] = (time.monotonic() + self.neg_url_ttl, status, resp_headers, resp_body)
            elif cacheable and status == 200 and not self._is_retryable(status, resp_body):
                with self.lock:
                    if len(self.cache) > 1000:
                        self.cache.clear()
                    self.cache[key] = (time.monotonic() + ttl, status, resp_headers, resp_body)
            return status, resp_headers, resp_body
        finally:
            if owner and ev is not None:
                with self.lock:
                    self.inflight.pop(key, None)
                    ev.set()

def make_handler(state: ProxyState):
    class Handler(BaseHTTPRequestHandler):
        def _proxy(self, method):
            length = int(self.headers.get("Content-Length", "0") or "0")
            body = self.rfile.read(length) if length > 0 else None
            status, headers, resp_body = state.handle(method, self.path, self.headers, body)
            self.send_response(status)
            for k, v in headers:
                self.send_header(k, v)
            self.send_header("Content-Length", str(len(resp_body)))
            self.end_headers()
            self.wfile.write(resp_body)

        def do_GET(self):
            self._proxy("GET")

        def do_POST(self):
            self._proxy("POST")

        def log_message(self, fmt, *args):
            pass
    return Handler

def _prewarm_loop(state: ProxyState):
    time.sleep(5)
    while True:
        try:
            if os.path.exists(PREWARM_FILE):
                with open(PREWARM_FILE, "r", encoding="utf-8") as f:
                    pids = json.load(f)
                for pid in pids:
                    offset = 0
                    while offset <= 3000:
                        st, _, body = state.handle("GET", f"/playlist/track/all?id={pid}&limit=500&offset={offset}", {}, None)
                        with state.lock:
                            state.stats["prewarm_pages"] += 1
                        if st != 200:
                            break
                        with state.lock:
                            eof = state.playlist_eof.get(str(pid))
                            is_eof = bool(eof and eof[0] > time.monotonic() and (offset + 500) >= eof[1])
                        if is_eof:
                            break
                        try:
                            d = json.loads(body)
                            if not d.get("songs"):
                                break
                        except Exception:
                            break
                        offset += 500
                        time.sleep(PREWARM_PACE)
                    time.sleep(PREWARM_PACE)
        except Exception:
            pass
        time.sleep(PREWARM_INTERVAL)

def main():
    state = ProxyState()
    threading.Thread(target=_prewarm_loop, args=(state,), daemon=True).start()
    srv = ThreadingHTTPServer((LISTEN_HOST, LISTEN_PORT), make_handler(state))
    srv.serve_forever()

if __name__ == "__main__":
    main()
