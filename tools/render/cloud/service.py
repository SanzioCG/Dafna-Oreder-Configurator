"""
The staff page of the render engine, apart from where it runs: orders, pictures and textures are
files in one folder, and `start(id)` is told to have an order drawn (modal_app.py: in the cloud,
local.py: on this computer).
"""

import base64
import functools
import hashlib
import hmac
import io
import json
import os
import re
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import HTMLResponse, JSONResponse
from models import add_model, change_model, models_in
from PIL import Image, ImageOps

HERE = Path(__file__).resolve().parent
RENDER = HERE.parent
sys.path.insert(0, str(RENDER))

from render import DOORS, SITE_PUBLIC, JobError, pieces_of  # noqa: E402
from studio.check import look_at  # noqa: E402
from studio.photos import key_of, photos_in  # noqa: E402
from studio.site import SITE, live_catalog, live_photo  # noqa: E402

STUDIO = ("dafna", "oq-fon")
SCENES = (*STUDIO, "ofis", "kabinet", "resepshn")
SURFACES = ("mat", "relyef", "yaltiroq")
SIGNED_IN_FOR = 30 * 24 * 3600
MOST_WAITING = 12  # orders not finished yet: a stuck finger must not spend the month's money
GIVEN_UP_AFTER = 45 * 60
ID = re.compile(r"^[0-9a-f]{32}$")
# the B2B page draws its pictures here without this page's password: its server gives the staff
# signed in there a ticket, and is asked whether a ticket is its own
B2B_SITE = SITE
TICKET = re.compile(r"^(\d{10})\.[\w-]{43}$")
TICKET_LASTS = 2 * 3600  # the longest a ticket may say of itself
B2B_MAY = re.compile(r"^/api/orders(/[0-9a-f]{32}(\.png)?)?$")
TEXTURE_NAME = re.compile(r"^[\w][\w .()#-]{0,58}[\w)]$")


class Files:
    """The folder everything is kept in. `sync` fetches others' changes, `save` hands over ours."""

    def __init__(self, folder, sync=lambda: None, save=lambda: None):
        self.folder, self.sync, self.save = Path(folder), sync, save
        self.lock = threading.RLock()

    def __getattr__(self, name):
        if name not in ("orders", "out", "textures", "models", "site"):
            raise AttributeError(name)
        folder = self.folder / name
        folder.mkdir(parents=True, exist_ok=True)
        return folder

    def order(self, id):
        return json.loads((self.orders / f"{id}.json").read_text(encoding="utf-8"))

    def write(self, order):
        file = self.orders / f"{order['id']}.json"
        whole = file.with_suffix(".part")
        whole.write_text(json.dumps(order, ensure_ascii=False), encoding="utf-8")
        whole.replace(file)
        self.save()


# ---- drawing an order (runs where the processor is)


def draw(files, id):
    """Runs render.py for one order and writes down how it ended."""
    order = files.order(id)
    order.update(status="working", started=time.time())
    files.write(order)
    folder = tempfile.TemporaryDirectory()
    # named after the scene, not the order: the same furniture asked again is found ready
    job = Path(folder.name) / f"{order['job']['scene']}.json"
    job.write_text(json.dumps(order["job"]), encoding="utf-8")
    try:
        # its own process: Blender gives a picture's memory back only when it ends
        run = subprocess.run(
            [sys.executable, str(RENDER / "render.py"), str(job)]
            + ["--textures", str(files.textures), "--out", str(files.out)]
            + ["--models", str(files.models), "--site", str(files.site)]
            + (["--draft"] if order.get("draft") else []),
            capture_output=True,
            text=True,
            encoding="utf-8",
            timeout=GIVEN_UP_AFTER - 300,
        )
        lines = run.stdout.splitlines()
        order["warnings"] = [line[2:] for line in lines if line.startswith("! ")]
        done = [line for line in lines if line.startswith("Tayyor")]
        if run.returncode == 0 and done:
            path = re.search(r"([\w.-]+\.png)", done[-1].replace("\\", "/").split("/")[-1])
            order.update(status="done", file=path.group(1))
            clear = f"{path.group(1)[:-4]}-fonsiz.png"
            if (files.out / clear).exists():
                order["clear"] = clear
        else:
            told = [line for line in run.stderr.splitlines() if line.startswith("Xato: ")]
            if not told:
                print(run.stdout[-2000:], run.stderr[-4000:], file=sys.stderr)
            order.update(status="failed", error=told[-1][6:] if told else "Dasturda xato chiqdi")
    except subprocess.TimeoutExpired:
        order.update(status="failed", error="Juda uzoq cho'zildi, to'xtatildi")
    finally:
        folder.cleanup()
    order["seconds"] = round(time.time() - order["started"])
    files.write(order)


