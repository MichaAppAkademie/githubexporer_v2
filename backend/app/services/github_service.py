import asyncio
import logging
import os
import re
from pathlib import Path
from urllib.parse import quote

import httpx
from dotenv import dotenv_values

from app.schemas.github_schema import (
    DocumentationAnalysis,
    ProjectFile,
    ProjectFileScan,
    RepositoryMatch,
    RepositoryPreviewResponse,
    RepositoryTree,
    RepositoryTreeEntry,
)
from app.services.exceptions import DocumentationAnalysisError, RepositoryNotFoundError
from app.services.llm_service import analyze_documentation, documentation_sources, is_markdown_path

logger = logging.getLogger(__name__)
## constants ########################################
GITHUB_API = "https://api.github.com"
DEFAULT_HEADERS = {
    "Accept": "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
}

MANIFEST_TOOLS = {
    "package.json": "Node.js",
    "requirements.txt": "pip",
    "pyproject.toml": "Python",
    "Gemfile": "Bundler",
    "pom.xml": "Maven",
    "go.mod": "Go Modules",
}
MANIFEST_NAMES = frozenset(MANIFEST_TOOLS)

MAX_MANIFEST_FILES = 12
MAX_MANIFEST_BYTES = 256 * 1024
MAX_DOCUMENTATION_FILES = 8

F04_SYSTEM_PROMPT = (
    "Leite aus den übergebenen Markdown-Auszügen den Projektzweck (summary) "
    "und passende fachliche Themen (topics) ab. Beschreibe nur belegbare Aussagen "
    "und kennzeichne geplante Funktionen als solche. Nenne unter evidence_paths "
    "die verwendeten Belegdateien mit ihren exakten übergebenen Repository-Pfaden."
)

## functions ########################################
def parse_github_url(url: str) -> dict[str, str]:
    match = re.fullmatch(
        r"https://github\.com/(?:orgs/([A-Za-z0-9-]+)/repositories|"
        r"([A-Za-z0-9-]+)(?:/([A-Za-z0-9._-]+))?)/?",
        url.strip(),
    )
    if not match:
        raise ValueError("Gib eine GitHub-URL wie https://github.com/owner oder https://github.com/owner/repo ein.")
    organization, owner, repo = match.groups()
    if owner == "orgs" or repo in {".", ".."}:
        raise ValueError("Ungültige GitHub-URL. Prüfe Organisation und Repository-Namen.")
    if repo:
        return {"type": "repository", "owner": owner, "repo": repo}
    return {"type": "organization", "owner": organization or owner}


def parse_repo_url(url: str) -> dict[str, str]:
    target = parse_github_url(url)
    if target["type"] != "repository":
        raise ValueError("Die Einzelanalyse benötigt einen Repository-Link.")
    return {"owner": target["owner"], "repo": target["repo"]}


def github_headers() -> dict[str, str]:
    token = os.getenv("GITHUB_TOKEN", "").strip()
    if not token:
        config = dotenv_values(Path(__file__).resolve().parents[2] / ".env")
        token = (config.get("GITHUB_TOKEN") or "").strip()
    headers = DEFAULT_HEADERS.copy()
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return headers


async def discover_repositories(url: str, prefix: str) -> list[RepositoryMatch]:
    target = parse_github_url(url)
    if target["type"] != "organization":
        raise ValueError("Die Suche benötigt einen Organisationslink.")
    owner = target["owner"]
    prefixes = tuple(part.strip().casefold() for part in prefix.split(",") if part.strip())
    matches = {}
    page = 1
    async with httpx.AsyncClient(headers=github_headers(), timeout=15) as client:
        while True:
            response = await client.get(
                f"{GITHUB_API}/orgs/{owner}/repos",
                params={"type": "public", "sort": "full_name", "direction": "asc",
                        "per_page": 100, "page": page},
            )
            if response.status_code == 404:
                raise RepositoryNotFoundError("GitHub-Organisation nicht gefunden. Prüfe den Organisationslink.")
            response.raise_for_status()
            for item in response.json():
                name = item["name"]
                if item["visibility"] == "public" and (not prefixes or name.casefold().startswith(prefixes)):
                    matches[item["id"]] = RepositoryMatch(
                        name=name, url=item["html_url"],
                        created_at=item.get("created_at"), updated_at=item.get("updated_at"),
                    )
            if "next" not in response.links:
                break
            page += 1
    return list(matches.values())


