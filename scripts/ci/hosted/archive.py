"""Archive one validated resource. Create links only after all file writes."""

import os
from pathlib import Path
import shutil
import stat
import sys
import zipfile


def pack(root, file):
    def visit(directory, prefix):
        # Keep the component sort order without collecting the entire tree.
        with os.scandir(directory) as entries:
            children = sorted(entries, key=lambda entry: entry.name)
        for entry in children:
            name = prefix + entry.name
            if entry.is_symlink():
                info = zipfile.ZipInfo(name)
                info.external_attr = 0o120777 << 16
                archive.writestr(info, os.readlink(entry.path))
            else:
                archive.write(entry.path, name)
                if entry.is_dir(follow_symlinks=False):
                    visit(entry.path, name + "/")

    with zipfile.ZipFile(file, "x", compression=zipfile.ZIP_DEFLATED, compresslevel=1) as archive:
        visit(root, "")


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
        directories = []
        for name, (kind, member) in seen.items():
            parent = os.path.dirname(name)
            if parent and (parent not in seen or seen[parent][0] != stat.S_IFDIR):
                raise ValueError("Undeclared directory")
            if kind == stat.S_IFDIR:
                directories.append(name)
        # Validate all parents before writing, even for out-of-order entries.
        for name in sorted(directories):
            os.mkdir(os.path.join(root, name))
        for name, (kind, member) in seen.items():
            if kind == stat.S_IFREG:
                path = os.path.join(root, name)
                with archive.open(member) as src, open(path, "xb") as dst:
                    shutil.copyfileobj(src, dst, 1024 * 1024)
                os.chmod(path, 0o644 | ((member.external_attr >> 16) & 0o111))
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
