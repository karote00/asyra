"""Archive one validated resource. Create links only after all file writes."""

import os
from pathlib import Path
import shutil
import stat
import sys
import zipfile


def pack(root, file):
    with zipfile.ZipFile(file, "x", compression=zipfile.ZIP_DEFLATED, compresslevel=1) as archive:
        for path in sorted(root.rglob("*")):
            name = path.relative_to(root).as_posix()
            if path.is_symlink():
                info = zipfile.ZipInfo(name)
                info.external_attr = 0o120777 << 16
                archive.writestr(info, os.readlink(path))
            else:
                archive.write(path, name)


def validate(path):
    if ("\\" in path or any(ord(c) < 32 or ord(c) == 127 for c in path)
            or any(p.lower() in ("", ".", "..", ".git") for p in path.split("/"))):
        raise ValueError("Invalid path")


def unpack(root, file):
    seen = {}
    with zipfile.ZipFile(file) as archive:
        for member in archive.infolist():
            name = member.filename.removesuffix("/")
            validate(name)
            if name in seen or member.orig_filename != member.filename:
                raise ValueError("Ambiguous name")
            kind = stat.S_IFMT(member.external_attr >> 16)
            if kind not in (stat.S_IFDIR, stat.S_IFLNK, stat.S_IFREG) or (
                    kind == stat.S_IFDIR) != member.is_dir():
                raise ValueError("Unsupported member")
            seen[name] = (kind, member)
        for name, (kind, member) in seen.items():
            parent = str(Path(name).parent)
            if parent != "." and (parent not in seen or seen[parent][0] != stat.S_IFDIR):
                raise ValueError("Undeclared directory")
            if kind == stat.S_IFDIR:
                (root / name).mkdir(parents=True, exist_ok=True)
        for name, (kind, member) in seen.items():
            if kind == stat.S_IFREG:
                path = root / name
                with archive.open(member) as src, path.open("xb") as dst:
                    shutil.copyfileobj(src, dst)
                path.chmod(0o644 | ((member.external_attr >> 16) & 0o111))
        for name, (kind, member) in seen.items():
            if kind == stat.S_IFLNK:
                link = archive.read(member).decode()
                target = os.path.normpath(os.path.join(os.path.dirname(name), link))
                validate(target)
                if target not in seen or os.path.isabs(link):
                    raise ValueError("Invalid link")
                os.symlink(link, root / name)


if __name__ == "__main__":
    mode, directory, archive_file = sys.argv[1:]
    {"pack": pack, "unpack": unpack}[mode](Path(directory), archive_file)