# ---- what may be asked for


def checked_build(raw, most, wrong):
    """A B2B piece's compartments; whether they fit its size is geometry.mjs's to say."""

    def number(value, limit):
        if type(value) is not int or not 0 <= value <= limit:
            wrong("Polka va tortmalar soni noto'g'ri")
        return value

    if not isinstance(raw, dict):
        wrong("Mebelning ichi noto'g'ri yozilgan")
    build = {key: raw[key] is True for key in ("panels", "castors") if key in raw}
    if "drawers" in raw:
        build["drawers"] = number(raw["drawers"], most["drawers"])
    if "doors" in raw:
        if raw["doors"] not in ("none", "full", "lower"):
            wrong("Eshik turini tanlang")
        build["doors"] = raw["doors"]
    if "sections" in raw:
        sections = raw["sections"]
        if not isinstance(sections, list) or len(sections) > most["sections"] or not all(isinstance(s, dict) for s in sections):
            wrong("Bo'limlar soni noto'g'ri")
        build["sections"] = [
            {
                "shelves": number(s.get("shelves"), most["shelves"]),
                "drawers": number(s.get("drawers"), most["drawers"]),
                "rail": s.get("rail") is True,
            }
            for s in sections
        ]
    return build


def checked_job(raw, catalog, textures, own):
    """The order as render.py takes it; anything the page does not offer is refused."""

    def wrong(message):
        raise HTTPException(400, message)

    decors = {d["id"] for d in catalog["decors"]} | {t["name"] for t in textures}
    models = {m["id"]: m for m in catalog["models"]}
    own = {m["id"]: m for m in own if not m.get("hidden")}

    def decor(value):
        if value in (None, ""):
            return None
        if value not in decors:
            wrong("Bunday rang yo'q")
        return value

    if not isinstance(raw, dict) or raw.get("scene") not in SCENES:
        wrong("Sahnani tanlang")
    asked = raw.get("items") or []
    if not isinstance(asked, list) or len(asked) > 12:
        wrong("Mebellar soni 12 tadan oshmasin")
    items = []
    for one in asked:
        if isinstance(one, dict) and one.get("own") in own:
            if own[one["own"]]["kind"] == "other" and raw["scene"] not in STUDIO:
                wrong(f"{own[one['own']]['name']}: bu tur faqat studiyada chiqadi")
            items.append({"own": one["own"]})
            continue
        model = models.get(one.get("model")) if isinstance(one, dict) else None
        if not model:
            wrong("Bunday mebel yo'q")
        if model["kind"] == "other" and raw["scene"] not in STUDIO:
            wrong(f"{model['name']}: bu tur faqat studiyada chiqadi")
        item, params = {"model": model["id"]}, {}
        for size in model["sizes"]:
            value = (one.get("params") or {}).get(size["key"])
            if value is None:
                continue
            if type(value) is not int or not size["min"] <= value <= size["max"]:
                wrong(f"{model['name']}: o'lcham {size['min']}–{size['max']} mm oralig'ida bo'lsin")
            params[size["key"]] = value
        for key in model.get("more", ()):
            value = (one.get("params") or {}).get(key)
            if value is None:
                continue
            # whether the model has such a choice is geometry.mjs's to say
            if type(value) not in (int, bool, str) or len(str(value)) > 60:
                wrong(f"{model['name']}: tanlov noto'g'ri")
            params[key] = value
        if params:
            item["params"] = params
        for key in ("material", "front", "top"):
            if decor(one.get(key)):
                item[key] = one[key]
        if "b2b" in model and one.get("build") is not None:
            item["build"] = checked_build(one["build"], model["b2b"]["most"], wrong)
        items.append(item)
    if not items and raw["scene"] != "resepshn":
        wrong("Kamida bitta mebel qo'shing")
    if raw["scene"] in STUDIO and len(items) > 8:
        wrong("Studiyada bir martada 8 tagacha mebel bo'ladi")
    job = {"scene": raw["scene"], "items": items}
    if raw["scene"] in STUDIO:
        for key, low, high in (("turn", -180, 180), ("height", 2, 45)):
            value = raw.get(key)
            if value is None:
                continue
            if type(value) not in (int, float) or not low <= value <= high:
                wrong("Burchak noto'g'ri")
            job[key] = value
        if raw.get("doors") not in (None, *DOORS):
            wrong("Eshik holatini tanlang")
        if raw.get("doors") in ("open", "hidden"):
            job["doors"] = raw["doors"]
    if raw["scene"] == "resepshn":
        wish = raw.get("reception") or {}
        width = wish.get("width", 2400)
        if type(width) is not int or not 1600 <= width <= 3600:
            wrong("Resepshn stolining eni 1600–3600 mm oralig'ida bo'lsin")
        front, body = decor(wish.get("front")), decor(wish.get("body"))
        if not front or not body:
            wrong("Resepshn stolining ranglarini tanlang")
        job["reception"] = {"width": width, "front": front, "body": body}
    return job


