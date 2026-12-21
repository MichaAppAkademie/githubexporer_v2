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
docker run --rm -p 127.0.0.1:8000:8000 --env-file backend/.env github-explorer
```

Unter http://127.0.0.1:8000/ liefert FastAPI das gebaute Frontend aus. Steckbriefe bleiben im jeweiligen Browserprofil.

1. In Railway das GitHub-Repository mit dem Projektstamm als Build-Verzeichnis verbinden. Dockerfile und railway.toml müssen im gewählten Branch vorhanden sein. Den Startbefehl aus dem Image verwenden.
2. Für das Archiv wird kein Volume benötigt. Railway stellt `PORT` bereit.
3. In Railway `APP_PASSWORD` (langes zufälliges ASCII-Passwort) und `OPENAI_API_KEY` als geheime Variablen setzen. Optional `GITHUB_TOKEN` und `OPENAI_MODEL` ergänzen. Der Start auf Railway setzt ein Passwort voraus.
4. Nach erfolgreichem Healthcheck unter `/health` eine HTTPS-Domain erstellen. Ohne Anmeldung müssen Startseite und API HTTP 401 liefern. Mit Benutzername `explorer` und dem gesetzten Passwort anmelden. Jedes Browserprofil hat sein eigenes Archiv. Bei aktivem Passwort sind pro Prozess insgesamt 30 Analyseanfragen je 60 Sekunden erlaubt. Ein Neustart setzt den Zähler zurück.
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

Markiere nach der Einzel- oder Mehrfachanalyse die gewünschten Steckbriefe und klicke auf **Auswahl speichern**. **Mein Archiv** speichert sie mit Projektdateien und Dateibaum in IndexedDB. Erneutes Speichern aktualisiert denselben Eintrag anhand von Owner und Repository unabhängig von Groß- und Kleinschreibung. Suche und Themenfilter lassen sich kombinieren. Das Öffnen eines Steckbriefs benötigt keine neue Analyse. Ein Klick auf eine Datei lädt ihren aktuellen Inhalt von GitHub.

Das Archiv gilt pro Browserprofil und Adresse (Protokoll, Host und Port). Wer dasselbe Profil nutzt, sieht dieselben Daten. Beim Löschen der Websitedaten oder Schließen privater Sitzungen kann das Archiv verloren gehen. **JSON exportieren** sichert alle Einträge unabhängig vom Filter. Die angezeigte Größe bezieht sich auf diese Datei. **JSON importieren** führt Archive zusammen und ersetzt nach Bestätigung gleichnamige Einträge. Andere Einträge bleiben erhalten.

### Vorhandenes SQLite-Archiv übernehmen

Eine vorhandene Datenbank zuerst sichern. Bei einem bisherigen Railway-Deployment die Datenbank vor dem Entfernen des Volumes herunterladen. Lokal aus dem Projektstamm ausführen:

```powershell
./backend/.venv/Scripts/python.exe backend/export_archive.py backend/archive.sqlite3 github-explorer-alt.json
```

Der Export öffnet SQLite schreibgeschützt und überschreibt keine Zieldatei. Die JSON-Datei im gewünschten Browserprofil unter **Mein Archiv** importieren. Die App übernimmt keine gemeinsamen Daten automatisch.

## Backend und API

Das Backend verwendet FastAPI mit Uvicorn. Pydantic definiert die Datenmodelle. HTTPX ruft für die Vorschau die GitHub-API auf und benötigt dafür Internetzugang. Die API lässt sich auch über Swagger UI bedienen.

| Methode und Pfad | Funktion |
| --- | --- |
| `GET /` | Gibt die Statusmeldung `GitHub Explorer API` als JSON zurück. |
| `POST /api/repositories/validate` | Prüft das URL-Format und liefert `type`, `owner` und bei Repository-Links zusätzlich `repo`. |
| `POST /api/repositories/discover` | Liefert für eine Organisations-URL (`url`) und optionale, kommagetrennte Präfixe (`prefix`) die öffentlichen Treffer mit Name und URL. |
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

## Version und Deployment

Footer, FastAPI und `GET /api/version` verwenden die Version aus `frontend/package.json`. Bei aktiviertem Passwort gilt dieselbe Anmeldung wie für die übrige API. Für eine Veröffentlichung genau einen der folgenden Befehle im Projektstamm ausführen und beide package-Dateien einchecken. Danach das Backend neu starten oder neu deployen.

| Änderung | Befehl | Beispiel ab 1.2.0 |
| --- | --- | --- |
| PATCH für Fehlerkorrekturen | `npm.cmd --prefix frontend version patch --no-git-tag-version` | 1.2.1 |
| MINOR für kompatible Funktionen | `npm.cmd --prefix frontend version minor --no-git-tag-version` | 1.3.0 |
| MAJOR für inkompatible Änderungen | `npm.cmd --prefix frontend version major --no-git-tag-version` | 2.0.0 |

- `build` enthält die ersten sieben Zeichen von `RAILWAY_GIT_COMMIT_SHA`, alternativ `BUILD_SHA` oder dem lokalen Git-Commit beim Serverstart. Ohne Git-Informationen ist der Wert `null`. Für Docker lokal mit `docker build --build-arg BUILD_SHA=$(git rev-parse HEAD) -t github-explorer .` bauen.
- `environment` verwendet `APP_ENV` oder `RAILWAY_ENVIRONMENT_NAME`. Standard ist Development, bei gesetztem `STATIC_DIR` Production.
- `deployed_at` kommt aus `DEPLOYED_AT`. Beim Deployment optional den jeweiligen ISO-Zeitpunkt mit Zeitzone übergeben, z. B. `2026-12-21T13:45:00+01:00`. Ohne diese Angabe ist der Wert `null` und der Footer zeigt den Serverstart (`started_at`). Die Anzeige verwendet Europe/Berlin.
