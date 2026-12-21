from contextlib import contextmanager

import httpx
from fastapi import APIRouter, HTTPException
from app.schemas.github_schema import DiscoveryRequest, RepositoryMatch, RepositoryPreviewResponse, RepositoryRequest
from app.services.exceptions import DocumentationAnalysisError, RepositoryNotFoundError
from app.services.github_service import get_file_content, discover_repositories, parse_github_url, get_repo_metadata

router = APIRouter(
    prefix="/api/repositories",
    tags=["GitHub"]
)

@contextmanager
def repository_errors():
    try:
        yield
    except DocumentationAnalysisError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except RepositoryNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except httpx.HTTPStatusError as exc:
        response = exc.response
        status = response.status_code
        if status == 429 or (
            status == 403 and (
                response.headers.get("X-RateLimit-Remaining") == "0"
                or "Retry-After" in response.headers
                or "rate limit" in response.text.lower()
            )
        ):
            headers = {
                name: response.headers[name]
                for name in ("Retry-After", "X-RateLimit-Reset")
                if name in response.headers
            }
            raise HTTPException(
                status_code=429,
                detail="Das GitHub-Anfragelimit ist erreicht. Versuche es später erneut.",
                headers=headers,
            ) from exc
        if status == 401:
            detail = "GitHub hat die Anmeldung abgelehnt. Prüfe GITHUB_TOKEN im Backend."
        elif status == 403:
            detail = "GitHub hat den Zugriff verweigert. Prüfe die Repository- und Token-Berechtigungen."
        else:
            detail = f"GitHub konnte die Repository-Daten nicht liefern (HTTP {status})."
        raise HTTPException(status_code=502, detail=detail) from exc
    except httpx.TimeoutException as exc:
        raise HTTPException(status_code=504, detail="GitHub request timed out.") from exc
    except httpx.RequestError as exc:
        raise HTTPException(status_code=502, detail="Could not reach GitHub.") from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc



@router.post("/validate")
async def validate_url(request: RepositoryRequest):
    with repository_errors():
        return parse_github_url(request.url)


@router.post("/discover")
async def discover(request: DiscoveryRequest) -> list[RepositoryMatch]:
    with repository_errors():
        return await discover_repositories(request.url, request.prefix)


@router.post("/preview", response_model=RepositoryPreviewResponse)
async def preview_repository(request: RepositoryRequest) -> RepositoryPreviewResponse:
    with repository_errors():
        return await get_repo_metadata(request.url)


@router.get("/file")
async def preview_file(url: str, path: str):
    with repository_errors():
        try:
            return {"content": await get_file_content(url, path)}
        except OverflowError as exc:
            raise HTTPException(413, str(exc)) from exc
