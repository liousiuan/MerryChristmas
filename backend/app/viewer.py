from collections import defaultdict

from .media import crop_name, public_variant
from .schemas import Content


def viewer_document(content: Content, assets, resolve, release=""):
    files = defaultdict(set)

    def media(identifier, filename=None):
        if not identifier:
            return ""
        asset = assets[identifier]
        filename = filename or public_variant(asset)
        files[identifier].add(filename)
        return resolve(asset, filename)

    photos = []
    for photo in content.photos:
        if not photo.enabled:
            continue
        photos.append({
            "id": photo.id, "src": media(photo.asset, crop_name(photo.crop)), "title": photo.title,
            "date": photo.date, "place": photo.place, "note": photo.note, "blessing": photo.blessing,
            "onTree": photo.on_tree, "themes": photo.themes, "frame": photo.frame,
            "layout": photo.layout.model_dump(),
        })
    themes = {
        key: {"params": theme.params, "background": media(theme.background), "texture": media(theme.texture)}
        for key, theme in content.themes.items()
    }
    audio = content.audio.model_dump(exclude={"tracks"})
    audio["tracks"] = [{**track.model_dump(exclude={"asset"}), "src": media(track.asset)}
                       for track in content.audio.tracks if track.enabled]
    copy = content.messages.model_dump(exclude={"fontAsset"})
    copy["fontUrl"] = media(content.messages.fontAsset)
    gifts = []
    for gift in content.gifts:
        if not gift.enabled:
            continue
        gifts.append({**gift.model_dump(exclude={"image", "audio", "video", "modelAsset"}),
                      "image": media(gift.image), "audio": media(gift.audio),
                      "video": media(gift.video), "modelUrl": media(gift.modelAsset)})
    initial = next((gift for gift in gifts if gift["kind"] in {"box", "letter", "video", "model"}), None)
    legacy_gift = {"type": "globe", "trigger": "manual", "title": copy["giftTitle"], "letter": copy["letter"], "media": ""}
    if initial:
        legacy_gift.update({
            "type": "video" if initial["video"] else "image" if initial["image"]
            else "letter" if initial["kind"] == "letter" else initial["model"],
            "trigger": "manual", "media": initial["video"] or initial["image"],
            "title": initial["title"] or copy["giftTitle"], "letter": initial["text"] or copy["letter"],
        })
    return {
        "version": 1, "theme": content.theme, "quality": content.quality,
        "photos": photos, "recipient": copy["recipient"], "sender": copy["sender"],
        "blessing": copy["blessing"], "heartText": copy["heartText"], "date": copy["date"],
        "volume": audio["volume"], "soundEffects": audio["effects"], "gift": legacy_gift,
        "sensitivity": content.gestures.sensitivity, "gestures": content.gestures.mapping,
        "studio": {"release": release, "themes": themes, "audio": audio, "copy": copy,
                   "gifts": gifts, "gestures": content.gestures.model_dump(exclude={"mapping"})},
    }, files


def media_endpoint(asset, filename):
    return f"/api/media/{asset.id}/{filename}"
