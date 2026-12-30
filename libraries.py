"""Load pinned browser distributions without running package installation scripts."""

import hashlib
import io
import stat
import tarfile
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parent
PACKAGES = {
    "vis-timeline/-/vis-timeline-8.8.1.tgz": (
        "637e356b36fcd26072104bf20722ea5f6dbd6fa1431941db218fc19bef1ba7d4",
        {
            "vis-timeline.js": "standalone/umd/vis-timeline-graph2d.min.js",
            "vis-timeline.css": "styles/vis-timeline-graph2d.min.css",
        },
    ),
    "sortablejs/-/sortablejs-1.15.6.tgz": (
        "7a5de41e4a184f43178f3b7cfd4e22f9ac2945a4b7c715ddc3e1c752b5a631dd",
        {"sortable.js": "Sortable.min.js"},
    ),
    "@panzoom/panzoom/-/panzoom-4.6.0.tgz": (
        "a0c392a20f98e204d7f65ad25787cf347c347b578fa6ab1fdbd99df93c0dc407",
        {"panzoom.js": "dist/panzoom.min.js"},
    ),
}


def local(folder, name=None):
    """Only allow a direct child of a real directory inside this checkout."""
    path = ROOT
    for part in (folder, name):
        if part is None:
            continue
        if not part or any(c in part for c in "/\\:\0") or part.endswith((".", " ")):
            raise ValueError("잘못된 경로")
        path = path / part
        try:
            info = path.lstat()
        except FileNotFoundError:
            continue
        if (
            stat.S_ISLNK(info.st_mode)
            or getattr(info, "st_file_attributes", 0)
            & stat.FILE_ATTRIBUTE_REPARSE_POINT
            or (stat.S_ISREG(info.st_mode) and info.st_nlink != 1)
            or not (stat.S_ISREG(info.st_mode) or stat.S_ISDIR(info.st_mode))
        ):
            raise ValueError("연결된 파일이나 특수 파일은 사용할 수 없습니다.")
    if not path.resolve().is_relative_to(ROOT):
        raise ValueError("작업 폴더를 벗어났습니다.")
    return path


def libraries():
    local(".deps").mkdir(exist_ok=True)
    files = {}
    for url, (digest, names) in PACKAGES.items():
        path = local(".deps", url.split("/")[-1])
        if path.exists():
            data = path.read_bytes()
        else:
            print("설치 중", path.name, flush=True)
            with urlopen("https://registry.npmjs.org/" + url, timeout=45) as res:
                data = res.read(32 * 1024 * 1024)
        if hashlib.sha256(data).hexdigest() != digest:
            raise ValueError(
                "설치 파일 확인 실패. .deps 폴더를 옮기고 다시 실행해 주세요."
            )
        if not path.exists():
            with path.open("xb") as out:
                out.write(data)
        with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as package:
            for key, target in names.items():
                files[key] = package.extractfile("package/" + target).read()
    return files
