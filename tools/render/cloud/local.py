"""
The staff page on this computer, without the cloud:  python cloud/local.py <password> [port]
Everything it makes goes into cloud/data/.
"""

import json
import os
import queue
import subprocess
import sys
import tempfile
import threading
from pathlib import Path

import uvicorn

from service import HERE, RENDER, Files, draw, make_app


def catalog():
    with tempfile.TemporaryDirectory() as folder:
        out = Path(folder) / "catalog.json"
        subprocess.run(["node", str(RENDER / "geometry.mjs"), "--catalog", str(out)], check=True)
        return json.loads(out.read_text(encoding="utf-8"))


def main():
    files, waiting = Files(os.environ.get("DAFNA_DATA", HERE / "data")), queue.Queue()

    def work():
        while True:
            draw(files, waiting.get())

    threading.Thread(target=work, daemon=True).start()
    app = make_app(files, catalog(), sys.argv[1], waiting.put, secure=False)
    uvicorn.run(app, host="127.0.0.1", port=int(sys.argv[2]) if len(sys.argv) > 2 else 5190)


if __name__ == "__main__":
    main()
