"""Storycut local timeline editor. All mutable files live under work/."""

import base64
import json
import os
import re
import secrets
import sys
import threading
from copy import deepcopy
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

from libraries import libraries, local

WEB = {
    "index.html",
    "app.css",
    "picker.css",
    "player.js",
    "picker.js",
    "app.js",
    "trim.js",
    "edge22.js",
}
TYPES = {
    "js": "text/javascript; charset=utf-8",
    "css": "text/css; charset=utf-8",
    "html": "text/html; charset=utf-8",
    "jpg": "image/jpeg",
    "jpeg": "image/jpeg",
    "webp": "image/webp",
    "png": "image/png",
    "webm": "video/webm",
    "mp4": "video/mp4",
    "mov": "video/quicktime",
    "m4v": "video/mp4",
}
SAMPLES = {
    "dawn": "dawn.png",
    "orbit": "orbit.webm",
    "dusk": "dusk.png",
    "reef": "reef.png",
}
LOCK = threading.RLock()
uploads = {}


def now():
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def check(test, message="요청 값을 확인해 주세요."):
    if not test:
        raise ValueError(message)


def work(name):
    return local("work", name)


def write_state(data):
    tmp = work(secrets.token_hex(16) + ".tmp")
    with tmp.open("x", encoding="utf8") as f:
        json.dump(data, f, ensure_ascii=False, allow_nan=False)
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, work("project.json"))


def initial():
    items = {
        i: dict(
            id=i,
            e="demo",
            n=name,
            k="v" if i == "orbit" else "p",
            d=4 if i == "orbit" else 0,
        )
        for i, name in SAMPLES.items()
    }
    ev = {"demo": "예제 · 산 너머"}
    picks = [dict(id=i, memo="", range=None) for i in ("dawn", "orbit", "dusk")]
    return dict(
        events=ev,
        items=items,
        pick=dict(rev=0, ev={"demo": picks}, like=[]),
        notes=dict(rev=0, next=1, items=[]),
        history=[],
        version=1,
        at=now(),
        memo="예제",
        scenes=[clip(items[q["id"]], q) for q in picks],
        edits=dict(rev=0, scenes={}, order=None, undo=[]),
    )


def clip(r, q):
    x = dict(
        id=r["id"],
        event=r["e"],
        src=r["n"],
        type="photo",
        dur=3,
        look="real",
        move=1,
        trans=0.32,
    )
    if r["k"] == "v":
        a, z = q["range"] or (0, r["d"])
        z = min(z, r["d"])
        check(0 <= a < z and z - a >= 0.3 - 1e-8, "영상 구간을 0.3초 이상 선택하세요.")
        x.update(
            type="video",
            speed=1,
            dur=z - a,
            frame=dict(mode="fit", zoom=1, x=0.5, y=0.5),
        )
        x["in"] = a
    return x


def project(s):
    events = [dict(id=e, name=n, date="") for e, n in db["events"].items()]
    titles = []
    for ev in events:
        first = next((x for x in s["scenes"] if x["event"] == ev["id"]), None)
        if first:
            titles.append(
                dict(
                    id=ev["id"],
                    scene=first["id"],
                    at=0.12,
                    dur=3.3,
                    kind="event",
                    text=ev["name"],
                )
            )
    return dict(edition=23, scenes=s["scenes"], events=events, titles=titles)


def media(s):
    files = {}
    sources = {}
    for x in s["scenes"]:
        i = x["id"]
        r = db["items"][i]
        files[i] = dict(file=i, poster="thumb-" + i)
        if r["k"] == "v":
            files[i].update(start=0, end=r["d"], total=r["d"])
            sources[i] = dict(
                id=i, event=r["e"], name=r["n"], total=r["d"], offset=0, file=i
            )
    return dict(files=files, sources=sources, stamp=s["version"])


def state():
    return dict(
        version=db["version"], notes=db["notes"]["rev"], edits=db["edits"]["rev"]
    )


def public_edits(e):
    return dict(
        rev=e["rev"], scenes=e["scenes"], order=e["order"], undo=len(e.get("undo", []))
    )


