"""
The site's live catalogue: the boards the office added on /manager and the photos it gave to boards,
the ones the configurator shows. Kept in a folder: when the site does not answer, the last known is used.
"""

import hashlib
import json
import os
import time
import urllib.request
from pathlib import Path
from urllib.parse import urlsplit

SITE = os.environ.get("DAFNA_B2B_SITE", "https://konfigurator.dafna.uz")
PHOTOS = ".public.blob.vercel-storage.com"  # where /manager keeps the photos (server/catalog.ts)
FRESH = 60  # seconds an answer is good for
MOST = 20_000_000


def fetch(url):
    asked = urllib.request.Request(url, headers={"User-Agent": "dafna-render"})
    with urllib.request.urlopen(asked, timeout=10) as answer:
        data = answer.read(MOST + 1)
    if len(data) > MOST:
        raise OSError("the file is too large")
    return data


def keep(file, data):
    file.parent.mkdir(parents=True, exist_ok=True)
    part = file.with_name(f"{file.name}.{os.getpid()}.part")
    part.write_bytes(data)
    part.replace(file)


def live_catalog(folder, get=fetch):
    """{materials, textures, ...} as GET /api/catalog gives it; None = never seen yet."""
    file = Path(folder) / "catalog.json"
    try:
        known = json.loads(file.read_text(encoding="utf-8"))
    except (FileNotFoundError, ValueError):
        known = {"asked": 0, "catalog": None}
    if 0 <= time.time() - known["asked"] < FRESH:
        return known["catalog"]
    try:
        catalog = json.loads(get(f"{SITE}/api/catalog"))
        if not isinstance(catalog["materials"], list) or not isinstance(catalog["hardware"], list):
            raise ValueError("not a catalogue")
    except (OSError, ValueError, KeyError, TypeError):
        return known["catalog"]
    keep(file, json.dumps({"asked": time.time(), "catalog": catalog}).encode())
    return catalog


def live_photo(folder, url, get=fetch):
    """The file of a photo from /manager, fetched once; None = it cannot be had now."""
    at = urlsplit(url)
    if at.scheme != "https" or not (at.hostname or "").endswith(PHOTOS):
        return None
    file = Path(folder) / f"{hashlib.sha256(url.encode()).hexdigest()[:24]}{Path(at.path).suffix.lower() or '.jpg'}"
    if not file.exists():
        try:
            keep(file, get(url))
        except OSError:
            return None
    return file