def with_live(catalog, live):
    """The catalogue the page was built with, and what the office has added on /manager since."""
    photos = {id: t["url"] for id, t in ((live or {}).get("textures") or {}).items()}
    decors = [{**d, "photo": photos.get(d["id"], d["photo"])} for d in catalog["decors"]]
    for m in (live or {}).get("materials", []):
        if m.get("visible"):
            decors.append(
                {"id": m["id"], "name": m["name"], "code": m.get("code", ""), "color": m["colorHex"], "photo": photos.get(m["id"])}
            )
    return {**catalog, "decors": decors}


@functools.lru_cache(maxsize=200)
def shape_of(item, models, live):
    """What the page's 3D view needs of a piece; `item`, `live`: their JSON."""
    piece = pieces_of({"items": [json.loads(item)]}, models, json.loads(live))["pieces"][0]
    return {key: piece[key] for key in ("size", "boxes", "metal", "rounds", "rails", "decor", "decors", "mirrored") if key in piece}


@functools.lru_cache(maxsize=500)
def faults_of(file, size, changed):
    return look_at({"file": file, "size": size})


def textures_in(files):
    found, _ = photos_in(files.textures)
    return [
        {
            "name": p["name"],
            "file": p["file"].name,
            "size": p["size"],
            "surface": p["surface"],
            "faults": faults_of(p["file"], p["size"], p["file"].stat().st_mtime),
        }
        for p in found.values()
    ]


def save_texture(files, name, width, height, surface, data):
    """Keeps an uploaded photo under the name the engine reads its size from."""
    name = " ".join(name.split())
    if not TEXTURE_NAME.match(name):
        raise HTTPException(400, "Nomida faqat harf, raqam, bo'sh joy va . - # ( ) bo'lsin")
    if not (50 <= width <= 6000 and 50 <= height <= 6000) or surface not in SURFACES:
        raise HTTPException(400, "O'lcham 50–6000 mm oralig'ida bo'lsin")
    try:
        picture = Image.open(io.BytesIO(data), formats=("JPEG", "PNG", "WEBP"))
        if picture.width * picture.height > 60_000_000:
            raise HTTPException(400, "Rasm juda katta, 60 megapikseldan oshmasin")
        picture = ImageOps.exif_transpose(picture).convert("RGB")
    except (OSError, ValueError, Image.DecompressionBombError):
        raise HTTPException(400, "Rasm ochilmadi. JPG, PNG yoki WEBP yuboring") from None
    before, _ = photos_in(files.textures)
    file = files.textures / f"{name} {width}x{height} {surface}.jpg"
    picture.save(file, quality=95, subsampling=0)
    old = before.get(key_of(name))
    if old and old["file"].name != file.name:
        old["file"].unlink(missing_ok=True)  # the same decor again: the new photo takes its place
    files.save()


# ---- the page


def ask_b2b(ticket):
    """Whether the B2B page's server gave this ticket; None = it did not answer."""
    asked = urllib.request.Request(f"{B2B_SITE}/api/b2b?studio={ticket}", headers={"User-Agent": "dafna-render"})
    try:
        with urllib.request.urlopen(asked, timeout=15) as answer:
            return answer.status == 200
    except urllib.error.HTTPError as e:
        return False if e.code == 403 else None
    except OSError:
        return None