def all_data(v):
    versions = db["history"] + [db]
    s = next((x for x in versions if x["version"] == v), db)
    return dict(
        state=state(),
        project=project(s),
        view=s["version"],
        old=s is not db,
        edits=public_edits(s["edits"]),
        notes=db["notes"],
        media=media(s),
        versions=[dict(n=x["version"], at=x["at"], memo=x["memo"]) for x in versions],
    )


def guard(b):
    check(
        b["stamp"] == db["version"] and b["rev"] == db["edits"]["rev"],
        "다른 편집이 먼저 저장됐습니다. 새로고침해 주세요.",
    )


def version(scenes, options, order, memo):
    check(
        any(not options.get(x["id"], {}).get("off") for x in scenes),
        "한 장면 이상 남겨 주세요.",
    )
    old = {k: db[k] for k in ("version", "scenes", "at", "memo")}
    old["edits"] = {k: db["edits"][k] for k in ("rev", "scenes", "order")}
    db.update(
        history=(db["history"] + [old])[-29:],
        version=db["version"] + 1,
        at=now(),
        memo=memo,
        scenes=scenes,
        edits=dict(rev=db["edits"]["rev"] + 1, scenes=options, order=order, undo=[]),
    )
    return state()


def restore(b):
    guard(b)
    s = next((x for x in db["history"] if x["version"] == b["v"]), None)
    check(s, "판을 찾지 못했습니다.")
    return version(
        deepcopy(s["scenes"]),
        deepcopy(s["edits"]["scenes"]),
        deepcopy(s["edits"]["order"]),
        str(b["v"]) + "판 복원",
    )


def insert(b):
    guard(b)
    e = b["e"]
    pick = db["pick"]
    chosen = pick["ev"][e]
    check(
        b["pick"] == pick["rev"] and b["ids"] == [q["id"] for q in chosen],
        "선택을 다시 확인하세요.",
    )
    old = {x["id"]: x for x in db["scenes"]}
    edits = db["edits"]
    ordered = [old[i] for i in edits["order"]] if edits["order"] else list(old.values())
    if e != "demo" and all(x["event"] == "demo" for x in ordered):
        ordered = []
    j = next((k for k, x in enumerate(ordered) if x["event"] == e), len(ordered))
    cards = [x for x in ordered if x["event"] != e]
    clips = [clip(db["items"][q["id"]], q) for q in chosen]
    cards[j:j] = clips
    # Unchanged sources keep direct edits. A new picker range replaces previous trims.
    options = {}
    for x in cards:
        i = x["id"]
        if i in edits["scenes"]:
            opt = edits["scenes"][i].copy()
            if x != old[i]:
                opt.pop("front", None)
                opt.pop("back", None)
            options[i] = opt
    return version(
        cards, options, None, db["events"][e] + " · " + str(len(clips)) + "개"
    )


def item(i):
    r = dict(db["items"][i], g=i)
    for x in db["scenes"]:
        if x["id"] == i:
            opt = db["edits"]["scenes"].get(i, {})
            r["u"] = [i]
            if x["type"] == "video":
                r["cuts"] = {
                    i: [
                        x["in"] + opt.get("front", 0),
                        x["in"] + x["dur"] - opt.get("back", 0),
                    ]
                }
    return r


def events():
    ev = []
    for e, name in db["events"].items():
        rows = [r for r in db["items"].values() if r["e"] == e]
        scenes = [x["id"] for x in db["scenes"] if x["event"] == e]
        photos = sum(r["k"] == "p" for r in rows)
        ev.append(
            dict(
                id=e,
                title=name,
                date="",
                choice="본편" if scenes else "미삽입",
                p=photos,
                v=len(rows) - photos,
                ready=len(rows),
                scenes=scenes,
                picked=len(db["pick"]["ev"][e]),
                cover=rows[0]["id"] if rows else None,
            )
        )
    return dict(events=ev, built=True, pick=db["pick"])


