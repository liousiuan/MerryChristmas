import re
from typing import Annotated, Literal
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from .config import SCHEMA

ThemeKey = Literal["sakura", "aurora", "starry"]
AssetKind = Literal["photo", "background", "texture", "music", "sound", "video", "model", "font"]
Gesture = Literal["open", "fist", "rock", "point", "pinch", "thumb", "heart"]
Action = Literal["scatter", "gather", "theme", "album", "confirm", "wish", "heart", "gift", "none"]
Sound = Literal["scatter", "gather", "theme", "album", "meteor", "gift", "heart"]
Identifier = Annotated[str, StringConstraints(min_length=1, max_length=64, pattern=r"^[a-z0-9][a-z0-9-]*$")]
Short = Annotated[str, StringConstraints(max_length=160)]
Long = Annotated[str, StringConstraints(max_length=6000)]
Color = Annotated[str, StringConstraints(pattern=r"^(?:#[\da-fA-F]{6})?$")]


class StudioModel(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class Crop(StudioModel):
    left: float = Field(0, ge=0, le=.95)
    top: float = Field(0, ge=0, le=.95)
    width: float = Field(1, ge=.05, le=1)
    height: float = Field(1, ge=.05, le=1)
    rotate: Literal[0, 90, 180, 270] = 0
    zoom: float = Field(1, ge=1, le=4)

    @model_validator(mode="after")
    def within_image(self):
        if self.left + self.width > 1.00001 or self.top + self.height > 1.00001:
            raise ValueError("裁剪范围不能超出图片。")
        return self


class PhotoLayout(StudioModel):
    mode: Literal["auto", "manual"] = "auto"
    x: float = Field(0, ge=-8, le=8)
    y: float = Field(2, ge=-1, le=12)
    z: float = Field(2, ge=-8, le=8)
    height: float = Field(0, ge=-3, le=3)
    angle: float = Field(0, ge=-180, le=180)
    radius: float = Field(0, ge=-3, le=3)
    rotation: float = Field(0, ge=-180, le=180)
    scale: float = Field(1, ge=.35, le=2.5)
    amplitude: float = Field(1, ge=0, le=3)


class Photo(StudioModel):
    id: Identifier = Field(default_factory=lambda: uuid4().hex)
    asset: Identifier
    name: Short = ""
    title: Short = "新的回忆"
    date: Annotated[str, StringConstraints(max_length=30)] = ""
    place: Short = ""
    note: Long = ""
    blessing: Long = ""
    enabled: bool = True
    on_tree: bool = True
    themes: list[ThemeKey] = Field(default_factory=list, max_length=3)
    frame: Literal["classic", "gold", "frost", "rose"] = "classic"
    crop: Crop = Field(default_factory=Crop)
    layout: PhotoLayout = Field(default_factory=PhotoLayout)


class Theme(StudioModel):
    params: dict[str, int | float | str | bool] = Field(default_factory=dict)
    background: Identifier | None = None
    texture: Identifier | None = None

    @model_validator(mode="after")
    def valid_controls(self):
        for key, value in self.params.items():
            rule = SCHEMA["rules"].get(key)
            if not rule:
                raise ValueError(f"未知主题参数 {key}")
            kind = rule.get("type")
            if kind == "color":
                valid = isinstance(value, str) and re.fullmatch(r"(?:#[0-9a-fA-F]{6})?", value)
            elif kind == "boolean":
                valid = isinstance(value, bool)
            else:
                valid = (type(value) in (int, float) and rule["min"] <= value <= rule["max"]
                         and (rule["step"] != 1 or value == int(value)))
            if not valid:
                raise ValueError(f"{rule['label']} 的值超出允许范围。")
        return self


class Preset(StudioModel):
    name: Short
    theme: Theme


class Track(StudioModel):
    id: Identifier = Field(default_factory=lambda: uuid4().hex)
    asset: Identifier
    title: Short = ""
    scope: Literal["global", "sakura", "aurora", "starry", "scatter", "gather", "theme",
                   "album", "meteor", "gift", "heart"] = "global"
    enabled: bool = True
    loop: bool = False
    volume: float = Field(1, ge=0, le=1)


class Audio(StudioModel):
    volume: float = Field(.36, ge=0, le=1)
    enabled: bool = True
    effects: bool = True
    fade: float = Field(.4, ge=0, le=4)
    react: float = Field(1, ge=0, le=2)
    loop: bool = True
    tracks: list[Track] = Field(default_factory=list, max_length=100)


class Copy(StudioModel):
    recipient: Short = SCHEMA["copy"]["recipient"]
    sender: Short = ""
    date: Short = ""
    title: Short = ""
    subtitle: Short = ""
    blessing: Long = SCHEMA["copy"]["blessing"]
    heartText: Long = SCHEMA["copy"]["heartText"]
    wishTitle: Short = SCHEMA["copy"]["wishTitle"]
    wishPrompt: Short = SCHEMA["copy"]["wishPrompt"]
    wishDone: Long = SCHEMA["copy"]["wishDone"]
    giftHint: Short = SCHEMA["copy"]["giftHint"]
    giftTitle: Short = SCHEMA["copy"]["giftTitle"]
    letter: Long = SCHEMA["copy"]["letter"]
    ending: Long = ""
    font: Literal["scene", "serif", "sans", "hand"] = "scene"
    fontAsset: Identifier | None = None
    size: int = Field(16, ge=12, le=36)
    color: Color = ""
    typing: int = Field(0, ge=0, le=150)
    fade: float = Field(.35, ge=0, le=5)
    showAt: Literal["open", "afterHeart", "concept"] = "open"
    autoScroll: bool = False
    decoration: Literal["none", "snow", "stars"] = "none"
    rich: bool = False


class Cue(StudioModel):
    at: float = Field(0, ge=0, le=60)
    kind: Literal["text", "music", "camera", "heart", "meteor", "tree", "scatter"]
    text: Short = ""
    zoom: float = Field(0, ge=-.5, le=.5)


class Gift(StudioModel):
    id: Identifier = Field(default_factory=lambda: uuid4().hex)
    title: Short = SCHEMA["copy"]["giftTitle"]
    kind: Literal["box", "heart", "meteor", "letter", "album", "video", "model"] = "box"
    model: Literal["ring", "crystal", "globe", "necklace", "letter"] = "globe"
    enabled: bool = True
    trigger: Literal["manual", "heart", "wish", "gesture", "keyboard", "photo"] = "heart"
    gesture: Gesture = "pinch"
    shortcut: Annotated[str, StringConstraints(max_length=1, pattern=r"^[a-z0-9]?$")] = ""
    condition: Literal["none", "wish", "heart", "album"] = "none"
    limit: int = Field(0, ge=0, le=30)
    duration: float = Field(0, ge=0, le=60)
    text: Long = ""
    image: Identifier | None = None
    audio: Identifier | None = None
    video: Identifier | None = None
    modelAsset: Identifier | None = None
    after: Literal["stay", "tree", "scatter"] = "stay"
    timeline: list[Cue] = Field(default_factory=list, max_length=24)


class Gestures(StudioModel):
    mapping: dict[Gesture, Action] = Field(default_factory=lambda: dict(SCHEMA["gestures"]))
    enabled: bool = True
    sensitivity: float = Field(.55, ge=0, le=1)
    confidence: float = Field(.53, ge=.25, le=.95)
    frames: int = Field(0, ge=0, le=20)
    cooldown: int = Field(0, ge=0, le=5000)
    hold: int = Field(0, ge=0, le=2500)
    mirror: bool = True
    twoHands: bool = True


class Content(StudioModel):
    theme: ThemeKey = "starry"
    quality: Literal["auto", "low", "medium", "high", "ultra"] = "auto"
    photos: list[Photo] = Field(default_factory=list, max_length=60)
    themes: dict[ThemeKey, Theme] = Field(default_factory=lambda: {key: Theme() for key in SCHEMA["themes"]})
    presets: list[Preset] = Field(default_factory=list, max_length=24)
    audio: Audio = Field(default_factory=Audio)
    messages: Copy = Field(default_factory=Copy)
    gifts: list[Gift] = Field(default_factory=lambda: [Gift(id="winter-gift")], max_length=24)
    gestures: Gestures = Field(default_factory=Gestures)

    @model_validator(mode="after")
    def consistent_content(self):
        for items in (self.photos, self.audio.tracks, self.gifts):
            if len({item.id for item in items}) != len(items):
                raise ValueError("内容标识重复，请重新添加项目。")
        for key in SCHEMA["themes"]:
            self.themes.setdefault(key, Theme())
        self.gestures.mapping = {**SCHEMA["gestures"], **self.gestures.mapping}
        seen = set()
        for gift in self.gifts:
            if not gift.enabled:
                continue
            if gift.trigger == "keyboard" and (not gift.shortcut or gift.shortcut in "123awhgfm"):
                raise ValueError(f"{gift.title} 的快捷键缺失或已用于场景操作。")
            if gift.trigger == "gesture" and self.gestures.mapping[gift.gesture] != "none":
                raise ValueError(f"{gift.title} 的手势已映射场景操作，请先在手势配置中设为停用。")
            if gift.trigger in {"keyboard", "gesture"}:
                key = gift.shortcut if gift.trigger == "keyboard" else gift.gesture
                if key in seen:
                    raise ValueError(f"{gift.title} 和另一个彩蛋使用相同触发动作。")
                seen.add(key)
        return self


def seeded_content() -> Content:
    return Content(photos=[
        Photo(id=f"winter-{i:02}", asset=f"winter-{i:02}", name=title, title=title, place=place, note=note)
        for i, (title, place, note) in enumerate(SCHEMA["photos"], 1)
    ])


class DraftWrite(StudioModel):
    project: int = Field(ge=1)
    revision: int = Field(ge=0)
    content: Content


class Publish(StudioModel):
    project: int = Field(ge=1)
    revision: int = Field(ge=0)
    note: Short = ""
