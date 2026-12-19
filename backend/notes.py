"""Notes linked from issues: Obsidian-style ``[[wiki links]]`` and Markdown file paths.

The owner names one notes folder (an Obsidian vault, say). A note is read only when its
real path, links resolved, is a ``.md`` file inside that folder.
"""

from __future__ import annotations

import os
from pathlib import Path

NOTE_LIMIT = 2 * 1024 * 1024
WALK_LIMIT = 50_000  # files looked at when a bare [[name]] is searched for
SKIP_DIRS = {".git", ".obsidian", ".trash", "node_modules"}


class NoteError(Exception):
    def __init__(self, code: str, message: str, status: int = 400) -> None:
        super().__init__(message)
        self.code, self.message, self.status = code, message, status


def check_folder(raw: str) -> str:
    """The real path of a notes folder the owner typed, or NoteError."""
    if not raw or not os.path.isabs(os.path.expanduser(raw)):
        raise NoteError("bad_folder", "Enter the full path of a folder")
    path = os.path.realpath(os.path.expanduser(raw))
    if not os.path.isdir(path):
        raise NoteError("bad_folder", "This folder does not exist")
    return path


def _inside(root: str, path: str) -> str | None:
    real = os.path.realpath(path)
    if os.path.commonpath([root, real]) != root or not real.endswith(".md") or not os.path.isfile(real):
        return None
    return real


def _search(root: str, name: str) -> str | None:
    """A bare [[name]]: the first ``name.md`` under the root, shortest path first."""
    want = name.lower() + ".md"
    hits: list[str] = []
    seen = 0
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = sorted(d for d in dirnames if d not in SKIP_DIRS and not d.startswith("."))
        for f in filenames:
            seen += 1
            if f.lower() == want:
                hits.append(os.path.join(dirpath, f))
        if seen > WALK_LIMIT:
            break
    hits.sort(key=lambda p: (p.count(os.sep), p))
    return hits[0] if hits else None


def resolve(root: str, target: str) -> str:
    """The note a link names: an absolute path, a vault-relative path or a bare name."""
    target = target.split("|", 1)[0].split("#", 1)[0].strip()
    if not target or "\x00" in target:
        raise NoteError("bad_link", "This link names no note")
    candidates: list[str] = []
    if os.path.isabs(target):
        candidates.append(target)
    else:
        rel = target if target.lower().endswith(".md") else target + ".md"
        candidates.append(os.path.join(root, rel))
    for c in candidates:
        hit = _inside(root, c)
        if hit:
            return hit
    if os.path.isabs(target):
        raise NoteError("outside", "This file is not in your notes folder", 404)
    if "/" not in target:
        found = _search(root, target)
        if found and _inside(root, found):
            return os.path.realpath(found)
    raise NoteError("not_found", "Note not found in your notes folder", 404)


def read(root: str, target: str) -> dict[str, str]:
    path = resolve(root, target)
    if os.path.getsize(path) > NOTE_LIMIT:
        raise NoteError("too_large", "This note is larger than 2 MB", 413)
    text = Path(path).read_text(encoding="utf-8", errors="replace")
    return {"path": path, "relative": os.path.relpath(path, root), "title": Path(path).stem, "content": text}
