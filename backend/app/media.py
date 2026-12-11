import hashlib
import json
import os
import re
import shutil
import struct
import tempfile
from collections import defaultdict
from pathlib import Path
from uuid import uuid4

from fastapi import HTTPException, UploadFile
from PIL import Image, ImageOps, UnidentifiedImageError
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .config import BUILTIN, DISK_LIMIT, MEDIA, MEDIA_LIMIT, MIB, TEMP
from .database import Asset, Release, read_draft, Project, write
from .schemas import Content, Crop

IMAGE_KINDS = {"photo", "background", "texture"}
IMAGE_FORMATS = {"JPEG": ("jpg", "image/jpeg"), "PNG": ("png", "image/png"),
                 "WEBP": ("webp", "image/webp")}
Image.MAX_IMAGE_PIXELS = 32_000_000


def inside(root: Path, relative: str) -> Path:
    path = (root / relative).resolve()
    if not path.is_relative_to(root.resolve()) or path == root.resolve():
        raise HTTPException(404, "资源路径无效。")
    return path


def display_name(value: str, fallback: str = "媒体文件"):
    leaf = value.replace("\\", "/").rsplit("/", 1)[-1]
    return "".join(char for char in leaf if char.isprintable()).strip()[:160] or fallback


def copy_limited(source, path: Path, limit: int):
    digest = hashlib.sha256()
    total = 0
    with path.open("wb") as target:
        for chunk in iter(lambda: source.read(MIB), b""):
            total += len(chunk)
            if total > limit:
                raise HTTPException(413, f"文件过大，当前上限为 {limit // MIB} MB。")
            digest.update(chunk)
            target.write(chunk)
    if not total:
        raise HTTPException(422, "文件为空。")
    return total, digest.hexdigest()


def image_facts(path: Path, directory: Path):
    try:
        with Image.open(path) as image:
            if image.format not in IMAGE_FORMATS or image.width * image.height > Image.MAX_IMAGE_PIXELS:
                raise HTTPException(415, "请选择 JPG、PNG 或 WebP 图片，尺寸不超过 3200 万像素。")
            extension, mime = IMAGE_FORMATS[image.format]
            image.verify()
        with Image.open(path) as image:
            corrected = ImageOps.exif_transpose(image)
            width, height = corrected.size
            corrected.thumbnail((1920, 1920), Image.Resampling.LANCZOS)
            corrected.save(directory / "image.webp", "WEBP", quality=88)
            corrected.thumbnail((360, 360), Image.Resampling.LANCZOS)
            corrected.save(directory / "thumb.webp", "WEBP", quality=82)
        return extension, mime, width, height
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError, ValueError, SyntaxError) as error:
        raise HTTPException(415, "图片格式无效或文件已损坏。") from error


def glb_is_embedded(path: Path, header: bytes) -> bool:
    if len(header) < 20 or header[:4] != b"glTF":
        return False
    version, length, chunk_length, chunk_type = struct.unpack_from("<IIII", header, 4)
    if version != 2 or length != path.stat().st_size or chunk_type != 0x4E4F534A or not 0 < chunk_length <= 4 * MIB:
        return False
    try:
        with path.open("rb") as source:
            source.seek(20)
            document = json.loads(source.read(chunk_length))
        return isinstance(document, dict) and all(
            isinstance(item, dict) and "uri" not in item
            for group in ("buffers", "images") for item in document.get(group, [])
        )
    except (OSError, ValueError, TypeError):
        return False


