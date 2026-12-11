import json
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ON_RAILWAY = bool(os.environ.get("RAILWAY_ENVIRONMENT_ID"))
volume = os.environ.get("RAILWAY_VOLUME_MOUNT_PATH")
STORAGE = Path(os.environ.get("STUDIO_STORAGE") or volume or ROOT / "storage").resolve()
if ON_RAILWAY and (not volume or not STORAGE.is_relative_to(Path(volume).resolve())):
    raise RuntimeError("Christmas Studio requires a Railway volume for its data directory.")

SECURE_COOKIES = ON_RAILWAY or os.environ.get("STUDIO_SECURE_COOKIES") == "1"
PAGES_ORIGIN = os.environ.get("STUDIO_PAGES_ORIGIN", "").rstrip("/")
MEDIA = STORAGE / "media"
TEMP = STORAGE / "temporary"
VIEWER = ROOT / "dist"
STUDIO = ROOT / "dist-studio"
BUILTIN = ROOT / "public"
SCHEMA = json.loads((ROOT / "shared" / "studio.json").read_text(encoding="utf-8"))
MIB = 1024 * 1024
MEDIA_LIMIT = {
    "photo": 24 * MIB, "background": 24 * MIB, "texture": 12 * MIB,
    "music": 64 * MIB, "sound": 16 * MIB, "video": 192 * MIB,
    "model": 64 * MIB, "font": 12 * MIB,
}
DISK_LIMIT = int(os.environ.get("STUDIO_MEDIA_LIMIT_MIB", "128" if ON_RAILWAY else "2048")) * MIB
if DISK_LIMIT <= 0:
    raise RuntimeError("STUDIO_MEDIA_LIMIT_MIB must be positive.")
BACKUP_LIMIT = DISK_LIMIT + 64 * MIB
