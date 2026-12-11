from fastapi import APIRouter, HTTPException, Request
from pydantic import Field
from sqlalchemy import delete, func, select
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import UploadFile

from .auth import Admin, hasher
from .config import DISK_LIMIT, STUDIO
from .database import (
    Asset, DB, LoginSession, Project, Release, last_release, live_release,
    make_release, read_draft, save_draft, studio_settings, write,
)
from .media import asset_info, display_name, prepare_media, remove_asset_files, store_upload, usages
from .schemas import Content, DraftWrite, Publish, Short, StudioModel, seeded_content
from .viewer import media_endpoint, viewer_document

router = APIRouter(prefix="/api/admin")


class Revision(StudioModel):
    project: int = Field(ge=1)
    revision: int = Field(ge=0)


class AssetRename(StudioModel):
    name: Short
    category: Short = ""


class ProjectName(StudioModel):
    name: Short
    duplicate: bool = False


class PrivateMode(StudioModel):
    enabled: bool
    password: str = Field("", max_length=256)


def require_revision(draft, body):
    if draft.project_id != body.project or draft.revision != body.revision:
        raise HTTPException(409, "草稿已在其他页面更新。请先重新载入草稿。")


def summaries(release):
    return {"id": release.id, "project": release.project_id, "number": release.number,
            "note": release.note, "created_at": release.created_at}


def payload(draft, content):
    return {"revision": draft.revision, "updated_at": draft.updated_at, "content": content.model_dump()}


@router.get("/overview")
def overview(db: DB, _admin: Admin):
    settings = studio_settings(db)
    project = db.get(Project, settings.active_project_id)
    draft, content = read_draft(db, project.id)
    published = live_release(db)
    recent = last_release(db, project.id)
    return {
        "project": {"id": project.id, "name": project.name},
        "projects": [{"id": item.id, "name": item.name} for item in db.scalars(select(Project).order_by(Project.id))],
        "theme": content.theme, "publishedTheme": published.data["theme"],
        "photos": len(content.photos), "assets": db.scalar(select(func.count()).select_from(Asset)),
        "used": db.scalar(select(func.coalesce(func.sum(Asset.size), 0)).where(Asset.builtin == "")),
        "limit": DISK_LIMIT, "modified": draft.updated_at, "release": summaries(published),
        "dirty": recent is None or recent.data != content.model_dump(),
        "private": bool(settings.visitor_password_hash),
        "site": {"path": "/", "published": (STUDIO / "index.html").is_file()},
    }


@router.get("/draft")
def get_draft(db: DB, _admin: Admin):
    draft, content = read_draft(db, studio_settings(db).active_project_id)
    return payload(draft, content)


@router.put("/draft")
def put_draft(body: DraftWrite, db: DB, _admin: Admin):
    with write(db):
        project_id = studio_settings(db).active_project_id
        draft, _ = read_draft(db, project_id)
        require_revision(draft, body)
        prepare_media(db, body.content, strict=False)
        draft = save_draft(db, project_id, body.content, body.revision + 1)
    return payload(draft, body.content)


@router.post("/draft/reset/{mode}")
def reset_draft(mode: Short, body: Revision, db: DB, _admin: Admin):
    if mode not in {"defaults", "discard"}:
        raise HTTPException(404, "重置选项无效。")
    with write(db):
        project_id = studio_settings(db).active_project_id
        draft, _ = read_draft(db, project_id)
        require_revision(draft, body)
        recent = last_release(db, project_id) if mode == "discard" else None
        content = Content.model_validate(recent.data) if recent else seeded_content()
        draft = save_draft(db, project_id, content, body.revision + 1)
    return payload(draft, content)


@router.post("/preview")
def preview(body: Content, db: DB, _admin: Admin):
    assets = prepare_media(db, body, strict=False)
    return viewer_document(body, assets, media_endpoint)[0]


@router.get("/assets")
def assets(db: DB, _admin: Admin):
    names = usages(db)
    return [asset_info(asset, names.get(asset.id, ()))
            for asset in db.scalars(select(Asset).order_by(Asset.created_at.desc(), Asset.name))]