def inspect_file(path: Path, kind: str, name: str, directory: Path):
    if kind in IMAGE_KINDS:
        if Path(name).suffix.lower() not in {".jpg", ".jpeg", ".png", ".webp"}:
            raise HTTPException(415, "图片扩展名须为 JPG、JPEG、PNG 或 WebP。")
        return image_facts(path, directory)
    with path.open("rb") as source:
        header = source.read(64)
    suffix = Path(name).suffix.lower()[1:]
    mp4 = len(header) >= 12 and header[4:8] == b"ftyp"
    ebml = header.startswith(b"\x1a\x45\xdf\xa3")
    result = {
        "mp3": ("audio/mpeg", header.startswith(b"ID3") or len(header) >= 2
                and header[0] == 255 and header[1] & 0xE6 == 0xE2),
        "wav": ("audio/wav", header.startswith(b"RIFF") and header[8:12] == b"WAVE"),
        "ogg": ("audio/ogg", header.startswith(b"OggS")),
        "flac": ("audio/flac", header.startswith(b"fLaC")),
        "m4a": ("audio/mp4", mp4),
        "aac": ("audio/aac", len(header) >= 2 and header[0] == 255 and header[1] & 0xF6 == 0xF0),
    }.get(suffix) if kind in {"music", "sound"} else None
    if kind == "video":
        result = {"mp4": ("video/mp4", mp4), "webm": ("video/webm", ebml)}.get(suffix)
    if kind == "font":
        result = {"woff2": ("font/woff2", header.startswith(b"wOF2")),
                  "woff": ("font/woff", header.startswith(b"wOFF"))}.get(suffix)
    if kind == "model" and suffix == "glb":
        result = ("model/gltf-binary", glb_is_embedded(path, header))
    if result is None or not result[1]:
        raise HTTPException(415, "文件内容与允许的媒体格式不符。三维模型须为资源内嵌的 GLB。")
    return suffix, result[0], 0, 0


def original(asset: Asset) -> Path:
    if asset.builtin:
        return inside(BUILTIN, asset.builtin)
    return inside(MEDIA, f"{asset.slot}/original.{asset.extension}")


def crop_name(crop: Crop):
    if crop == Crop():
        return "image.webp"
    digest = hashlib.sha256(crop.model_dump_json().encode()).hexdigest()[:24]
    return f"crop-{digest}.webp"


def variant(asset: Asset, filename: str) -> Path:
    if asset.kind in IMAGE_KINDS:
        if filename in {"image.webp", "thumb.webp"}:
            return original(asset) if asset.builtin else inside(MEDIA, f"{asset.slot}/{filename}")
        if re.fullmatch(r"crop-[a-f0-9]{24}\.webp", filename):
            return inside(MEDIA, f"crops/{asset.slot or asset.id}/{filename}")
    elif filename == f"file.{asset.extension}":
        return original(asset)
    if filename == f"original.{asset.extension}":
        return original(asset)
    raise HTTPException(404, "找不到该资源。")


def make_crop(asset: Asset, crop: Crop):
    name = crop_name(crop)
    if name == "image.webp":
        return name
    target = variant(asset, name)
    if target.exists():
        return name
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=target.parent, suffix=".webp", delete=False) as temp:
        stage = Path(temp.name)
    try:
        with Image.open(original(asset)) as raw:
            image = ImageOps.exif_transpose(raw).rotate(-crop.rotate, expand=True)
            w, h = image.size
            box_width, box_height = w * crop.width / crop.zoom, h * crop.height / crop.zoom
            center_x, center_y = w * (crop.left + crop.width / 2), h * (crop.top + crop.height / 2)
            image = image.crop((round(center_x - box_width / 2), round(center_y - box_height / 2),
                                round(center_x + box_width / 2), round(center_y + box_height / 2)))
            image.thumbnail((1920, 1920), Image.Resampling.LANCZOS)
            image.save(stage, quality=88, format="WEBP")
        stage.replace(target)
    finally:
        stage.unlink(missing_ok=True)
    return name


