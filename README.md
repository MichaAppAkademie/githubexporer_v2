# GitHub-Explorer v2

# Ziel

Der GitHub Explorer analysiert öffentliche GitHub-Repositories anhand ihrer URL und erstellt einen Projektsteckbrief mit Zweck, Themen, Programmiersprachen und Technologien. Die Anwendung übernimmt die Sprachstatistik von GitHub, erkennt Technologien anhand typischer Projektdateien und nutzt ein Sprachmodell, um den Projektzweck und passende Themen aus ausgewählter Dokumentation abzuleiten. Relevante Dateilinks machen die Ergebnisse nachvollziehbar. Projektsteckbriefe lassen sich ohne Benutzerkonto speichern, durchsuchen und nach Themen filtern.
## Lernziel / Beschreibung

In drei Terminen bauen wir eine Webanwendung, die aus einer GitHub-URL einen Projektsteckbrief erstellt. Wir lesen ausgewählte Repository-Dateien ein, erkennen Technologien und lassen eine KI den Projektzweck beschreiben und passende Kategorien vorschlagen. Im Frontend zeigen wir die Ergebnisse mit Dateibelegen – als ersten Baustein für ein durchsuchbares Archiv unserer Open-Lab-Projekte.

## Installation

Die Anleitung verwendet Python 3.14, Node.js 22.12 oder neuer mit npm und PowerShell. Führe die Befehle im Projektstamm aus.

```powershell
python -m venv backend/.venv
./backend/.venv/Scripts/python.exe -m pip install -r backend/requirements.txt
npm.cmd --prefix frontend ci
```

Lege die lokale Backend-Konfiguration an, falls noch keine `backend/.env` vorhanden ist.

```powershell
if (-not (Test-Path backend/.env)) {
    Copy-Item backend/.env.example backend/.env
}
```

Trage deinen OpenAI-API-Schlüssel in `backend/.env` unter `OPENAI_API_KEY` ein. Das Backend sendet Dateipfade und Markdown-Auszüge an OpenAI. Dabei können Kosten entstehen. `OPENAI_MODEL` legt das Modell fest (Standard `gpt-4o-mini`). Mit einem optionalen `GITHUB_TOKEN` in `backend/.env` verwendet das Backend authentifizierte GitHub-Anfragen.

## Docker und Railway

Für einen lokalen Test mit Docker Desktop im Projektstamm ausführen.

```powershell
docker build -t github-explorer .
docker run --rm -p 127.0.0.1:8000:8000 --env-file backend/.env -v explorer-data:/data github-explorer
```

Unter http://127.0.0.1:8000/ liefert FastAPI das gebaute Frontend aus. Das Volume startet mit einem eigenen Archiv. Die lokale Datenbank wird nicht mitkopiert.

1. In Railway das GitHub-Repository mit dem Projektstamm als Build-Verzeichnis verbinden. Dockerfile und railway.toml müssen im gewählten Branch vorhanden sein. Den Startbefehl aus dem Image verwenden.
2. Ein Volume unter `/data` einbinden. Eine Instanz verwenden. Das Image setzt `DATABASE_PATH=/data/archive.sqlite3`. Railway stellt `PORT` bereit.
3. In Railway `APP_PASSWORD` (langes zufälliges ASCII-Passwort) und `OPENAI_API_KEY` als geheime Variablen setzen. Optional `GITHUB_TOKEN` und `OPENAI_MODEL` ergänzen. Der Start auf Railway setzt Passwort und Volume voraus.
4. Nach erfolgreichem Healthcheck unter `/health` eine HTTPS-Domain erstellen. Ohne Anmeldung müssen Startseite und API HTTP 401 liefern. Mit Benutzername `explorer` und dem gesetzten Passwort anmelden. Alle angemeldeten Nutzer können gemeinsam gespeicherte Einträge löschen. Bei aktivem Passwort sind pro Prozess insgesamt 30 Analyseanfragen je 60 Sekunden erlaubt. Ein Neustart setzt den Zähler zurück.
5. Zwei Teststeckbriefe speichern und einen löschen. Erneut deployen und prüfen, dass nur der verbliebene Steckbrief ohne erneute Analyse geöffnet werden kann.

## Anwendung starten und stoppen

Öffne zwei PowerShell-Terminals im Projektstamm.

### Terminal 1 – Backend

```powershell
./backend/.venv/Scripts/python.exe -m uvicorn app.main:app --app-dir backend --env-file backend/.env --host 127.0.0.1 --port 8000 --reload
```

### Terminal 2 – Frontend

```powershell
npm.cmd --prefix frontend run dev
```

