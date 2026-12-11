import json
import os
import re
import stat
import tempfile
from pathlib import Path, PurePosixPath
from uuid import uuid4
from zipfile import BadZipFile, ZIP_DEFLATED, ZIP_STORED, ZipFile

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import FileResponse
from pydantic import Field, ValidationError, model_validator
from sqlalchemy import delete, select
from starlette.background import BackgroundTask
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import UploadFile

from .auth import Admin
from .config import BACKUP_LIMIT, DISK_LIMIT, MEDIA, MEDIA_LIMIT, MIB, SCHEMA, TEMP, VIEWER
from .database import (
    Asset, DB, Draft, PARTS, Project, Release, live_release, read_draft,
    save_draft, studio_settings, timestamp, write,
)
from .media import copy_limited, display_name, inside, inspect_file, original, prepare_media, remove_asset_files, variant
from .schemas import AssetKind, Content, Identifier, Short, StudioModel
from .viewer import viewer_document

router = APIRouter(prefix="/api/admin")


class SavedAsset(StudioModel):
    id: Identifier
    kind: AssetKind
    name: Short
    category: Short
    size: int = Field(gt=0, le=max(MEDIA_LIMIT.values()))
    extension: str = Field(pattern=r"^[a-z0-9]{2,8}$")
    sha256: str = Field(pattern=r"^(?:[a-f0-9]{64}|winter-\d{2})$")
    builtin: bool
    created_at: Short

    @property
    def member(self):
        return f"media/{self.id}.{self.extension}"


class SavedProject(StudioModel):
    id: int = Field(ge=1, le=1_000_000)
    name: Short
    revision: int = Field(ge=0, le=2 ** 53 - 2)
    content: Content


class SavedRelease(StudioModel):
    id: int = Field(ge=1, le=2_000_000)
    project_id: int = Field(ge=1)
    number: int = Field(ge=1, le=2_000_000)
    note: Short
    created_at: Short
    content: Content


class Manifest(StudioModel):
    format: str = Field(pattern=r"^christmas-studio-backup-1$")
    assets: list[SavedAsset] = Field(max_length=1400)
    projects: list[SavedProject] = Field(min_length=1, max_length=10)
    releases: list[SavedRelease] = Field(min_length=1, max_length=2000)
    active: int
    live: int

    @model_validator(mode="after")
    def relationships(self):
        projects = {project.id for project in self.projects}
        releases = {release.id for release in self.releases}
        series = {(release.project_id, release.number) for release in self.releases}
        if (len({asset.id for asset in self.assets}) != len(self.assets)
                or len({(asset.kind, asset.sha256) for asset in self.assets}) != len(self.assets)
                or len(projects) != len(self.projects) or 1 not in projects or self.active not in projects
                or len(releases) != len(self.releases) or len(series) != len(self.releases) or self.live not in releases
                or any(release.project_id not in projects for release in self.releases)):
            raise ValueError("备份中的项目、媒体或发布版本引用关系不完整。")
        return self


def archive_response(builder, name: str):
    temp = tempfile.NamedTemporaryFile(dir=TEMP, suffix=".zip", delete=False)
    path = Path(temp.name)
    temp.close()
    try:
        builder(path)
    except BaseException:
        path.unlink(missing_ok=True)
        raise
    return FileResponse(path, filename=name, media_type="application/zip",
                        background=BackgroundTask(path.unlink, missing_ok=True))


