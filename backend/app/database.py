import hashlib
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Annotated

from fastapi import Depends
from sqlalchemy import (
    JSON, ForeignKey, Integer, String, UniqueConstraint, create_engine, delete,
    event, select, text,
)
from sqlalchemy.engine import URL
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, sessionmaker

from .config import BUILTIN, MEDIA, SCHEMA, STORAGE, TEMP
from .schemas import Content, seeded_content


def timestamp():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds")


class Base(DeclarativeBase):
    pass


class Administrator(Base):
    __tablename__ = "administrators"
    id: Mapped[int] = mapped_column(primary_key=True)
    username: Mapped[str] = mapped_column(String(48), unique=True)
    password_hash: Mapped[str]


class LoginSession(Base):
    __tablename__ = "sessions"
    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    kind: Mapped[str] = mapped_column(String(8), index=True)
    expires_at: Mapped[int] = mapped_column(index=True)


class LoginRate(Base):
    __tablename__ = "login_rates"
    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    started_at: Mapped[int]
    attempts: Mapped[int]


class Project(Base):
    __tablename__ = "projects"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    created_at: Mapped[str] = mapped_column(default=timestamp)


class Asset(Base):
    __tablename__ = "assets"
    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    name: Mapped[str] = mapped_column(String(160))
    kind: Mapped[str] = mapped_column(String(16), index=True)
    category: Mapped[str] = mapped_column(String(80), default="")
    mime: Mapped[str]
    extension: Mapped[str]
    size: Mapped[int]
    width: Mapped[int] = mapped_column(default=0)
    height: Mapped[int] = mapped_column(default=0)
    sha256: Mapped[str] = mapped_column(String(64), index=True)
    slot: Mapped[str]
    builtin: Mapped[str] = mapped_column(default="")
    created_at: Mapped[str] = mapped_column(default=timestamp)
    __table_args__ = (UniqueConstraint("kind", "sha256"),)


class Draft(Base):
    __tablename__ = "drafts"
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id"), primary_key=True)
    revision: Mapped[int] = mapped_column(default=0)
    updated_at: Mapped[str] = mapped_column(default=timestamp)
    data: Mapped[dict] = mapped_column(JSON)


class DraftPart:
    project_id: Mapped[int] = mapped_column(ForeignKey("drafts.project_id"), primary_key=True)
    position: Mapped[int] = mapped_column(primary_key=True)
    data: Mapped[dict] = mapped_column(JSON)


class PhotoRow(DraftPart, Base):
    __tablename__ = "photos"


class ThemeRow(DraftPart, Base):
    __tablename__ = "themes"


class AudioRow(DraftPart, Base):
    __tablename__ = "audio_tracks"


class MessageRow(DraftPart, Base):
    __tablename__ = "messages"


class GiftRow(DraftPart, Base):
    __tablename__ = "gifts"


class GestureRow(DraftPart, Base):
    __tablename__ = "gesture_mappings"


PARTS = (PhotoRow, ThemeRow, AudioRow, MessageRow, GiftRow, GestureRow)


