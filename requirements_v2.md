# GitHub Explorer v2 – Mehrfachanalyse

Nutzer sollen öffentliche Repositories einer GitHub-Organisation anhand eines Namenspräfixes finden, auswählen und gemeinsam analysieren können. Die bisherige Einzelanalyse bleibt erhalten.

Die Schritte 1 bis 6 bilden den ersten funktionsfähigen Stand. Die Suche verwendet ausschließlich GitHub-Daten. Erst wenn Nutzer die Analyse der Auswahl starten, darf das Backend kostenpflichtige OpenAI-Anfragen auslösen.

## Entwicklungsreihenfolge und Abnahmekriterien

### Schritte 1 bis 6 – Hohe Priorität

| Nr. | Status | Anforderung | Abnahmekriterium |
| --- | --- | --- | --- |
| 1 | ✅ Abgeschlossen | GitHub-URLs erkennen | Ein direkter Repository-Link führt zur Einzelanalyse. Bei beiden unten genannten Organisationslinks erscheint das Präfixfeld. Ungültige URLs lösen eine verständliche Fehlermeldung aus. |
| 2 | ✅ Abgeschlossen | Repositories der Organisation abrufen | Die Suche berücksichtigt alle Ergebnisseiten der GitHub-API. Auch ein öffentliches Repository auf der letzten Seite erscheint genau einmal. |
| 3 | ✅ Abgeschlossen | Nach Präfix filtern | Der Filter prüft den Anfang des Repository-Namens. Ein leeres Feld zeigt alle öffentlichen Treffer. Gibt es keine Treffer, erscheint ein entsprechender Hinweis. |
| 4 | ✅ Abgeschlossen | Auswahl per Checkbox ermöglichen | Nutzer können einzelne oder alle Treffer auswählen und die Auswahl aufheben. Der Analysebutton zeigt die Anzahl der ausgewählten Repositories und ist bei leerer Auswahl deaktiviert. |
| 5 | ✅ Abgeschlossen | Mehrfachanalyse mit Fortschrittsanzeige starten | Nur ausgewählte Repositories werden nacheinander analysiert. Die Oberfläche zeigt den Status je Repository und den Gesamtfortschritt. Ein Fehler stoppt die übrigen Analysen nicht. |
| 6 | ✅ Abgeschlossen | Ergebnisse mit Detailansicht anzeigen | Die Übersicht zeigt je Repository den Namen, die Hauptsprache, erkannte Technologien und den Status. Ein Klick auf ein erfolgreich analysiertes Repository öffnet den vollständigen Projektsteckbrief. |

### Schritte 7 bis 9 – Mittlere Priorität

| Nr. | Status | Anforderung | Abnahmekriterium |
| --- | --- | --- | --- |
| 7 | ✅ Abgeschlossen | Fehler anzeigen und Analysen wiederholen | Nutzer sehen den Fehlergrund und können ein fehlgeschlagenes Repository erneut analysieren. Erfolgreiche Ergebnisse bleiben erhalten und lösen keine weiteren API-Aufrufe aus. |
| 8 | ✅ Abgeschlossen | Projektsteckbriefe gezielt speichern und löschen | Nach einer Einzel- oder Mehrfachanalyse wählen Nutzer unabhängig von der Analyseauswahl aus, welche erfolgreich analysierten Repositories sie speichern möchten. Standardmäßig ist kein Repository zum Speichern ausgewählt. Erst ein Klick auf **Auswahl speichern** legt die ausgewählten Steckbriefe in SQLite an oder aktualisiert sie. Im Archiv können Nutzer einzelne Steckbriefe dauerhaft aus SQLite löschen. Gelöschte Steckbriefe verschwinden sofort aus dem Archiv und bleiben auch nach einem Neustart entfernt. Alle übrigen Archiveinträge bleiben unverändert. Gespeicherte Steckbriefe lassen sich nach einem Neustart ohne Benutzerkonto und ohne erneute OpenAI-Anfrage öffnen. |
| 9 | ✅ Abgeschlossen | Projektübergreifende Statistiken anzeigen | Die Übersicht zeigt die Anzahl erfolgreich analysierter Repositories sowie die Häufigkeiten von Programmiersprachen, Technologien und Themen. Fehlgeschlagene Analysen werden getrennt ausgewiesen. |

### Schritt 10 – Anwendung mit Docker auf Railway bereitstellen · Offen

**Meilenstein 1 – Docker lokal testen**

- Ein Dockerfile im Projektstamm baut das Frontend mit Node.js. FastAPI liefert das fertige Frontend unter `/` und die API unter `/api` in einem gemeinsamen Container aus.
- Die `.dockerignore` schließt lokale Zugangsdaten, Datenbanken und Entwicklungsumgebungen vom Build aus.
- Der Container lässt sich lokal starten. Einzel- und Mehrfachanalyse sowie Speichern, Öffnen und Löschen funktionieren. Der bisherige lokale Start ohne Docker bleibt möglich.

**Meilenstein 2 – Railway-Deployment prüfen**

- Railway baut das Image aus dem GitHub-Repository. Die Anwendung lauscht auf `0.0.0.0` am Port aus `PORT`. Zugangsdaten werden über Railway-Variablen bereitgestellt.
- SQLite verwendet `DATABASE_PATH=/data/archive.sqlite3` auf einem unter `/data` eingebundenen Volume. Nach einem erneuten Deployment lässt sich ein gespeicherter Steckbrief ohne erneute Analyse öffnen. Ein gelöschter Steckbrief bleibt entfernt.
- Vor der öffentlichen Freigabe werden Zugriffsschutz und Anfragelimits geprüft. Über die HTTPS-Domain lassen sich Frontend, Analyse und Archiv gemeinsam nutzen.

### Schritt 11 – Optional · Offen

Die Ergebnisübersicht lässt sich als CSV und JSON exportieren. Beide Dateien enthalten für jedes angezeigte Repository mindestens den Namen, die URL, die Hauptsprache, die Technologien und den Analysestatus.

## Beispiel für die Abnahme des Präfixfilters

Beide Links sollen zur Suche in derselben Organisation führen.

- `https://github.com/App-Akademie-Students`
- `https://github.com/orgs/App-Akademie-Students/repositories`

Bei der Eingabe `ols-fs-` gelten für beispielhafte Repository-Namen folgende Erwartungen.

| Repository-Name | Erwartung |
| --- | --- |
| `ols-fs-013-music-streaming-explorer` | Treffer |
| `ols-fs-014-githubexplorer_v2` | Treffer |
| `archiv-ols-fs-013` | Kein Treffer, da das Präfix erst im Namen vorkommt |
| `ols-data-013` | Kein Treffer, da der Anfang abweicht |

## Vorschlag für die technische Umsetzung

Den vorhandenen Endpunkt `POST /api/repositories/validate` um die Erkennung des URL-Typs erweitern. Ein neuer Endpunkt `POST /api/repositories/discover` ruft die öffentlichen Repositories ab und filtert sie nach Präfix. Das Frontend ruft anschließend für jedes ausgewählte Repository den bestehenden Endpunkt `POST /api/repositories/preview` auf.