@router.get("/backup")
def backup(db: DB, _admin: Admin):
    def build(path):
        # Keep the catalog and immutable asset files aligned while copying them.
        with write(db), ZipFile(path, "w", compression=ZIP_DEFLATED, compresslevel=3) as archive:
            settings = studio_settings(db)
            asset_rows = list(db.scalars(select(Asset)))
            projects = []
            for project in db.scalars(select(Project)):
                draft, content = read_draft(db, project.id)
                projects.append(SavedProject(id=project.id, name=project.name, revision=draft.revision, content=content))
            releases = [
                SavedRelease(id=item.id, project_id=item.project_id, number=item.number,
                             note=item.note, created_at=item.created_at, content=Content.model_validate(item.data))
                for item in db.scalars(select(Release))
            ]
            assets = [
                SavedAsset(id=item.id, kind=item.kind, name=item.name, category=item.category, size=item.size,
                           extension=item.extension, sha256=item.sha256, builtin=bool(item.builtin), created_at=item.created_at)
                for item in asset_rows
            ]
            manifest = Manifest(format="christmas-studio-backup-1", assets=assets, projects=projects,
                                releases=releases, active=settings.active_project_id, live=settings.published_release_id)
            archive.writestr("manifest.json", manifest.model_dump_json())
            for asset, saved in zip(asset_rows, assets):
                if not saved.builtin:
                    archive.write(original(asset), saved.member, compress_type=ZIP_STORED)
    return archive_response(build, "Christmas-Studio-备份.zip")


def archive_entries(archive: ZipFile):
    entries = {}
    total = 0
    for info in archive.infolist():
        name = info.filename
        if (len(entries) >= 1500 or name in entries or "\\" in name or name.startswith("/")
                or ".." in PurePosixPath(name).parts or stat.S_ISLNK(info.external_attr >> 16)
                or info.flag_bits & 1 or not (name == "manifest.json" or re.fullmatch(r"media/[a-z0-9-]{1,64}\.[a-z0-9]{2,8}", name))):
            raise HTTPException(422, "备份包含不允许的路径或文件。")
        total += info.file_size
        if total > BACKUP_LIMIT:
            raise HTTPException(413, "解包后的备份超出大小限制。")
        entries[name] = info
    if "manifest.json" not in entries or entries["manifest.json"].file_size > 24 * MIB:
        raise HTTPException(422, "找不到有效的 Studio 备份清单。")
    return entries