class Release(Base):
    __tablename__ = "releases"
    id: Mapped[int] = mapped_column(primary_key=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id"), index=True)
    number: Mapped[int]
    data: Mapped[dict] = mapped_column(JSON)
    note: Mapped[str]
    created_at: Mapped[str] = mapped_column(default=timestamp)
    __table_args__ = (UniqueConstraint("project_id", "number"),)


class Settings(Base):
    __tablename__ = "system_settings"
    id: Mapped[int] = mapped_column(primary_key=True)
    active_project_id: Mapped[int] = mapped_column(ForeignKey("projects.id"))
    published_release_id: Mapped[int | None] = mapped_column(ForeignKey("releases.id"), nullable=True)
    visitor_password_hash: Mapped[str] = mapped_column(default="")


engine = create_engine(
    URL.create("sqlite", database=str(STORAGE / "studio.sqlite3")),
    connect_args={"timeout": 12, "check_same_thread": False},
)
SessionFactory = sessionmaker(engine, expire_on_commit=False)


@event.listens_for(engine, "connect")
def sqlite_pragmas(connection, _record):
    connection.execute("PRAGMA foreign_keys=ON")
    connection.execute("PRAGMA busy_timeout=12000")


def get_db():
    with SessionFactory() as db:
        yield db


DB = Annotated[Session, Depends(get_db)]


@contextmanager
def write(db: Session):
    db.rollback()
    db.execute(text("BEGIN IMMEDIATE"))
    try:
        yield
        db.commit()
    except BaseException:
        db.rollback()
        raise


def studio_settings(db: Session) -> Settings:
    settings = db.get(Settings, 1)
    if settings is None:
        raise RuntimeError("Studio storage initialization did not finish")
    return settings


def read_draft(db: Session, project_id: int) -> tuple[Draft, Content]:
    draft = db.get(Draft, project_id)
    if draft is None:
        raise ValueError("项目不存在。")

    def parts(model):
        return list(db.scalars(
            select(model.data).where(model.project_id == project_id).order_by(model.position)
        ))

    document = dict(draft.data)
    document["photos"] = parts(PhotoRow)
    document["themes"] = {item["key"]: item["theme"] for item in parts(ThemeRow)}
    document["audio"] = {**document["audio"], "tracks": parts(AudioRow)}
    document["messages"] = parts(MessageRow)[0]
    document["gifts"] = parts(GiftRow)
    document["gestures"] = parts(GestureRow)[0]
    return draft, Content.model_validate(document)


def save_draft(db: Session, project_id: int, content: Content, revision: int) -> Draft:
    document = content.model_dump()
    sections = {
        PhotoRow: document.pop("photos"),
        ThemeRow: [{"key": key, "theme": theme} for key, theme in document.pop("themes").items()],
        AudioRow: document["audio"].pop("tracks"),
        MessageRow: [document.pop("messages")],
        GiftRow: document.pop("gifts"),
        GestureRow: [document.pop("gestures")],
    }
    draft = db.get(Draft, project_id)
    if draft is None:
        draft = Draft(project_id=project_id, revision=revision, data=document)
        db.add(draft)
        db.flush()
    else:
        draft.data = document
        draft.revision = revision
        draft.updated_at = timestamp()
    for model, records in sections.items():
        db.execute(delete(model).where(model.project_id == project_id))
        db.add_all(model(project_id=project_id, position=i, data=value) for i, value in enumerate(records))
    return draft


def last_release(db: Session, project_id: int) -> Release | None:
    return db.scalar(select(Release).where(Release.project_id == project_id).order_by(Release.number.desc()).limit(1))


def live_release(db: Session, settings: Settings | None = None) -> Release:
    release = db.get(Release, (settings or studio_settings(db)).published_release_id)
    if release is None:
        raise RuntimeError("The initial release is missing")
    return release


def make_release(db: Session, project_id: int, content: Content, note: str) -> Release:
    previous = last_release(db, project_id)
    release = Release(project_id=project_id, number=(previous.number + 1 if previous else 1),
                      data=content.model_dump(), note=note)
    db.add(release)
    db.flush()
    studio_settings(db).published_release_id = release.id
    return release


def migrate():
    with engine.begin() as conn:
        conn.exec_driver_sql("PRAGMA journal_mode=WAL")
        conn.exec_driver_sql("CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY)")
        latest = conn.scalar(text("SELECT COALESCE(MAX(version), 0) FROM schema_migrations"))
        if latest > 1:
            raise RuntimeError("This Studio database requires a newer application version")
        if latest < 1:
            Base.metadata.create_all(conn)
            conn.exec_driver_sql("INSERT OR IGNORE INTO schema_migrations(version) VALUES (1)")


def initialize():
    for directory in (STORAGE, MEDIA, TEMP):
        directory.mkdir(parents=True, exist_ok=True)
    migrate()
    with SessionFactory() as db, write(db):
        if db.get(Settings, 1) is not None:
            return
        db.add(Project(id=1, name="星愿"))
        db.flush()
        db.add(Settings(id=1, active_project_id=1))
        for i, (title, _, _) in enumerate(SCHEMA["photos"], 1):
            seed = f"winter-{i:02}"
            path = f"assets/photos/{seed}.webp"
            with (BUILTIN / path).open("rb") as source:
                digest = hashlib.file_digest(source, "sha256").hexdigest()
            db.add(Asset(id=seed, name=title, kind="photo", category="冬日示例", mime="image/webp",
                         extension="webp", size=(BUILTIN / path).stat().st_size,
                         sha256=digest, slot="", builtin=path))
        content = seeded_content()
        save_draft(db, 1, content, 0)
        make_release(db, 1, content, "初始示例内容")