@router.post("/assets", status_code=201)
async def upload_asset(request: Request, db: DB, _admin: Admin):
    async with request.form(max_files=1, max_fields=3) as form:
        upload = form.get("file")
        kind, category = form.get("kind", ""), form.get("category", "")
        if not isinstance(upload, UploadFile) or not isinstance(kind, str) or not isinstance(category, str):
            raise HTTPException(422, "请选择要上传的媒体文件。")
        asset, duplicate = await run_in_threadpool(store_upload, db, upload, kind, category[:80])
    return {"asset": asset_info(asset), "duplicate": duplicate}


@router.patch("/assets/{identifier}")
def rename_asset(identifier: str, body: AssetRename, db: DB, _admin: Admin):
    with write(db):
        asset = db.get(Asset, identifier)
        if not asset:
            raise HTTPException(404, "资源已不存在。")
        asset.name, asset.category = display_name(body.name), display_name(body.category, "")[:80]
    return asset_info(asset, usages(db).get(identifier, ()))


@router.delete("/assets/{identifier}")
def delete_asset(identifier: str, db: DB, _admin: Admin):
    with write(db):
        asset = db.get(Asset, identifier)
        if not asset:
            raise HTTPException(404, "资源已不存在。")
        if asset.builtin:
            raise HTTPException(409, "系统示例会用于恢复默认配置。可在相册中移除该照片。")
        references = usages(db).get(identifier, [])
        if references:
            raise HTTPException(409, "该资源仍被引用：" + "、".join(references[:6]))
        slot = asset.slot
        db.delete(asset)
    remove_asset_files(slot)
    return {"ok": True}


@router.get("/releases")
def releases(db: DB, _admin: Admin):
    settings = studio_settings(db)
    history = db.scalars(select(Release).where(Release.project_id == settings.active_project_id)
                         .order_by(Release.number.desc()))
    return {"live": settings.published_release_id, "releases": [summaries(item) for item in history]}


@router.post("/releases", status_code=201)
def publish(body: Publish, db: DB, _admin: Admin):
    with write(db):
        project_id = studio_settings(db).active_project_id
        draft, content = read_draft(db, project_id)
        require_revision(draft, body)
        prepare_media(db, content)
        release = make_release(db, project_id, content, body.note or "正式发布")
    return summaries(release)


@router.post("/releases/{release_id}/rollback")
def rollback(release_id: int, db: DB, _admin: Admin):
    with write(db):
        target = db.get(Release, release_id)
        if not target or target.project_id != studio_settings(db).active_project_id:
            raise HTTPException(404, "所选版本不存在。")
        content = Content.model_validate(target.data)
        prepare_media(db, content)
        release = make_release(db, target.project_id, content, f"回滚自版本 {target.number}")
    return summaries(release)


@router.post("/projects", status_code=201)
def new_project(body: ProjectName, db: DB, _admin: Admin):
    with write(db):
        settings = studio_settings(db)
        if db.scalar(select(func.count()).select_from(Project)) >= 10:
            raise HTTPException(409, "最多保存 10 个项目。")
        content = read_draft(db, settings.active_project_id)[1] if body.duplicate else seeded_content()
        project = Project(name=body.name.strip() or "新的星愿")
        db.add(project)
        db.flush()
        save_draft(db, project.id, content, 0)
        settings.active_project_id = project.id
    return {"id": project.id, "name": project.name}


@router.put("/projects/{project_id}/select")
def select_project(project_id: int, db: DB, _admin: Admin):
    with write(db):
        if not db.get(Project, project_id):
            raise HTTPException(404, "项目不存在。")
        studio_settings(db).active_project_id = project_id
    return {"ok": True}


@router.put("/settings/privacy")
def privacy(body: PrivateMode, db: DB, _admin: Admin):
    with write(db):
        settings = studio_settings(db)
        if body.enabled and (body.password or not settings.visitor_password_hash):
            if len(body.password) < 8:
                raise HTTPException(422, "访问密码至少需要 8 个字符。")
            settings.visitor_password_hash = hasher.hash(body.password)
        elif not body.enabled:
            settings.visitor_password_hash = ""
        db.execute(delete(LoginSession).where(LoginSession.kind == "visitor"))
    return {"private": bool(settings.visitor_password_hash)}