def import_backup(db, upload):
    staged_slots = []
    committed = False
    try:
        with tempfile.TemporaryDirectory(dir=TEMP) as workspace:
            working = Path(workspace)
            incoming = working / "upload.zip"
            copy_limited(upload.file, incoming, BACKUP_LIMIT)
            with ZipFile(incoming) as archive:
                entries = archive_entries(archive)
                manifest = Manifest.model_validate_json(archive.read("manifest.json"))
                builtins = {f"winter-{i:02}" for i in range(1, len(SCHEMA["photos"]) + 1)}
                if {asset.id for asset in manifest.assets if asset.builtin} != builtins:
                    raise HTTPException(422, "备份缺少必要的系统示例。")
                if set(entries) != {"manifest.json", *(asset.member for asset in manifest.assets if not asset.builtin)}:
                    raise HTTPException(422, "媒体文件与备份清单不一致。")
                if sum(asset.size for asset in manifest.assets if not asset.builtin) > DISK_LIMIT:
                    raise HTTPException(413, f"备份中的原始素材超过本站的 {DISK_LIMIT // MIB} MiB 配额。")
                staged = []
                for saved in manifest.assets:
                    if saved.builtin:
                        continue
                    if saved.size > MEDIA_LIMIT[saved.kind] or entries[saved.member].file_size != saved.size:
                        raise HTTPException(422, "备份中的媒体大小与清单不符。")
                    slot = uuid4().hex
                    tree = working / slot
                    tree.mkdir()
                    original_path = tree / f"original.{saved.extension}"
                    with archive.open(saved.member) as source:
                        size, digest = copy_limited(source, original_path, MEDIA_LIMIT[saved.kind])
                    extension, mime, width, height = inspect_file(original_path, saved.kind, original_path.name, tree)
                    if size != saved.size or extension != saved.extension or digest != saved.sha256:
                        raise HTTPException(422, "备份中的媒体文件已损坏。")
                    row = Asset(id=saved.id, kind=saved.kind, name=display_name(saved.name), category=saved.category,
                                size=size, extension=extension, mime=mime, width=width, height=height, sha256=digest,
                                slot=slot, builtin="", created_at=saved.created_at)
                    staged.append((row, tree))
            with write(db):
                settings = studio_settings(db)
                settings.active_project_id, settings.published_release_id = 1, None
                db.flush()
                previous_slots = list(db.scalars(select(Asset.slot).where(Asset.builtin == "")))
                for model in (*PARTS, Draft, Release):
                    db.execute(delete(model))
                db.execute(delete(Project).where(Project.id != 1))
                db.execute(delete(Asset).where(Asset.builtin == ""))
                for row, tree in staged:
                    tree.rename(inside(MEDIA, row.slot))
                    staged_slots.append(row.slot)
                    db.add(row)
                for saved in manifest.assets:
                    if saved.builtin:
                        item = db.get(Asset, saved.id)
                        item.name, item.category = display_name(saved.name), saved.category
                for item in manifest.projects:
                    if item.id == 1:
                        db.get(Project, 1).name = item.name
                    else:
                        db.add(Project(id=item.id, name=item.name, created_at=timestamp()))
                db.flush()
                for item in manifest.projects:
                    prepare_media(db, item.content)
                    save_draft(db, item.id, item.content, max(item.revision + 1, int.from_bytes(os.urandom(5), "big")))
                for item in manifest.releases:
                    prepare_media(db, item.content)
                    db.add(Release(id=item.id, project_id=item.project_id, number=item.number,
                                   note=item.note, created_at=item.created_at, data=item.content.model_dump()))
                db.flush()
                settings.active_project_id, settings.published_release_id = manifest.active, manifest.live
            committed = True
        for slot in previous_slots:
            remove_asset_files(slot)
    except (ValidationError, BadZipFile, OSError, RuntimeError) as error:
        if not committed:
            for slot in staged_slots:
                remove_asset_files(slot)
        raise HTTPException(422, "备份无法恢复。请检查 ZIP 是否完整且由 Christmas Studio 创建。") from error
    except BaseException:
        if not committed:
            for slot in staged_slots:
                remove_asset_files(slot)
        raise
    return {"ok": True}


@router.post("/backup/restore")
async def restore(request: Request, db: DB, _admin: Admin):
    async with request.form(max_files=1, max_fields=1) as form:
        upload = form.get("file")
        if form.get("confirm") != "restore" or not isinstance(upload, UploadFile):
            raise HTTPException(422, "请选取 ZIP 备份并确认覆盖当前项目数据。")
        return await run_in_threadpool(import_backup, db, upload)


@router.get("/export")
def export_site(db: DB, _admin: Admin, acknowledged: bool = False):
    if not acknowledged:
        raise HTTPException(422, "请确认静态网站的隐私说明。")
    if not (VIEWER / "index.html").is_file():
        raise HTTPException(409, "静态展示尚未构建，请先运行项目安装脚本。")

    def export_path(asset, name):
        return f"assets/studio-media/{asset.id}/{name}"

    def build(path):
        with write(db):
            release = live_release(db)
            content = Content.model_validate(release.data)
            assets = prepare_media(db, content)
            config, used = viewer_document(content, assets, export_path, f"{release.project_id}.{release.number}")
            with ZipFile(path, "w", compression=ZIP_DEFLATED, compresslevel=3) as archive:
                for file in VIEWER.rglob("*"):
                    if not file.is_file() or file.is_symlink() or not file.resolve().is_relative_to(VIEWER.resolve()):
                        continue
                    name = file.relative_to(VIEWER).as_posix()
                    if name != "config/personal.json":
                        archive.write(file, name)
                for identifier, versions in used.items():
                    asset = assets[identifier]
                    for name in versions:
                        archive.write(variant(asset, name), export_path(asset, name))
                archive.writestr("config/personal.json", json.dumps(config, ensure_ascii=False))
    return archive_response(build, "Christmas-Wonderland-静态网站.zip")