def make_app(files, catalog, password, start, secure=True, ask=ask_b2b):
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    key = hashlib.scrypt(password.encode(), salt=b"dafna-render", n=2**14, r=8, p=1)
    failures = []  # when wrong passwords were tried
    tickets, wrong_tickets = {}, []  # the B2B page's: until when each is good; when wrong ones came

    def signed(until):
        mark = hmac.new(key, str(until).encode(), hashlib.sha256).digest()
        return f"{until}.{base64.urlsafe_b64encode(mark).decode().rstrip('=')}"

    def is_signed_in(request):
        until = request.cookies.get("dafna_render", "").split(".")[0]
        if not until.isdigit() or int(until) < time.time():
            return False
        return hmac.compare_digest(signed(int(until)), request.cookies["dafna_render"])

    async def has_ticket(request):
        """The B2B page may order a picture and fetch it by its number, nothing else."""
        given = request.headers.get("authorization", "").removeprefix("Bearer ")
        found, now = TICKET.match(given), time.time()
        if not found or not B2B_MAY.match(request.url.path):
            return False
        if request.method == "GET" and request.url.path == "/api/orders":
            return False
        until = int(found[1])
        if not now < until < now + TICKET_LASTS:
            return False
        if given in tickets:
            return True
        wrong_tickets[:] = [t for t in wrong_tickets if t > now - 600]
        if len(wrong_tickets) >= 60:
            return False
        good = await run_in_threadpool(ask, given)
        if good is False:
            wrong_tickets.append(now)
        if good:
            for old in [t for t, end in tickets.items() if end < now]:
                del tickets[old]
            tickets[given] = until
        return bool(good)

    def for_b2b(response):
        response.headers["Access-Control-Allow-Origin"] = B2B_SITE
        response.headers["Access-Control-Allow-Headers"] = "authorization, content-type"
        response.headers["Access-Control-Max-Age"] = "600"
        response.headers["Vary"] = "Origin"
        return response

    @app.middleware("http")
    async def guard(request: Request, call_next):
        b2b = request.headers.get("origin") == B2B_SITE
        if b2b and request.method == "OPTIONS":
            return for_b2b(Response(status_code=204))
        if request.url.path not in ("/", "/login") and not is_signed_in(request) and not await has_ticket(request):
            refused = JSONResponse({"detail": "Qayta kiring"}, 401)
            return for_b2b(refused) if b2b else refused
        response = await call_next(request)
        if b2b:
            for_b2b(response)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["X-Robots-Tag"] = "noindex"
        return response

    @app.get("/", response_class=HTMLResponse)
    def page():
        return (HERE / "page.html").read_text(encoding="utf-8")

    @app.get("/scenes/{scene}.jpg")
    def scene_picture(scene: str):
        if scene not in SCENES:
            raise HTTPException(404, "Sahna topilmadi")
        return Response((HERE / "scenes" / f"{scene}.jpg").read_bytes(), media_type="image/jpeg")

    @app.post("/login")
    async def login(request: Request):
        now = time.time()
        failures[:] = [t for t in failures if t > now - 600]
        if len(failures) >= 10:
            raise HTTPException(429, "Ko'p marta xato kiritildi. 10 daqiqadan keyin urinib ko'ring")
        try:
            given = str((await request.json())["password"])
        except (ValueError, KeyError, TypeError):
            raise HTTPException(400, "Parolni kiriting") from None
        if not hmac.compare_digest(given.encode(), password.encode()):
            failures.append(now)
            raise HTTPException(403, "Parol noto'g'ri")
        response = JSONResponse({"ok": True})
        until = int(now + SIGNED_IN_FOR)
        response.set_cookie(
            "dafna_render", signed(until), SIGNED_IN_FOR, httponly=True, secure=secure, samesite="strict"
        )
        return response

    # the page's own copy, not in `files`: those are touched under their lock alone, and the pictures
    # already asked for must not wait for a slow site
    site, asking = Path(tempfile.mkdtemp(prefix="dafna-site-")), threading.Lock()

    def site_catalog():
        with asking:
            return live_catalog(site)

    @app.get("/api/catalog")
    def offer():
        live = site_catalog()
        with files.lock:
            files.sync()
            return {**with_live(catalog, live), "textures": textures_in(files), "own": models_in(files)}

    def orders():
        found = []
        for file in files.orders.glob("*.json"):
            order = json.loads(file.read_text(encoding="utf-8"))
            if order["status"] in ("waiting", "working") and time.time() - order["asked"] > GIVEN_UP_AFTER:
                order.update(status="failed", error="Server javob bermadi. Qayta urinib ko'ring")
            found.append(order)
        return sorted(found, key=lambda o: -o["asked"])

    @app.get("/api/orders")
    def list_orders():
        with files.lock:
            files.sync()
            return orders()[:60]

    @app.post("/api/orders")
    def new_order(raw: dict):
        live = site_catalog()
        with files.lock:
            files.sync()
            job = checked_job(raw, with_live(catalog, live), textures_in(files), models_in(files))
            jobs = [job]
            if raw.get("separate") is True and job["scene"] in STUDIO:
                jobs = [{**job, "items": [item]} for item in job["items"]]
            waiting = sum(o["status"] in ("waiting", "working") for o in orders())
            if waiting + len(jobs) > MOST_WAITING:
                raise HTTPException(429, f"Navbatda {waiting} ta rasm bor. Tugashini kuting")
            made = []
            for i, job in enumerate(jobs):
                order = {"id": uuid.uuid4().hex, "job": job, "draft": raw.get("draft") is True}
                # a hair apart, the first one newest: the list keeps the order they were asked in
                order.update(status="waiting", asked=time.time() - i / 1000)
                files.write(order)
                made.append(order)
        for order in made:
            try:
                start(order["id"])
            except Exception as e:
                print(f"start: {e!r}", file=sys.stderr)
                order.update(status="failed", error="Serverni ishga tushirib bo'lmadi")
                with files.lock:
                    files.write(order)
        return made

    @app.post("/api/spin")
    def spin(raw: dict):
        live = site_catalog()
        with files.lock:
            files.sync()
            job = checked_job(raw, with_live(catalog, live), textures_in(files), models_in(files))
        try:
            return [
                shape_of(json.dumps(item), files.models, json.dumps(live))
                for item in job["items"]
            ]
        except JobError as e:
            raise HTTPException(400, str(e)) from None

    @app.get("/spin.js")
    def spin_code():
        return Response((HERE / "dist/spin.js").read_bytes(), media_type="text/javascript")

    @app.get("/api/orders/{id}.png")
    def picture(id: str, fonsiz: bool = False):
        if not ID.match(id):
            raise HTTPException(404, "Rasm topilmadi")
        with files.lock:
            files.sync()
            try:
                data = (files.out / files.order(id)["clear" if fonsiz else "file"]).read_bytes()
            except (FileNotFoundError, KeyError):
                raise HTTPException(404, "Rasm topilmadi") from None
        return Response(data, media_type="image/png", headers={"Cache-Control": "private, max-age=86400"})

    @app.get("/api/orders/{id}")
    def one_order(id: str):
        if not ID.match(id):
            raise HTTPException(404, "Rasm topilmadi")
        with files.lock:
            files.sync()
            found = next((o for o in orders() if o["id"] == id), None)
        if not found:
            raise HTTPException(404, "Rasm topilmadi")
        return found

    def small_photo(file, headers=None):
        with Image.open(file) as photo:
            small = photo.convert("RGB")
        small.thumbnail((240, 240))
        out = io.BytesIO()
        small.save(out, "JPEG", quality=85)
        return Response(out.getvalue(), media_type="image/jpeg", headers=headers)

    @app.get("/api/textures/{file}")
    def thumbnail(file: str):
        with files.lock:
            files.sync()
            if file not in {p.name for p in files.textures.iterdir()}:
                raise HTTPException(404, "Tekstura topilmadi")
            return small_photo(files.textures / file)

    @app.get("/api/decors/{id}.jpg")
    def decor_photo(id: str):
        """The site's own photo of a catalogue board, for the colour picker."""
        photo = next((d["photo"] for d in with_live(catalog, site_catalog())["decors"] if d["id"] == id), None)
        if photo and photo.startswith("https:"):
            with asking:
                file = live_photo(site, photo)
        else:
            file = photo and SITE_PUBLIC / photo.lstrip("/")
        if not file:
            raise HTTPException(404, "Tekstura topilmadi")
        return small_photo(file, {"Cache-Control": "private, max-age=600"})

    async def upload(request, most):
        data = bytearray()
        async for part in request.stream():
            data += part
            if len(data) > most * 1_000_000:
                raise HTTPException(413, f"Fayl {most} MB dan oshmasin")
        return bytes(data)

    def changed(change, *given):
        with files.lock:
            files.sync()
            change(files, *given)
            return {"textures": textures_in(files), "own": models_in(files)}

    @app.post("/api/textures")
    async def add_texture(request: Request, name: str, width: int, height: int, surface: str = "relyef"):
        data = await upload(request, 40)
        return await run_in_threadpool(changed, save_texture, name, width, height, surface, data)

    @app.post("/api/models")
    async def new_model(request: Request, name: str, kind: str, height: int):
        data = await upload(request, 80)
        return await run_in_threadpool(changed, add_model, name, kind, height, data)

    @app.post("/api/models/{id}/turn")
    def turn_model(id: str):
        return changed(change_model, id, True, False)

    @app.post("/api/models/{id}/hide")
    def hide_model(id: str):
        return changed(change_model, id, False, True)

    return app
