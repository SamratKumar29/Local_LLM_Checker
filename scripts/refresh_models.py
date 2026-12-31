#!/usr/bin/env python3
"""Refresh curated metadata without downloading model weights."""

import copy
import datetime
import json
import math
import os
from pathlib import Path
import re
import sys
import tempfile
from urllib.parse import quote
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data" / "models.json"
HF = "https://huggingface.co"
LEADERBOARD = "open-llm-leaderboard/results"


def fetch_json(url):
    request = Request(url, headers={"User-Agent": "local-llm-checker/1.0", "Accept": "application/json"})
    with urlopen(request, timeout=30) as response:
        return json.load(response)


def refresh_model(model, today, fetch=fetch_json):
    model = copy.deepcopy(model)
    repo = quote(model["repo"], safe="/")
    info = fetch(f"{HF}/api/models/{repo}?blobs=true")
    siblings = {item["rfilename"]: item for item in info["siblings"]}
    if not isinstance(info.get("downloads"), int) or info["downloads"] < 0:
        raise ValueError(f"{model['repo']}: missing downloads")
    for variant in model["variants"]:
        for file in variant["files"]:
            size = siblings.get(file["name"], {}).get("size")
            if not isinstance(size, int) or isinstance(size, bool) or size <= 0:
                raise ValueError(f"{model['repo']}: missing size for {file['name']}")
            file["bytes"] = size
    model["downloads"] = info["downloads"]
    model["lastVerified"] = today

    if model.get("benchmark"):
        base = quote(model["baseRepo"], safe="/")
        listing = fetch(f"{HF}/api/datasets/{LEADERBOARD}/tree/main/{base}")
        prefix = model["baseRepo"] + "/results_"
        paths = sorted(item["path"] for item in listing
                       if item.get("type") == "file"
                       and item.get("path", "").startswith(prefix)
                       and re.fullmatch(r"results_\d{4}-\d\d-\d\dT[\d.:-]+\.json",
                                        item["path"].split("/")[-1]))
        if not paths:
            raise ValueError(f"{model['baseRepo']}: no leaderboard results")
        path = quote(paths[-1], safe="/")
        score_url = f"{HF}/datasets/{LEADERBOARD}/resolve/main/{path}"
        result = fetch(score_url)
        score = result["results"]["leaderboard_bbh"]["acc_norm,none"]
        if isinstance(score, bool) or not isinstance(score, (int, float)) or not math.isfinite(score) or not 0 <= score <= 1:
            raise ValueError(f"{model['baseRepo']}: invalid leaderboard score")
        model["benchmark"]["score"] = score * 100
        model["benchmark"]["source"] = f"{HF}/datasets/{LEADERBOARD}/blob/main/{path}"
    return model


def refresh(data, today, fetch=fetch_json):
    return {**data, "models": [refresh_model(model, today, fetch) for model in data["models"]]}


def main():
    with DATA.open(encoding="utf-8") as file:
        data = json.load(file)
    updated = refresh(data, datetime.datetime.now(datetime.timezone.utc).date().isoformat())
    temporary = None
    try:
        with tempfile.NamedTemporaryFile("w", encoding="utf-8", dir=DATA.parent, delete=False, newline="\n") as file:
            temporary = file.name
            json.dump(updated, file, indent=2, ensure_ascii=False)
            file.write("\n")
        os.replace(temporary, DATA)
    finally:
        if temporary and os.path.exists(temporary):
            os.unlink(temporary)
    print(f"Refreshed {len(updated['models'])} curated models.")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, TypeError) as error:
        print(f"Refresh failed; existing data was not replaced: {error}", file=sys.stderr)
        sys.exit(1)