def change(b):
    p = db["pick"]
    act = b["do"]
    i = b.get("id")
    e = b.get("e")
    group = p["ev"].get(e, [])
    if act in ("order", "likeorder"):
        ids = b["ids"]
        prev = (
            {q["id"]: q for q in group} if act == "order" else {j: j for j in p["like"]}
        )
        check(len(ids) == len(prev) and set(ids) == set(prev))
        if act == "order":
            group[:] = [prev[j] for j in ids]
        else:
            p["like"] = ids
    elif act == "like":
        check(i in db["items"])
        if b["on"] and i not in p["like"]:
            p["like"].append(i)
        elif not b["on"] and i in p["like"]:
            p["like"].remove(i)
    else:
        r = db["items"][i]
        check(r["e"] == e)
        q = next((q for q in group if q["id"] == i), None)
        if act == "add":
            if not q:
                group.append(dict(id=i, memo="", range=None))
        elif act == "del":
            if q:
                group.remove(q)
        elif act == "set" and q:
            if "memo" in b:
                q["memo"] = str(b["memo"])[:300]
            if "range" in b:
                span = b["range"]
                if span is not None:
                    a, z = map(float, span)
                    check(
                        0 <= a < z <= r["d"] + 0.01 and min(z, r["d"]) - a >= 0.3 - 1e-8
                    )
                    span = [a, min(z, r["d"])]
                q["range"] = span
        else:
            raise ValueError("먼저 골라 주세요.")
    p["rev"] += 1
    return dict(pick=p)


def jpeg(data):
    check(data.startswith("data:image/jpeg;base64,"))
    raw = base64.b64decode(data.split(",", 1)[1], validate=True)
    check(raw.startswith(b"\xff\xd8\xff") and len(raw) < 3_000_000)
    return raw


def upload(b):
    name = b["name"]
    check(0 < len(name) <= 255 and not re.search(r"[/\\:\x00-\x1f]", name))
    ext = name.rsplit(".", 1)[-1].lower()
    check(
        "." in name
        and ext in ("jpg", "jpeg", "png", "webp", "mp4", "m4v", "mov", "webm")
    )
    check(
        b["e"] in db["events"] and 0 < b["size"] <= 8 * 1024**3,
        "파일당 최대 8 GiB입니다.",
    )
    i = secrets.token_hex(16)
    work(i + ".part").touch(exist_ok=False)
    uploads[i] = dict(
        id=i,
        e=b["e"],
        n=name,
        size=b["size"],
        ext=ext,
        k="p" if ext in ("jpg", "jpeg", "png", "webp") else "v",
    )
    return dict(u=i, off=0)


def chunk(q, data):
    i = q["u"][0]
    row = uploads[i]
    path = work(i + ".part")
    offset = path.stat().st_size
    if offset == int(q["o"][0]):
        check(offset + len(data) <= row["size"])
        with path.open("ab") as out:
            out.write(data)
    return dict(off=path.stat().st_size)


def finish(b):
    i = b["u"]
    r = uploads[i].copy()
    path = work(i + ".part")
    check(path.stat().st_size == r["size"])
    with path.open("rb") as f:
        header = f.read(16)
    check(
        (
            r["k"] == "p"
            and (
                header.startswith((b"\xff\xd8\xff", b"\x89PNG\r\n\x1a\n"))
                or header[8:12] == b"WEBP"
            )
        )
        or (
            r["k"] == "v"
            and (header[4:8] == b"ftyp" or header.startswith(b"\x1aE\xdf\xa3"))
        ),
        "지원하는 사진 또는 영상인지 확인하세요.",
    )
    r["d"] = float(b["duration"])
    check(r["d"] == 0 if r["k"] == "p" else 0.3 <= r["d"] <= 36000)
    thumb = jpeg(b["thumb"])
    with work(i + ".jpg.preview").open("xb") as out:
        out.write(thumb)
    path.rename(work(i + "." + r["ext"]))
    db["items"][i] = r
    del uploads[i]
    return dict(item=item(i))


