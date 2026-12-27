"""Validate the complete snapshot before it is allowed into Pages."""
import base64
import io
import json
import os
import re
import sys
import unicodedata
from pathlib import Path

MAX_BYTES = 9 * 1024 * 1024
FIELDS = {"id", "title", "author", "masked", "created", "rating"}
PREFIX = "data:image/webp;base64,"


def require(condition):
    if not condition:
        raise ValueError("Public data failed validation; preserving the last snapshot")


def load(path):
    require(path.stat().st_size <= MAX_BYTES)
    data = json.loads(path.read_bytes())
    require(isinstance(data, dict) and data.keys() == {"version", "items"})
    require(type(data["version"]) is int and data["version"] == 1)
    rows = data["items"]
    require(isinstance(rows, list) and len(rows) <= 5000)
    seen = set()
    for row in rows:
        require(isinstance(row, dict) and set(row) == FIELDS)
        require(re.fullmatch("u_[0-9a-f]{32}", row["id"]) and row["id"] not in seen)
        seen.add(row["id"])
        for key, limit in (("title", 180), ("author", 100)):
            text = row[key]
            require(isinstance(text, str) and 0 < len(text.strip()) <= limit)
            require(not any(unicodedata.category(c) in ("Cc", "Cs") or c in "\u202a\u202b\u202c\u202d\u202e\u2066\u2067\u2068\u2069" for c in text))
        r = row["rating"]
        require(r is None or type(r) is int and 1 <= r <= 5)
        require(type(row["created"]) is int and 0 < row["created"] <= 253402300799)
        require(isinstance(row["masked"], str) and row["masked"].startswith(PREFIX) and len(row["masked"]) < 1024)
    return data


def verify_image(row):
    from PIL import Image
    data = base64.b64decode(row["masked"][len(PREFIX):], validate=True)
    require(data[:4] == b"RIFF" and data[8:16] == b"WEBPVP8L")
    require(int.from_bytes(data[4:8], "little") + 8 == len(data))
    length = int.from_bytes(data[16:20], "little")
    require(20 + length + (length % 2) == len(data))
    with Image.open(io.BytesIO(data), formats=["WEBP"]) as image:
        require(image.size == (240, 330) and image.mode == "RGB" and image.n_frames == 1)
        grid = image.resize((6, 10), Image.Resampling.NEAREST)
        require(all(n in (32, 96, 160, 224) for n in grid.tobytes()))
        require(image.tobytes() == grid.resize(image.size, Image.Resampling.NEAREST).tobytes())


def compare(path, fresh, write=False):
    old = load(path)["items"]
    candidate = load(fresh)
    rows = candidate["items"]
    # Refuse truncation, rollback, edits to old rows or an out-of-sync restored DB.
    require(rows[:len(old)] == old)
    if len(rows) == len(old):
        return False
    if write:
        for row in rows[len(old):]:
            verify_image(row)
        out = json.dumps(candidate, ensure_ascii=False, separators=(",", ":")) + "\n"
        require(len(out.encode()) <= MAX_BYTES)
        path.write_text(out, encoding="utf-8")
    return True


if __name__ == "__main__":
    changed = compare(Path("community.json"), Path(sys.argv[1]), "--write" in sys.argv)
    if "GITHUB_OUTPUT" in os.environ:
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as handle:
            print("changed=" + str(changed).lower(), file=handle)
    print("Snapshot update available" if changed else "Snapshot is current")
