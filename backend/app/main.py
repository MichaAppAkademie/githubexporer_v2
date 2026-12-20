import os
from collections import deque
from secrets import compare_digest
from time import monotonic

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from fastapi.security import HTTPBasic
from fastapi.staticfiles import StaticFiles
from app.routers.github_router import router as github_router

app = FastAPI()
app.include_router(github_router)

password = os.getenv("APP_PASSWORD")
if os.getenv("RAILWAY_ENVIRONMENT_ID"):
    if not password or not password.strip():
        raise RuntimeError("APP_PASSWORD fehlt in Railway.")
    if (os.getenv("RAILWAY_VOLUME_MOUNT_PATH") != "/data"
            or os.getenv("DATABASE_PATH") != "/data/archive.sqlite3"):
        raise RuntimeError("Railway-Volume unter /data einbinden.")

basic = HTTPBasic(auto_error=False)
analysis_times: deque[float] = deque()


@app.middleware("http")
async def protect_service(request: Request, call_next):
    if password and request.url.path != "/health":
        try:
            credentials = await basic(request)
        except HTTPException:
            credentials = None
        if not credentials or credentials.username != "explorer" or not compare_digest(
            credentials.password.encode(), password.encode()
        ):
            return JSONResponse({"detail": "Anmeldung erforderlich."}, 401,
                                headers={"WWW-Authenticate": "Basic"})
        if request.method == "POST" and request.url.path == "/api/repositories/preview":
            now = monotonic()
            while analysis_times and analysis_times[0] <= now - 60:
                analysis_times.popleft()
            if len(analysis_times) >= 30:
                return JSONResponse({"detail": "Analyselimit erreicht. Bitte kurz warten."}, 429,
                                    headers={"Retry-After": "60"})
            analysis_times.append(now)
    return await call_next(request)


@app.get("/health")
async def health():
    return {"status": "ok"}


if static_dir := os.getenv("STATIC_DIR"):
    app.mount("/", StaticFiles(directory=static_dir, html=True), name="frontend")
else:
    @app.get("/")
    async def root():
        return {"message": "GitHub Explorer API"}