async def _fetch_project_tree(
    client: httpx.AsyncClient, api_url: str, default_branch: str
) -> dict | None:
    try:
        response = await client.get(
            f"{api_url}/git/trees/{quote(default_branch, safe='')}",
            params={"recursive": "1"},
        )
        response.raise_for_status()
        return response.json()
    except (httpx.HTTPError, ValueError) as exc:
        logger.warning("Der Repository-Dateibaum konnte nicht geladen werden: %s", exc)
        return None

async def get_project_manifest_files(
    client: httpx.AsyncClient, api_url: str, default_branch: str, *, tree: dict | None = None
) -> ProjectFileScan:
    """Lädt ausgewählte Projektdateien samt Repository-Pfad."""
    if tree is None:
        tree = await _fetch_project_tree(client, api_url, default_branch)
    if tree is None:
        return ProjectFileScan(files=[], incomplete=True)

    entries = sorted(
        (
            entry for entry in tree["tree"]
            if entry["type"] == "blob"
            and entry.get("mode") != "120000"
            and entry["path"].rsplit("/", 1)[-1] in MANIFEST_NAMES
        ),
        key=lambda entry: entry["path"],
    )
    return await _load_project_files(
        client, api_url, default_branch, tree, entries, MAX_MANIFEST_FILES
    )


async def _scan_documentation(
    client: httpx.AsyncClient, api_url: str, default_branch: str, tree: dict
) -> ProjectFileScan:
    entries = sorted(
        (
            entry for entry in tree["tree"]
            if entry["type"] == "blob"
            and entry.get("mode") != "120000"
            and is_markdown_path(entry["path"])
        ),
        key=lambda entry: (
            not entry["path"].lower().rsplit("/", 1)[-1].startswith("readme."),
            entry["path"].count("/"),
            entry["path"],
        ),
    )
    return await _load_project_files(
        client, api_url, default_branch, tree, entries, MAX_DOCUMENTATION_FILES
    )


async def _load_project_files(
    client: httpx.AsyncClient,
    api_url: str,
    default_branch: str,
    tree: dict,
    entries: list[dict],
    limit: int,
) -> ProjectFileScan:
    eligible = [entry for entry in entries if entry["size"] <= MAX_MANIFEST_BYTES]
    incomplete = tree["truncated"] or len(eligible) != len(entries) or len(eligible) > limit

    files = []
    for entry in eligible[:limit]:
        path = entry["path"]
        try:
            async with client.stream(
                "GET",
                f"{api_url}/contents/{quote(path)}",
                params={"ref": default_branch},
                headers={"Accept": "application/vnd.github.raw+json"},
            ) as response:
                response.raise_for_status()
                content = bytearray()
                async for chunk in response.aiter_bytes():
                    if len(content) + len(chunk) > MAX_MANIFEST_BYTES:
                        incomplete = True
                        break
                    content.extend(chunk)
                else:
                    files.append(ProjectFile(path=path, content=content.decode("utf-8-sig")))
        except (httpx.HTTPError, UnicodeDecodeError) as exc:
            logger.warning("Projektdatei %s konnte nicht geladen werden: %s", path, exc)
            incomplete = True

    return ProjectFileScan(files=files, incomplete=incomplete)


async def _fetch_languages(client: httpx.AsyncClient, api_url: str) -> dict:
    """Lädt die Programmiersprachen eines Repositories von der GitHub-API."""
    try:
        response = await client.get(f"{api_url}/languages")
        response.raise_for_status()
        return response.json()
    except httpx.HTTPError as exc:
        logger.warning("Sprachen konnten nicht geladen werden: %s", exc)
        return {}

async def _fetch_readme(client: httpx.AsyncClient, api_url: str) -> str | None:
    """Lädt die README-Datei eines Repositories von der GitHub-API."""
    try:
        response = await client.get(
            f"{api_url}/readme",
            headers={"Accept": "application/vnd.github.raw+json"},
        )
        if response.status_code == 404:
            return None
        response.raise_for_status()
        return response.text
    except httpx.HTTPError as exc:
        logger.warning("README konnte nicht geladen werden: %s", exc)
        return None


