import json
import os
import re
import subprocess
from datetime import datetime, timezone
from pathlib import Path

from pydantic import AwareDatetime, BaseModel, Field

ROOT = Path(__file__).resolve().parents[2]


class VersionInfo(BaseModel):
    version: str = Field(pattern=r"^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$")
    build: str | None
    environment: str
    deployed_at: AwareDatetime | None
    started_at: AwareDatetime


def build_id() -> str | None:
    sha = os.getenv("RAILWAY_GIT_COMMIT_SHA") or os.getenv("BUILD_SHA")
    if not sha:
        try:
            sha = subprocess.check_output(
                ["git", "rev-parse", "HEAD"], cwd=ROOT, timeout=2,
                stderr=subprocess.DEVNULL, text=True,
            ).strip()
        except (OSError, subprocess.SubprocessError):
            return None
    return sha[:7].lower() if re.fullmatch(r"[a-fA-F0-9]{7,64}", sha) else None


def version_info() -> VersionInfo:
    package = json.loads((ROOT / "frontend/package.json").read_text(encoding="utf-8"))
    default = "Production" if os.getenv("STATIC_DIR") else "Development"
    environment = os.getenv("APP_ENV") or os.getenv("RAILWAY_ENVIRONMENT_NAME") or default
    return VersionInfo(
        version=package["version"],
        build=build_id(),
        environment=environment[:1].upper() + environment[1:],
        deployed_at=os.getenv("DEPLOYED_AT") or None,
        started_at=datetime.now(timezone.utc),
    )
