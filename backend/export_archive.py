"""Export an existing SQLite archive without changing the source database."""
import argparse
import json
import sqlite3
from contextlib import closing
from pathlib import Path

from app.schemas.github_schema import RepositoryPreviewResponse


def export(database: Path, destination: Path) -> int:
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        entries = [
            {"savedAt": date.replace(" ", "T") + "Z",
             "data": RepositoryPreviewResponse.model_validate_json(data).model_dump()}
            for date, data in db.execute("SELECT saved_at, preview FROM previews")
        ]
    with destination.open("x", encoding="utf-8") as output:
        json.dump({"version": 1, "entries": entries}, output, ensure_ascii=False)
    return len(entries)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    print(export(args.database, args.destination), "Steckbriefe exportiert.")
