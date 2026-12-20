"""Bounded source excerpts for AI analysis; skips generated files and symlinks."""

import os
from pathlib import Path

IGNORED_DIRECTORIES = {
    ".git",
    ".venv",
    "venv",
    "node_modules",
    ".next",
    "dist",
    "build",
    "__pycache__",
    ".pytest_cache",
    ".ruff_cache",
    "coverage",
    "vendor",
}


def collect_source_context(target_dir: str, *, limit: int = 60_000) -> dict:
    root_path = Path(target_dir).resolve()
    excerpts = {}
    truncated = False
    size = 0
    for root, dirs, files in os.walk(root_path, followlinks=False):
        dirs[:] = sorted(d for d in dirs if d not in IGNORED_DIRECTORIES)
        for name in sorted(files):
            path = Path(root) / name
            if path.suffix.lower() not in {
                ".py",
                ".ts",
                ".tsx",
                ".js",
                ".jsx",
                ".go",
                ".rs",
                ".java",
                ".md",
                ".rst",
            }:
                continue
            if path.is_symlink() or not path.resolve().is_relative_to(root_path):
                continue
            if size >= limit or len(excerpts) >= 40:
                truncated = True
                break
            try:
                with path.open(encoding="utf-8", errors="replace") as file:
                    snippet = file.read(min(3000, limit - size))
            except OSError:
                continue
            excerpts[path.relative_to(root_path).as_posix()] = snippet
            size += len(snippet)
        if truncated:
            break
    return {"excerpts": excerpts, "sampled_files": len(excerpts), "truncated": truncated}