CLEAN = lambda t, n: re.sub("[\\x00-\\x08\\x0b\\x0c\\x0e-\\x1f]", "", str(t))[
    :n
].strip()


def num(x, a, b):
    x = float(x)
    check(a <= x <= b)
    return round(x, 8)


def scene_refs(body, P, E):
    by = {x["id"]: x for x in P["scenes"]}
    R = []
    for q in body.get("scenes", [])[:200]:
        x = by[q["id"]]
        a, b = (num(q["from"], 0, 36000), num(q["to"], 0, 36000))
        v = next((e for e in P["events"] if e["id"] == x["event"]), {})
        cut = E["scenes"].get(x["id"], {}).get("front", 0)
        r = {
            "id": x["id"],
            "행사": (v.get("date", "") + " " + v.get("name", "")).strip(),
            "종류": {"cel": "셀 그림", "video": "영상", "photo": "사진"}[x["type"]],
            "장면안시작": a,
            "장면안끝": b,
        }
        if x["type"] != "cel":
            r["원본"] = x["src"]
        if x["type"] == "video":
            k = x.get("speed", 1)
            r["원본시작"] = round(x["in"] + (cut + a) * k, 3)
            r["원본끝"] = round(x["in"] + (cut + b) * k, 3)
        R.append(r)
    check(R)
    return R


def shot(n, data):
    if not data:
        return None
    f = secrets.token_hex(16) + ".jpg"
    with work(f).open("xb") as out:
        out.write(jpeg(data))
    return f


def note_api(b):
    with LOCK:
        D = db["notes"]
        E = db["edits"]
        act = b.get("do")
        it = next((x for x in D["items"] if x["번호"] == b.get("n")), None)
        if act == "add":
            guard(b)
            t = CLEAN(b["text"], 4000)
            check(t, "글이 비어 있습니다")
            key = CLEAN(b.get("key", ""), 40)
            old = next((x for x in D["items"] if key and x.get("열쇠") == key), None)
            if old:
                return D
            n = D["next"]
            bx = b.get("box")
            a, z = (num(b["start"], 0, 3600000), num(b["end"], 0, 3600000))
            check(z >= a)
            it = {
                "번호": n,
                "열쇠": key,
                "상태": "새 지시",
                "시작": a,
                "끝": z,
                "한순간": z - a < 0.05,
                "글": t,
                "장면": scene_refs(b, project(db), E),
                "네모": {k: num(bx[k], 0, 1) for k in "xywh"} if bx else None,
                "네모시각": num(b.get("box_at") or a, 0, 3600000) if bx else None,
                "화면": shot(n, b.get("shot")),
                "쓴시각": now(),
                "고친시각": None,
                "답": "",
                "답시각": None,
                "판": db["version"],
            }
            D["items"].append(it)
            D["next"] = n + 1
        elif act == "edit":
            check(it, "없는 지시입니다")
            t = CLEAN(b["text"], 4000)
            check(t)
            if t != it["글"]:
                it.setdefault("앞글", []).append(
                    {"글": it["글"], "시각": it["고친시각"] or it["쓴시각"]}
                )
                it["글"] = t
                it["고친시각"] = now()
                it["상태"] = "새 지시"
        elif act == "del":
            check(it, "없는 지시입니다")
            D["items"].remove(it)
        else:
            raise ValueError("모르는 요청")
        D["rev"] += 1
        return D