def store_upload(db: Session, upload: UploadFile, kind: str, category: str):
    if kind not in MEDIA_LIMIT:
        raise HTTPException(422, "请选择媒体分类。")
    name = display_name(upload.filename or "")
    with tempfile.TemporaryDirectory(dir=TEMP) as temp:
        staging = Path(temp) / "asset"
        staging.mkdir()
        incoming = staging / "incoming"
        size, digest = copy_limited(upload.file, incoming, min(MEDIA_LIMIT[kind], DISK_LIMIT))
        extension, mime, width, height = inspect_file(incoming, kind, name, staging)
        incoming.rename(staging / f"original.{extension}")
        slot = uuid4().hex
        directory = inside(MEDIA, slot)
        moved = False
        try:
            with write(db):
                existing = db.scalar(select(Asset).where(Asset.sha256 == digest, Asset.kind == kind))
                if existing:
                    return existing, True
                used = db.scalar(select(func.coalesce(func.sum(Asset.size), 0)).where(Asset.builtin == ""))
                if used + size > DISK_LIMIT:
                    raise HTTPException(413, f"原始素材总量超过 {DISK_LIMIT // MIB} MiB，请先清理未引用的资源。")
                asset = Asset(id=uuid4().hex, kind=kind, name=name, category=display_name(category, ""),
                              mime=mime, extension=extension, size=size, width=width, height=height,
                              sha256=digest, slot=slot)
                staging.rename(directory)
                moved = True
                db.add(asset)
        except BaseException:
            if moved:
                shutil.rmtree(directory, ignore_errors=True)
            raise
        return asset, False


def referenced(content: Content, public=False):
    refs = defaultdict(set)

    def add(identifier, kinds):
        if identifier:
            refs[identifier].add(tuple(kinds))

    for photo in content.photos:
        if photo.enabled or not public:
            add(photo.asset, ("photo",))
    for theme in [*content.themes.values(), *(preset.theme for preset in content.presets if not public)]:
        add(theme.background, ("background", "photo"))
        add(theme.texture, ("texture", "photo"))
    for track in content.audio.tracks:
        if track.enabled or not public:
            add(track.asset, ("music", "sound"))
    add(content.messages.fontAsset, ("font",))
    for gift in content.gifts:
        if gift.enabled or not public:
            add(gift.image, ("photo", "background"))
            add(gift.audio, ("music", "sound"))
            add(gift.video, ("video",))
            add(gift.modelAsset, ("model",))
    return refs


def prepare_media(db: Session, content: Content, strict=True):
    refs = referenced(content)
    assets = {asset.id: asset for asset in db.scalars(select(Asset).where(Asset.id.in_(list(refs))))}
    for identifier, kinds in refs.items():
        asset = assets.get(identifier)
        if not asset or any(asset.kind not in group for group in kinds) or not original(asset).is_file():
            raise HTTPException(422, f"缺少资源或格式有误：{asset.name if asset else identifier}。")
        if asset.kind in IMAGE_KINDS and not variant(asset, "image.webp").is_file():
            raise HTTPException(422, f"缺少图片展示文件：{asset.name}。")
    for photo in content.photos:
        if not photo.enabled and not strict:
            continue
        try:
            make_crop(assets[photo.asset], photo.crop)
        except (OSError, ValueError) as error:
            raise HTTPException(422, f"无法处理照片 {photo.title} 的裁剪。") from error
    return assets


def usages(db: Session):
    labels = defaultdict(list)
    for project in db.scalars(select(Project)):
        _, content = read_draft(db, project.id)
        for identifier in referenced(content):
            labels[identifier].append(f"{project.name} · 草稿")
    for release in db.scalars(select(Release).order_by(Release.id.desc())):
        for identifier in referenced(Content.model_validate(release.data)):
            labels[identifier].append(f"发布版本 {release.project_id}.{release.number}")
    return labels


def remove_asset_files(slot: str):
    if not slot:
        return
    for path in (inside(MEDIA, slot), inside(MEDIA, f"crops/{slot}")):
        shutil.rmtree(path, ignore_errors=True)


def public_variant(asset: Asset) -> str:
    return "image.webp" if asset.kind in IMAGE_KINDS else f"file.{asset.extension}"


def asset_info(asset: Asset, usage=()):
    prefix = f"/api/media/{asset.id}/"
    return {
        "id": asset.id, "name": asset.name, "kind": asset.kind, "category": asset.category,
        "mime": asset.mime, "extension": asset.extension, "size": asset.size,
        "width": asset.width, "height": asset.height, "created_at": asset.created_at,
        "builtin": bool(asset.builtin), "url": prefix + public_variant(asset),
        "thumb": prefix + "thumb.webp" if asset.kind in IMAGE_KINDS else "",
        "original": prefix + f"original.{asset.extension}", "references": list(usage),
    }
