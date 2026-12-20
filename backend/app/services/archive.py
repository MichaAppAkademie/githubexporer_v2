"""Local snapshots of the latest successful repository previews."""
import sqlite3
from contextlib import closing, contextmanager
from pathlib import Path

from app.schemas.github_schema import RepositoryPreviewResponse

DATABASE = Path(__file__).resolve().parents[2] / "archive.sqlite3"


@contextmanager
def connection():
    with closing(sqlite3.connect(DATABASE)) as db, db:
        db.execute("""
            CREATE TABLE IF NOT EXISTS previews (
                id INTEGER PRIMARY KEY,
                name TEXT UNIQUE COLLATE NOCASE NOT NULL,
                saved_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                preview TEXT NOT NULL
            )
        """)
        yield db


def save(preview: RepositoryPreviewResponse):
    with connection() as db:
        db.execute("""
            INSERT INTO previews (name, preview) VALUES (?, ?)
            ON CONFLICT(name) DO UPDATE SET
                preview = excluded.preview, saved_at = CURRENT_TIMESTAMP
        """, (f"{preview.owner}/{preview.repo}", preview.model_dump_json()))


def entries():
    with connection() as db:
        db.row_factory = sqlite3.Row
        return [dict(row) for row in db.execute(
            "SELECT id, name, saved_at FROM previews ORDER BY saved_at DESC, id DESC"
        )]


def load(entry_id: int) -> RepositoryPreviewResponse | None:
    with connection() as db:
        row = db.execute("SELECT preview FROM previews WHERE id = ?", (entry_id,)).fetchone()
    return RepositoryPreviewResponse.model_validate_json(row[0]) if row else None