Öffne die von Vite angezeigte URL, normalerweise [http://localhost:5173/](http://localhost:5173/). Vite leitet Aufrufe unter `/api` an FastAPI auf Port 8000 weiter. Gib die URL eines öffentlichen GitHub-Repositorys ein und wähle **Repository analysieren**.

Zum Stoppen drücke in beiden Terminals **Strg+C**.

| Aufruf | Lokale URL |
| --- | --- |
| Backend mit Statusmeldung | [http://127.0.0.1:8000/](http://127.0.0.1:8000/) |
| Interaktive API-Dokumentation (Swagger UI) | [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs) |
| OpenAPI-Spezifikation als JSON | [http://127.0.0.1:8000/openapi.json](http://127.0.0.1:8000/openapi.json) |

## Mehrere Repositories analysieren

1. Gib `https://github.com/App-Akademie-Students` oder `https://github.com/orgs/App-Akademie-Students/repositories` ein.
2. Gib ein oder mehrere Präfixe wie `ols-fs-, ols-data-` ein und wähle **Repositories suchen**. Ein Treffer muss mit mindestens einem der Präfixe beginnen. Die Suche ignoriert Groß- und Kleinschreibung und zeigt jeden Treffer nur einmal. Ein leeres Feld zeigt alle öffentlichen Repositories, einschließlich Forks und archivierter Projekte.
3. Markiere einzelne Treffer oder wähle **Alle auswählen**. Erst der anschließende Klick auf den Analysebutton startet die kostenpflichtigen KI-Anfragen, sofern Markdown-Dateien verfügbar sind.
4. Lass den Tab während der Analyse geöffnet. Die Anwendung verarbeitet die Auswahl nacheinander und setzt die Analyse bei Fehlern fort. Klicke auf einen abgeschlossenen Eintrag, um den Steckbrief zu öffnen.

Die Hauptsprache ergibt sich aus der höchsten Bytezahl der GitHub-Sprachstatistik. Technologien werden aus den Namen geladener Projektdateien abgeleitet, etwa Maven aus `pom.xml`. Eine neue Suche oder das Neuladen der Seite verwirft die aktuelle Auswahl und die Statistik. Gespeicherte Steckbriefe bleiben erhalten.

## Wiederholung, Statistik und Archiv

Bei einem Fehler zeigt die Übersicht den Grund an. Nach Abschluss des Durchlaufs startet **Erneut analysieren** nur das betroffene Repository. Dabei können erneut API-Kosten entstehen.

Die Statistik zählt für jede Sprache, Technologie und jedes Thema, in wie vielen erfolgreichen Repositories der aktuellen Auswahl das Merkmal vorkommt. Jede Bezeichnung zählt pro Repository höchstens einmal. Fehler werden separat gezählt.

Markiere nach der Einzel- oder Mehrfachanalyse die gewünschten Steckbriefe und klicke auf **Auswahl speichern**. Standardmäßig ist nichts markiert. Nur die ausgewählten Steckbriefe werden in `backend/archive.sqlite3` angelegt oder aktualisiert. Öffne **Gespeicherte Steckbriefe** und wähle einen Eintrag, um ihn ohne externe API-Aufrufe zu lesen. Das Archiv ist für alle Nutzer derselben Backend-Instanz sichtbar. Über **Steckbrief löschen** und die anschließende Bestätigung entfernst du den aufgeklappten Eintrag dauerhaft für alle Nutzer. Das Repository auf GitHub bleibt unverändert. Es enthält auch die geladenen Projektdateien und ist von Git ausgeschlossen.

## Backend und API

Das Backend verwendet FastAPI mit Uvicorn. Pydantic definiert die Datenmodelle. HTTPX ruft für die Vorschau die GitHub-API auf und benötigt dafür Internetzugang. Die API lässt sich auch über Swagger UI bedienen.

| Methode und Pfad | Funktion |
| --- | --- |
| `GET /` | Gibt die Statusmeldung `GitHub Explorer API` als JSON zurück. |
| `POST /api/repositories/validate` | Prüft das URL-Format und liefert `type`, `owner` und bei Repository-Links zusätzlich `repo`. |
| `POST /api/repositories/discover` | Liefert für eine Organisations-URL (`url`) und optionale, kommagetrennte Präfixe (`prefix`) die öffentlichen Treffer mit Name und URL. |
| `POST /api/repositories/archive` | Speichert eine nicht leere Liste von Steckbriefen in einer Transaktion. |
| `DELETE /api/repositories/archive/{entry_id}` | Löscht den angegebenen Steckbrief aus SQLite. |
| `GET /api/repositories/archive` | Listet gespeicherte Steckbriefe mit ID und Speicherzeit in UTC auf. |
| `GET /api/repositories/archive/{entry_id}` | Öffnet einen gespeicherten Steckbrief aus SQLite. |
| `POST /api/repositories/preview` | Liefert die Repository-Vorschau mit Metadaten, Sprachen, Projektdateien, Dokumentationsanalyse und Dateibaum. |

Öffne in Swagger UI den Endpunkt `POST /api/repositories/preview` und klicke auf **Try it out**. Füge den folgenden Anfragebody ein und klicke auf **Execute**.

```json
{
  "url": "https://github.com/App-Akademie-Students/ols-fs-013-music-streaming-explorer"
}
```

## Projektpfade

| Pfad | Inhalt |
| --- | --- |
| `backend/requirements.txt` | Python-Abhängigkeiten |
| `backend/app/main.py` | Einstiegspunkt der FastAPI-Anwendung |
| `backend/app/routers/github_router.py` | Routen für URL-Prüfung und Vorschau |
| `backend/app/services/github_service.py` | URL-Prüfung und GitHub-Aufrufe |
| `backend/app/schemas/github_schema.py` | Anfrage- und Antwortmodelle |
| `frontend/` | Weboberfläche mit TypeScript und Vite |