async def get_repo_metadata(url: str) -> RepositoryPreviewResponse:
    """Lädt die Metadaten eines GitHub-Repositories anhand der URL."""
    repository = parse_repo_url(url)
    owner = repository["owner"]
    repo = repository["repo"]
    api_url = f"{GITHUB_API}/repos/{owner}/{repo}" # GitHub API URL for the repository
    async with httpx.AsyncClient(headers=github_headers(), timeout=10.0) as client:
        # Repo, Sprachen und README parallel abrufen
        response, languages, readme = await asyncio.gather(
            client.get(api_url),
            _fetch_languages(client, api_url),
            _fetch_readme(client, api_url),
        )

        if response.status_code == 404:
            raise RepositoryNotFoundError(
                "Das Repository wurde nicht gefunden oder ist nicht öffentlich."
            )

        response.raise_for_status()
        json_data = response.json()
        if json_data["visibility"] != "public":
            raise RepositoryNotFoundError("Das Repository ist nicht öffentlich.")
        default_branch = json_data["default_branch"]
        tree = await _fetch_project_tree(client, api_url, default_branch)
        if tree is None:
            project_files = documentation_scan = ProjectFileScan(files=[], incomplete=True)
        else:
            project_files, documentation_scan = await asyncio.gather(
                get_project_manifest_files(client, api_url, default_branch, tree=tree),
                _scan_documentation(client, api_url, default_branch, tree),
            )

    documentation = await analyze_documentation(
        documentation_scan, DocumentationAnalysis, F04_SYSTEM_PROMPT
    )
    if documentation is not None:
        sources = documentation_sources(documentation_scan)
        if any(path not in sources for path in documentation.evidence_paths):
            raise DocumentationAnalysisError(
                "Die Analyse verweist auf eine Datei, die nicht als Quelle übergeben wurde."
            )

    repository_tree = None
    if tree is not None:
        repository_tree = RepositoryTree(
            entries=[
                RepositoryTreeEntry(path=entry["path"], type=entry["type"])
                for entry in tree["tree"]
            ],
            truncated=tree["truncated"],
        )

    return RepositoryPreviewResponse(
        owner=json_data["owner"]["login"],
        repo=json_data["name"],
        description=json_data["description"],
        url=json_data["html_url"],
        languages=languages,
        readme=readme,
        technologies=sorted({
            MANIFEST_TOOLS[file.path.rsplit("/", 1)[-1]] for file in project_files.files
        }),
        project_files=project_files,
        documentation=documentation,
        repository_tree=repository_tree,
    )

MAX_PREVIEW_BYTES = 500_000


async def get_file_content(url: str, path: str) -> str:
    target = parse_repo_url(url)
    if any(part in {"", ".", ".."} for part in path.split("/")) or "\\" in path or "\0" in path:
        raise ValueError("Ungültiger Dateipfad.")
    api = f"{GITHUB_API}/repos/{target['owner']}/{target['repo']}"
    async with httpx.AsyncClient(headers=github_headers(), timeout=15) as client:
        repo = await client.get(api)
        if repo.status_code == 404:
            raise RepositoryNotFoundError("Repository nicht gefunden.")
        repo.raise_for_status()
        if repo.json().get("visibility") != "public":
            raise RepositoryNotFoundError("Das Repository ist nicht öffentlich.")

        async with client.stream(
            "GET", f"{api}/contents/{quote(path)}",
            headers={"Accept": "application/vnd.github.raw+json"},
        ) as response:
            if response.status_code == 404:
                raise RepositoryNotFoundError("Datei auf dem Standardbranch nicht gefunden.")
            if response.is_error:
                await response.aread()
            response.raise_for_status()
            data = bytearray()
            async for chunk in response.aiter_bytes():
                if len(data) + len(chunk) > MAX_PREVIEW_BYTES:
                    raise OverflowError("Die Datei ist größer als 500 KB.")
                data.extend(chunk)
    try:
        if b"\0" not in data:
            return data.decode("utf-8-sig")
    except UnicodeDecodeError:
        pass
    raise ValueError("Vorschau nur für UTF-8-Textdateien verfügbar.")
