#!/usr/bin/env python3
"""Zero-copy hardlink mirror converting Frigate UTC recording paths to local-timezone filenames."""
import os
import re
import shutil
from datetime import datetime, timedelta, timezone

TZ_OFFSET_HOURS = float(os.environ.get("LOCAL_TZ_OFFSET_HOURS", "8"))
LOCAL_TZ = timezone(timedelta(hours=TZ_OFFSET_HOURS))
MEDIA = os.environ.get("FRIGATE_MEDIA_DIR", "/media/frigate")
MIRROR = os.path.join(MEDIA, ".local_mirror")
REC_SRC = os.path.join(MEDIA, "recordings")
CLIP_SRC = os.path.join(MEDIA, "clips")

desired = {}

# 1) Recordings: /media/frigate/recordings/YYYY-MM-DD/HH/<cam>/MM.SS.mp4 (UTC)
rec_re = re.compile(r"^(\d{4}-\d{2}-\d{2})/(\d{2})/([^/]+)/(\d{2})\.(\d{2})\.mp4$")
if os.path.isdir(REC_SRC):
    for root, _, files in os.walk(REC_SRC):
        for fn in files:
            if not fn.endswith(".mp4"):
                continue
            full = os.path.join(root, fn)
            rel = os.path.relpath(full, REC_SRC)
            m = rec_re.match(rel)
            if not m:
                continue
            d_str, hh, cam, mm, ss = m.groups()
            dt_utc = datetime.strptime(f"{d_str} {hh}:{mm}:{ss}", "%Y-%m-%d %H:%M:%S").replace(tzinfo=timezone.utc)
            dt_loc = dt_utc.astimezone(LOCAL_TZ)
            dst_rel = os.path.join("recordings", dt_loc.strftime("%Y-%m-%d"), cam, dt_loc.strftime("%Y-%m-%d_%H-%M-%S") + ".mp4")
            desired[os.path.join(MIRROR, dst_rel)] = full

# 2) Clips/snapshots
if os.path.isdir(CLIP_SRC):
    for root, _, files in os.walk(CLIP_SRC):
        for fn in files:
            if not fn.endswith((".jpg", ".jpeg", ".webp", ".png")):
                continue
            full = os.path.join(root, fn)
            ext = os.path.splitext(fn)[1]
            dt_loc = datetime.fromtimestamp(os.path.getmtime(full), tz=timezone.utc).astimezone(LOCAL_TZ)
            cam = fn.split("-")[0] if "-" in fn else "clips"
            dst_rel = os.path.join("clips", dt_loc.strftime("%Y-%m-%d"), cam, dt_loc.strftime("%Y-%m-%d_%H-%M-%S") + ext)
            desired[os.path.join(MIRROR, dst_rel)] = full

for dst, src in desired.items():
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    if os.path.exists(dst):
        try:
            if os.stat(dst).st_ino == os.stat(src).st_ino:
                continue
        except OSError:
            pass
        os.unlink(dst)
    try:
        os.link(src, dst)
    except OSError:
        shutil.copy2(src, dst)

if os.path.isdir(MIRROR):
    for root, dirs, files in os.walk(MIRROR, topdown=False):
        for fn in files:
            p = os.path.join(root, fn)
            if p not in desired:
                try:
                    os.unlink(p)
                except OSError:
                    pass
        for d in dirs:
            dp = os.path.join(root, d)
            try:
                if not os.listdir(dp):
                    os.rmdir(dp)
            except OSError:
                pass