def save_cut(b):
    """기존 직접고침·되돌리기 형식을 사용한다. 5초를 넘는 확장은 원본 길이로 검증."""
    with LOCK:
        guard(b)
        E = db["edits"]
        meta = media(db)
        scenes = {x["id"]: x for x in db["scenes"]}
        N = dict(E["scenes"])
        od = E["order"]
        if "sid" in b:
            sid = b["sid"]
            x = scenes[sid]
            r = meta["sources"][sid]
            a, z = (float(b["a"]), float(b["z"]))
            k = x.get("speed", 1)
            check(
                b["source"] == r["id"]
                and 0 <= a < z <= r["total"] + 1e-07
                and (z - a >= 0.3 * k - 1e-08),
                "원본 안에서 재생 길이 0.3초 이상으로 지정해 주세요.",
            )
            base = x["in"] + r["offset"]
            o = dict(N.get(sid, {}))
            if "frame" in b:
                f = b["frame"]
                check(
                    f["mode"] in ("fill", "fit")
                    and 1 <= float(f["zoom"]) <= 5
                    and all((0 <= float(f[k]) <= 1 for k in ("x", "y"))),
                    "구도를 다시 지정하세요.",
                )
                o["frame"] = dict(
                    mode=f["mode"],
                    zoom=float(f["zoom"]),
                    x=float(f["x"]),
                    y=float(f["y"]),
                )
            for key, val in [
                ("front", (a - base) / k),
                ("back", x["dur"] - (z - base) / k),
            ]:
                if abs(val) < 1e-08:
                    o.pop(key, None)
                else:
                    o[key] = round(val, 8)
            if o:
                N[sid] = o
            else:
                N.pop(sid, None)
        else:
            od = b.get("order")
            check(
                od is None
                or (
                    isinstance(od, list)
                    and len(od) < 2000
                    and (len(set(od)) == len(od))
                    and all((isinstance(v, str) and len(v) < 80 for v in od))
                )
            )
            for sid, v in b["scenes"].items():
                if sid not in scenes or v == N.get(sid):
                    continue
                o = {k: t for k, t in N.get(sid, {}).items() if k == "frame"}
                if v.get("motion"):
                    mo = v["motion"]
                    check(
                        all((1 <= mo[k] <= 3 for k in ("a", "b")))
                        and all((0 <= mo[k] <= 1 for k in ("x", "y")))
                    )
                    o["motion"] = {k: mo[k] for k in ("a", "b", "x", "y")}
                if v.get("off"):
                    o["off"] = True
                if v.get("look") in ("real", "cel"):
                    o["look"] = v["look"]
                for key in ("front", "back"):
                    if v.get(key):
                        o[key] = num(v[key], -36000, 36000)
                if any(
                    (
                        o.get(key, 0) != N.get(sid, {}).get(key, 0)
                        for key in ("front", "back")
                    )
                ):
                    length = scenes[sid]["dur"] - o.get("front", 0) - o.get("back", 0)
                    check(
                        length >= 0.299999
                        and length
                        <= max(600, scenes[sid]["dur"])
                        + meta["sources"].get(sid, {}).get("total", 0) * 10
                    )
                if scenes[sid]["type"] == "video" and any(
                    (
                        o.get(key, 0) != N.get(sid, {}).get(key, 0)
                        for key in ("front", "back")
                    )
                ):
                    x = scenes[sid]
                    r = meta["sources"].get(sid)
                    if not r:
                        check(
                            all(
                                (
                                    o.get(key, 0) == N.get(sid, {}).get(key, 0)
                                    for key in ("front", "back")
                                )
                            )
                        )
                    else:
                        k = x.get("speed", 1)
                        base = x["in"] + r["offset"]
                        a = base + o.get("front", 0) * k
                        z = base + (x["dur"] - o.get("back", 0)) * k
                        check(
                            -1e-05 <= a < z <= r["total"] + 1e-07 + 1e-05
                            and z - a >= 0.3 * k - 1e-05,
                            "원본 범위를 벗어납니다.",
                        )
                if o:
                    N[sid] = o
                else:
                    N.pop(sid, None)
        check(od is None or set(od) == set(scenes))
        check(
            any((not N.get(i, {}).get("off") for i in scenes)),
            "한 장면 이상 남겨 주세요.",
        )
        if N != E["scenes"] or od != E["order"]:
            E["undo"] = (
                E["undo"]
                + [
                    dict(
                        scenes=E["scenes"],
                        order=E["order"],
                        what=str(b.get("what", "원본 구간"))[:80],
                        at=now(),
                    )
                ]
            )[-200:]
            E.update(scenes=N, order=od, rev=E["rev"] + 1, at=now())
        return dict(rev=E["rev"], scenes=N, order=od, undo=len(E["undo"]))


