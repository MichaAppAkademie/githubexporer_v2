FROM node:22-bookworm-slim AS build
WORKDIR /frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.14-slim
WORKDIR /srv
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY frontend/package.json /frontend/package.json
COPY backend/app ./app
COPY --from=build /frontend/dist ./dist
ARG BUILD_SHA
ENV STATIC_DIR=/srv/dist BUILD_SHA=$BUILD_SHA
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
