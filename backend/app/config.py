import json
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
STORAGE = Path(os.environ.get("STUDIO_STORAGE", ROOT / "storage")).resolve()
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
DISK_LIMIT = 2048 * MIB
BACKUP_LIMIT = DISK_LIMIT + 64 * MIB