def post(path, b):
    if path == "/ph/new":
        name = CLEAN(b["name"], 60)
        check(
            name and "<" not in name and ">" not in name,
            "행사 이름에 꺾쇠를 쓸 수 없습니다.",
        )
        e = secrets.token_hex(10)
        db["events"][e] = name
        db["pick"]["ev"][e] = []
        return dict(id=e)
    if path == "/ph/pick":
        return change(b)
    if path == "/ph/up/done":
        return finish(b)
    if path == "/ph/insert":
        return insert(b)
    if path == "/ph/cut":
        return dict(edits=save_cut(b))
    if path == "/api/restore":
        return restore(b)
    if path == "/api/note":
        return dict(notes=note_api(b))
    if path == "/api/undo":
        guard(b)
        e = db["edits"]
        if e["undo"]:
            prev = e["undo"].pop()
            e.update(scenes=prev["scenes"], order=prev["order"], rev=e["rev"] + 1)
        return dict(edits=public_edits(e))
    raise KeyError(path)


def get(path, q):
    if path == "/api/state":
        return state()
    if path == "/api/all":
        return all_data(int(q.get("v", [0])[0]))
    if path == "/api/spare":
        return {
            e: [
                dict(
                    id=i,
                    thumb="thumb-" + i,
                    name=r["n"],
                    kind="영상" if r["k"] == "v" else "사진",
                )
                for i, r in db["items"].items()
                if r["e"] == e
            ]
            for e in db["events"]
        }
    if path == "/ph/events":
        return events()
    if path == "/ph/list":
        e = q["e"][0]
        return dict(
            items=[item(i) for i, r in db["items"].items() if r["e"] == e],
            pick=db["pick"],
        )
    if path == "/ph/items":
        return dict(items=[item(i) for i in q["i"][0].split(",") if i in db["items"]])
    raise KeyError(path)


def resource(path):
    if path == "/":
        return local("web", "index.html"), "html"
    if path.startswith("/s/") and path[3:] in WEB:
        return local("web", path[3:]), path.rsplit(".", 1)[1]
    if re.fullmatch(r"/shot/[0-9a-f]{32}\.jpg", path) and any(
        n["화면"] == path[6:] for n in db["notes"]["items"]
    ):
        return work(path[6:]), "jpg"
    m = re.fullmatch(r"/(m/|ph/[tbzv]/)(thumb-)?([a-z0-9]+)", path)
    if not m:
        raise KeyError(path)
    i = m[3]
    r = db["items"][i]
    small = m[2] or m[1] == "ph/t/"
    if i in SAMPLES:
        name = SAMPLES["reef" if small and i == "orbit" else i]
        return local("examples", name), name.rsplit(".", 1)[1]
    if not re.fullmatch("[a-f0-9]{32}", i) or r["ext"] not in {
        "jpg",
        "jpeg",
        "png",
        "webp",
        "mp4",
        "m4v",
        "mov",
        "webm",
    }:
        raise KeyError(path)
    if small:
        return work(i + ".jpg.preview"), "jpg"
    return work(i + "." + r["ext"]), r["ext"]


