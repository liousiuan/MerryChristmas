from contextlib import asynccontextmanager
from pathlib import Path
from urllib.parse import urlsplit

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, RedirectResponse
from sqlalchemy import select
from starlette.datastructures import Headers

from . import admin, archive, auth
from .auth import Admin, can_visit, require_visitor, session_valid
from .config import BACKUP_LIMIT, DISK_LIMIT, MEDIA_LIMIT, MIB, PAGES_ORIGIN, SECURE_COOKIES, STUDIO
from .database import Asset, DB, Release, initialize, live_release, read_draft, studio_settings
from .media import IMAGE_KINDS, inside, prepare_media, referenced, variant
from .schemas import Content
from .viewer import media_endpoint, viewer_document


@asynccontextmanager
async def lifespan(_app):
    initialize()
    yield


app = FastAPI(title="Christmas Studio", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


class RequestGuard:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        path = scope["path"]
        headers = Headers(scope=scope)
        limit = (BACKUP_LIMIT + MIB if path == "/api/admin/backup/restore"
                 else min(max(MEDIA_LIMIT.values()), DISK_LIMIT) + MIB if path == "/api/admin/assets"
                 else 2 * MIB)
        if scope["method"] in {"POST", "PUT", "PATCH", "DELETE"}:
            origin = headers.get("origin")
            expected_scheme = "https" if SECURE_COOKIES else scope["scheme"]
            if (headers.get("sec-fetch-site") == "cross-site" or origin
                    and (urlsplit(origin).scheme != expected_scheme
                         or urlsplit(origin).netloc.casefold() != headers.get("host", "").casefold())):
                await JSONResponse({"detail": "只允许从本站提交操作。"}, status_code=403)(scope, receive, send)
                return
            length = headers.get("content-length")
            if length and (not length.isdigit() or int(length) > limit):
                await JSONResponse({"detail": "请求数据超过允许大小。"}, status_code=413)(scope, receive, send)
                return

        total = 0

        async def bounded_receive():
            nonlocal total
            message = await receive()
            if message["type"] == "http.request":
                total += len(message.get("body", b""))
                if total > limit:
                    raise HTTPException(413, "请求数据超过允许大小。")
            return message

        async def safe_send(message):
            if message["type"] == "http.response.start":
                message["headers"] = [
                    *message.get("headers", []),
                    (b"x-content-type-options", b"nosniff"),
                    (b"referrer-policy", b"same-origin"),
                ]
                if path.startswith("/api/"):
                    message["headers"].append((b"cache-control", b"private, no-store"))
                if PAGES_ORIGIN and path.startswith("/api/pages/") and scope["method"] in {"GET", "HEAD"}:
                    message["headers"].append((b"vary", b"Origin"))
                    if headers.get("origin") == PAGES_ORIGIN:
                        message["headers"].append((b"access-control-allow-origin", PAGES_ORIGIN.encode("ascii")))
            await send(message)

        await self.app(scope, bounded_receive, safe_send)


app.add_middleware(RequestGuard)
app.include_router(auth.router)
app.include_router(admin.router)
app.include_router(archive.router)


@app.exception_handler(RequestValidationError)
def invalid_request(_request, error):
    problem = error.errors()[0]
    if problem.get("type") == "value_error":
        message = problem.get("msg", "").removeprefix("Value error, ")
    else:
        field = str(problem.get("loc", ("",))[-1])
        message = f"请检查输入字段「{field}」的格式与范围。"
    return JSONResponse({"detail": message}, status_code=422)


def viewer_assets(db: DB, content: Content):
    ids = list(referenced(content, public=True))
    return {asset.id: asset for asset in db.scalars(select(Asset).where(Asset.id.in_(ids)))}


def published_document(db: DB, release: Release, resolve=media_endpoint):
    content = Content.model_validate(release.data)
    return viewer_document(content, viewer_assets(db, content), resolve, f"{release.project_id}.{release.number}")


def pages_release(db: DB):
    if not PAGES_ORIGIN:
        raise HTTPException(404, "尚未启用 GitHub Pages 同步。")
    settings = studio_settings(db)
    if settings.visitor_password_hash:
        raise HTTPException(401, "此作品需要访问密码。")
    return live_release(db, settings)


def pages_media_url(asset: Asset, name: str):
    return f"/api/pages/media/{asset.id}/{name}"


@app.get("/healthz")
def healthy(db: DB):
    if not all((STUDIO / document).is_file() for document in ("index.html", "studio.html")):
        raise HTTPException(503, "展示与后台尚未构建。")
    live_release(db)
    return {"ok": True}


@app.get("/api/public/config")
def public_config(request: Request, db: DB):
    require_visitor(request, db)
    return published_document(db, live_release(db))[0]


@app.get("/api/pages/config")
def pages_config(db: DB):
    return published_document(db, pages_release(db), pages_media_url)[0]


@app.get("/api/preview/config")
def preview_config(db: DB, _admin: Admin):
    _, content = read_draft(db, studio_settings(db).active_project_id)
    assets = prepare_media(db, content, strict=False)
    return viewer_document(content, assets, media_endpoint)[0]


def media_file(asset: Asset | None, name: str):
    if asset is None:
        raise HTTPException(404, "找不到该资源。")
    file = variant(asset, name)
    if not file.is_file():
        raise HTTPException(404, "媒体文件不存在。")
    mime = "image/webp" if asset.kind in IMAGE_KINDS and not name.startswith("original.") else asset.mime
    return FileResponse(file, media_type=mime)


@app.get("/api/media/{identifier}/{name}")
def serve_media(identifier: str, name: str, request: Request, db: DB):
    if not session_valid(request, db, "admin"):
        require_visitor(request, db)
        _, allowed = published_document(db, live_release(db))
        if name not in allowed.get(identifier, set()):
            raise HTTPException(404, "找不到该资源。")
    return media_file(db.get(Asset, identifier), name)


@app.api_route("/api/pages/media/{identifier}/{name}", methods=["GET", "HEAD"])
def pages_media(identifier: str, name: str, db: DB):
    _, allowed = published_document(db, pages_release(db))
    if name not in allowed.get(identifier, set()):
        raise HTTPException(404, "找不到该资源。")
    return media_file(db.get(Asset, identifier), name)


def html(file: str, studio_mode: str = ""):
    try:
        source = (STUDIO / file).read_text(encoding="utf-8")
    except OSError:
        return HTMLResponse("请先运行安装脚本或 npm run build:studio。", status_code=503)
    additions = '<base href="/">'
    if studio_mode:
        additions += f'<meta name="christmas-studio" content="{studio_mode}">'
    return HTMLResponse(source.replace("<head>", f"<head>{additions}", 1), headers={
        "Cache-Control": "private, no-store",
        "Content-Security-Policy": "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; "
                                   "style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "
                                   "media-src 'self' data: blob:; font-src 'self' data:; "
                                   "worker-src 'self' blob:; object-src 'none'; base-uri 'self'; "
                                   "frame-ancestors 'self'; form-action 'self'",
    })


@app.get("/")
def index(request: Request, db: DB):
    if not can_visit(request, db):
        return RedirectResponse("/access", status_code=303)
    return html("index.html", "live")


@app.get("/preview")
def preview_page(request: Request, db: DB):
    if not session_valid(request, db, "admin"):
        return RedirectResponse("/admin/login", status_code=303)
    return html("index.html", "preview")


@app.get("/access")
def access_page():
    return html("studio.html")


@app.get("/admin")
@app.get("/admin/{section}")
def admin_page(request: Request, db: DB, section: str = ""):
    if section not in {"", "login", "photos", "themes", "audio", "messages", "gifts", "gestures", "assets", "settings"}:
        raise HTTPException(404, "找不到后台页面。")
    if section != "login" and not session_valid(request, db, "admin"):
        return RedirectResponse("/admin/login", status_code=303)
    return html("studio.html")


@app.get("/assets/{name:path}")
def static_asset(name: str, db: DB, request: Request):
    path = inside(STUDIO / "assets", name)
    if not path.is_file():
        raise HTTPException(404, "文件不存在。")
    protected = name.startswith(("photos/", "art/"))
    if protected:
        require_visitor(request, db)
    mime = {".js": "text/javascript", ".css": "text/css", ".wasm": "application/wasm"}.get(path.suffix)
    return FileResponse(path, media_type=mime, headers={
        "Cache-Control": "private, no-store" if protected else "public, max-age=3600",
    })


@app.get("/favicon.svg")
def favicon():
    path = STUDIO / "favicon.svg"
    if not path.is_file():
        raise HTTPException(404)
    return FileResponse(path, media_type="image/svg+xml")
