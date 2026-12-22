#!/usr/bin/env python3
import concurrent.futures
import json
import threading
import time
import unittest
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit, parse_qsl

import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "templates"))
import ncm_proxy

class FakeNCMServer:
    def __init__(self):
        self.calls = []
        self.lock = threading.Lock()
        self.fail_405_once = set()
        self.fail_601_once = set()
        self.unplayable_ids = set()
        self.playable_ids = set()
        self.custom_responses = {}
        self.delay = 0.02

        outer = self
        class H(BaseHTTPRequestHandler):
            def do_GET(self):
                time.sleep(outer.delay)
                with outer.lock:
                    outer.calls.append((time.monotonic(), self.path))
                    if self.path in outer.fail_405_once:
                        outer.fail_405_once.remove(self.path)
                        body = json.dumps({"code": 405, "msg": "rate limit"}).encode()
                        self.send_response(405)
                        self.send_header("Content-Type", "application/json")
                        self.send_header("Content-Length", str(len(body)))
                        self.end_headers()
                        self.wfile.write(body)
                        return
                    if self.path in outer.fail_601_once:
                        outer.fail_601_once.remove(self.path)
                        body = json.dumps({"code": -601, "message": "请求超时！"}).encode()
                        self.send_response(400)
                        self.send_header("Content-Type", "application/json")
                        self.send_header("Content-Length", str(len(body)))
                        self.end_headers()
                        self.wfile.write(body)
                        return
                sp = urlsplit(self.path)
                if sp.path in outer.custom_responses:
                    body = json.dumps(outer.custom_responses[sp.path]).encode()
                    self.send_response(200)
                    self.send_header("Content-Type", "application/json")
                    self.send_header("Content-Length", str(len(body)))
                    self.end_headers()
                    self.wfile.write(body)
                    return
                if sp.path.startswith("/song/url"):
                    qs = dict(parse_qsl(sp.query))
                    tid = qs.get("id")
                    if tid in outer.unplayable_ids:
                        body = json.dumps({"code": 200, "data": [{"id": int(tid), "url": None, "code": 404, "br": 0}]}).encode()
                        self.send_response(200)
                        self.send_header("Content-Type", "application/json")
                        self.send_header("Content-Length", str(len(body)))
                        self.end_headers()
                        self.wfile.write(body)
                        return
                    if tid in outer.playable_ids:
                        body = json.dumps({"code": 200, "data": [{"id": int(tid), "url": f"http://m701.music.126.net/{tid}.mp3", "code": 200, "br": 320000}]}).encode()
                        self.send_response(200)
                        self.send_header("Content-Type", "application/json")
                        self.send_header("Content-Length", str(len(body)))
                        self.end_headers()
                        self.wfile.write(body)
                        return
                body = json.dumps({"code": 200, "path": self.path}).encode()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            def log_message(self, *a): pass

        self.srv = ThreadingHTTPServer(("127.0.0.1", 0), H)
        self.port = self.srv.server_address[1]
        self.t = threading.Thread(target=self.srv.serve_forever, daemon=True)
        self.t.start()

    def close(self):
        self.srv.shutdown()
        self.srv.server_close()