class Handler(BaseHTTPRequestHandler):
    timeout = 30

    def log_message(self, *args):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
        )
        super().end_headers()

    def out(self, data, kind, status=200):
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(data)

    def js(self, data, status=200):
        self.out(
            json.dumps(data, ensure_ascii=False).encode(),
            "application/json; charset=utf-8",
            status,
        )

    def file(self, path, ext):
        with path.open("rb") as f:
            size = os.fstat(f.fileno()).st_size
            start, end, status = 0, size - 1, 200
            m = re.fullmatch(
                r"bytes=(\d{0,20})-(\d{0,20})", self.headers.get("Range", "")
            )
            if m and (m[1] or m[2]):
                if m[1]:
                    start = int(m[1])
                    end = min(end, int(m[2] or end))
                else:
                    start = max(0, size - int(m[2]))
                if start > end:
                    return self.js({"error": "범위 오류"}, 416)
                status = 206
            self.send_response(status)
            self.send_header("Content-Type", TYPES[ext])
            self.send_header("Accept-Ranges", "bytes")
            self.send_header("Content-Length", str(end - start + 1))
            if status == 206:
                self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
            self.end_headers()
            if self.command == "HEAD":
                return
            f.seek(start)
            remaining = end - start + 1
            while remaining:
                part = f.read(min(262144, remaining))
                if not part:
                    break
                self.wfile.write(part)
                remaining -= len(part)

    def request_data(self, path, q):
        global db
        size = int(self.headers.get("Content-Length", 0))
        binary = path == "/ph/up/part"
        check(0 < size <= (8388608 if binary else 5000000))
        check(
            self.headers.get_content_type()
            == ("application/octet-stream" if binary else "application/json")
        )
        data = self.rfile.read(size)
        check(len(data) == size)
        with LOCK:
            if binary:
                return chunk(q, data)
            b = json.loads(data)
            if path == "/ph/up/start":
                return upload(b)
            before = deepcopy(db)
            try:
                result = post(path, b)
                write_state(db)
                return result
            except Exception:
                db = before
                raise

    def handle_route(self):
        host = f"127.0.0.1:{self.server.server_port}"
        origin = self.headers.get("Origin")
        if (
            self.headers.get_all("Host") != [host]
            or self.headers.get("Sec-Fetch-Site") not in (None, "same-origin", "none")
            or (
                (origin is not None or self.command == "POST")
                and origin != "http://" + host
            )
        ):
            return self.js({"error": "터미널에 나온 주소로 열어 주세요."}, 403)
        u = urlsplit(self.path)
        if u.netloc or u.scheme:
            raise KeyError(self.path)
        path, q = u.path, parse_qs(u.query, max_num_fields=10)
        if self.command == "POST":
            return self.js(self.request_data(path, q))
        if path.startswith("/s/") and path[3:] in vendor:
            return self.out(vendor[path[3:]], TYPES[path.rsplit(".", 1)[1]])
        with LOCK:
            if path.startswith("/api/") or path in (
                "/ph/events",
                "/ph/list",
                "/ph/items",
            ):
                result = get(path, q)
                return self.js(result)
            file, ext = resource(path)
        self.file(file, ext)

    def do_GET(self):
        try:
            self.handle_route()
        except (ConnectionError, TimeoutError):
            self.close_connection = True
        except (KeyError, FileNotFoundError):
            self.js({"error": "찾을 수 없습니다."}, 404)
        except (
            TypeError,
            ValueError,
            AttributeError,
            IndexError,
            OverflowError,
            RecursionError,
        ) as exc:
            self.js(
                {
                    "error": (
                        str(exc)
                        if type(exc) is ValueError
                        and str(exc)
                        and ord(str(exc)[0]) > 127
                        else "요청 값을 확인하세요."
                    )
                },
                400,
            )
        except OSError:
            self.js({"error": "작업 폴더와 디스크 공간을 확인하세요."}, 500)

    do_HEAD = do_POST = do_GET


def exclusive(file):
    try:
        if os.name == "nt":
            import msvcrt

            msvcrt.locking(file.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl

            fcntl.flock(file, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        sys.exit("이 작업 폴더의 편집기가 이미 열려 있습니다.")


def main():
    global db, vendor
    local("work").mkdir(exist_ok=True)
    with work("editor.lock").open("a+b") as lock:
        exclusive(lock)
        vendor = libraries()
        for name in SAMPLES.values():
            check(local("examples", name).is_file(), "예제 파일을 확인하세요.")
        if not work("project.json").exists():
            write_state(initial())
        db = json.loads(work("project.json").read_text(encoding="utf8"))
        ThreadingHTTPServer.request_queue_size = 64
        with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as http:
            print(f"http://127.0.0.1:{http.server_port}/", flush=True)
            try:
                http.serve_forever()
            except KeyboardInterrupt:
                pass


if __name__ == "__main__":
    main()