class TestNcmProxy(unittest.TestCase):
    def setUp(self):
        self.fake = FakeNCMServer()
        self.state = ncm_proxy.ProxyState(
            upstream=f"http://127.0.0.1:{self.fake.port}",
            min_interval=0.12,
            cache_ttl=60,
            retry_backoff=0.1,
        )
        self.proxy = ThreadingHTTPServer(("127.0.0.1", 0), ncm_proxy.make_handler(self.state))
        self.port = self.proxy.server_address[1]
        self.pt = threading.Thread(target=self.proxy.serve_forever, daemon=True)
        self.pt.start()

    def tearDown(self):
        self.proxy.shutdown()
        self.proxy.server_close()
        self.fake.close()

    def get(self, path):
        with urllib.request.urlopen(f"http://127.0.0.1:{self.port}{path}", timeout=5) as r:
            return r.status, json.loads(r.read())

    def test_1_cache_hit_and_timestamp_normalization(self):
        s1, d1 = self.get("/search?keywords=tsunami&type=1&timestamp=111")
        s2, d2 = self.get("/search?type=1&keywords=tsunami&timestamp=222")
        self.assertEqual(s1, 200)
        self.assertEqual(s2, 200)
        self.assertEqual(len(self.fake.calls), 1)
        self.assertEqual(self.state.stats["cache_hits"], 1)

    def test_2_no_cache_for_song_url_and_login(self):
        self.get("/song/url/v1?id=123")
        self.get("/song/url/v1?id=123")
        self.get("/login/status")
        self.get("/login/status")
        self.assertEqual(len(self.fake.calls), 4)

    def test_3_inflight_deduplication(self):
        self.fake.delay = 0.08
        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex:
            res = list(ex.map(lambda _: self.get("/artist/album?id=999"), range(4)))
        self.assertTrue(all(s == 200 for s, _ in res))
        self.assertEqual(len(self.fake.calls), 1)
        self.assertGreaterEqual(self.state.stats["dedup_hits"], 1)

    def test_4_rate_limit_pacing(self):
        paths = [f"/search?keywords=q{i}&type=1" for i in range(4)]
        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex:
            res = list(ex.map(self.get, paths))
        self.assertTrue(all(s == 200 for s, _ in res))
        self.assertEqual(len(self.fake.calls), 4)
        times = [t for t, _ in self.fake.calls]
        gaps = [times[i+1] - times[i] for i in range(len(times)-1)]
        self.assertTrue(all(g >= 0.10 for g in gaps), f"Expected pacing >=0.10s, got {gaps}")

    def test_5_retry_on_405(self):
        self.fake.fail_405_once.add("/search?keywords=retryme&type=1")
        status, data = self.get("/search?keywords=retryme&type=1")
        self.assertEqual(status, 200)
        self.assertEqual(data["code"], 200)
        self.assertEqual(self.state.stats["retries_405"], 1)
        self.assertEqual(len(self.fake.calls), 2)


    def test_6_retry_on_timeout_601(self):
        self.fake.fail_601_once.add("/artist/album?id=21310")
        status, data = self.get("/artist/album?id=21310")
        self.assertEqual(status, 200)
        self.assertEqual(data["code"], 200)
        self.assertEqual(self.state.stats["retries_405"], 1)
        self.assertEqual(len(self.fake.calls), 2)


    def test_7_express_lane_not_blocked_by_search(self):
        # Saturate search lane with 4 searches (takes ~0.5s), concurrently call /song/url/v1 -> must finish fast (<0.15s)!
        self.fake.delay = 0.01
        with concurrent.futures.ThreadPoolExecutor(max_workers=6) as ex:
            search_futs = [ex.submit(self.get, f"/search?keywords=slow{i}&type=1") for i in range(4)]
            time.sleep(0.03)
            t0 = time.monotonic()
            st, _ = self.get("/song/url/v1?id=555&level=exhigh")
            dt = time.monotonic() - t0
            for f in search_futs:
                f.result()
        self.assertEqual(st, 200)
        self.assertLess(dt, 0.15, f"Express lane was blocked by search queue ({dt:.3f}s)")

    def test_8_negative_cache_unplayable_song_url_across_levels(self):
        self.fake.unplayable_ids.add("185833")
        self.fake.playable_ids.add("999888")

        s1, d1 = self.get("/song/url/v1?id=185833&level=exhigh")
        s2, d2 = self.get("/song/url/v1?id=185833&level=higher")
        s3, d3 = self.get("/song/url/v1?id=185833&level=standard")
        self.assertEqual((s1, s2, s3), (200, 200, 200))
        self.assertIsNone(d1["data"][0]["url"])
        self.assertIsNone(d2["data"][0]["url"])
        self.assertIsNone(d3["data"][0]["url"])
        self.assertEqual(len(self.fake.calls), 1, "Unplayable track fallback levels must hit negative cache")
        self.assertEqual(self.state.stats["neg_cache_hits"], 2)

        # Playable track must NEVER be cached
        p1, dp1 = self.get("/song/url/v1?id=999888&level=exhigh")
        p2, dp2 = self.get("/song/url/v1?id=999888&level=exhigh")
        self.assertEqual((p1, p2), (200, 200))
        self.assertTrue(dp1["data"][0]["url"].startswith("http://"))
        self.assertTrue(dp2["data"][0]["url"].startswith("http://"))
        self.assertEqual(len(self.fake.calls), 3)
        self.assertEqual(self.state.stats["neg_cache_hits"], 2)

    def test_9_filter_unplayable_playlist_and_album_tracks(self):
        self.fake.custom_responses["/playlist/track/all"] = {
            "code": 200,
            "songs": [
                {"id": 1, "name": "RemovedTrack"},
                {"id": 2, "name": "PlayableTrack"},
                {"id": 3, "name": "CloudDriveTrack"},
                {"id": 4, "name": "PurchasedTrack"},
            ],
            "privileges": [
                {"id": 1, "subp": 0, "pl": 0, "cs": False},
                {"id": 2, "subp": 1, "pl": 320000, "cs": False},
                {"id": 3, "subp": 0, "pl": 0, "cs": True},
                {"id": 4, "subp": 0, "pl": 320000, "cs": False},
            ],
        }
        st, data = self.get("/playlist/track/all?id=100&limit=500&offset=0")
        self.assertEqual(st, 200)
        self.assertEqual([s["id"] for s in data["songs"]], [2, 3, 4])
        self.assertEqual([p["id"] for p in data["privileges"]], [2, 3, 4])
        self.assertEqual(self.state.stats["filtered_unplayable"], 1)

        self.fake.custom_responses["/album"] = {
            "code": 200,
            "songs": [
                {"id": 10, "name": "Jay1", "privilege": {"id": 10, "subp": 0, "pl": 0, "cs": False}},
                {"id": 11, "name": "Jay2", "privilege": {"id": 11, "subp": 0, "pl": 0, "cs": False}},
            ],
        }
        st2, data2 = self.get("/album?id=18886")
        self.assertEqual(st2, 200)
        self.assertEqual(data2["songs"], [])
        self.assertEqual(self.state.stats["filtered_unplayable"], 3)

    def test_10_playlist_eof_shortcircuit(self):
        # Short playlist (2 songs < 0.8 * 500): offset=500 must short-circuit without calling upstream
        self.fake.custom_responses["/playlist/track/all"] = {
            "code": 200,
            "songs": [{"id": 1, "name": "A"}, {"id": 2, "name": "B"}],
            "privileges": [{"id": 1, "subp": 1, "pl": 320000}, {"id": 2, "subp": 1, "pl": 320000}],
        }
        st0, d0 = self.get("/playlist/track/all?id=777&limit=500&offset=0")
        st1, d1 = self.get("/playlist/track/all?id=777&limit=500&offset=500")
        self.assertEqual((st0, st1), (200, 200))
        self.assertEqual(len(d0["songs"]), 2)
        self.assertEqual(d1["songs"], [])
        self.assertEqual(len(self.fake.calls), 1, "Short playlist offset=500 must not hit upstream")
        self.assertEqual(self.state.stats["eof_shortcircuit_hits"], 1)

        # Near-full playlist (45 songs >= 0.8 * 50): offset=50 MUST still hit upstream (no false EOF)
        self.fake.custom_responses["/playlist/track/all"] = {
            "code": 200,
            "songs": [{"id": i, "name": f"S{i}"} for i in range(45)],
            "privileges": [{"id": i, "subp": 1, "pl": 320000} for i in range(45)],
        }
        self.get("/playlist/track/all?id=888&limit=50&offset=0")
        self.get("/playlist/track/all?id=888&limit=50&offset=50")
        self.assertEqual(len(self.fake.calls), 3, "Near-full playlist must NOT falsely short-circuit next page")

if __name__ == "__main__":
    unittest.main(verbosity=2)
