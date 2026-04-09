# Workflow Packs Referenz

> Vollstaendige Referenz darueber, wie jedes Workflow Pack Tasks, Agents, Meetings und die Koordination zwischen Phasen orchestriert.

---

## Inhaltsverzeichnis

1. [Allgemeiner Workflow-Lebenszyklus](#allgemeiner-workflow-lebenszyklus)
2. [Agent-Koordination & Kommunikation](#agent-koordination--kommunikation)
3. [Meeting-System](#meeting-system)
4. [Video-Produktions-Pipeline (video_preprod)](#video-produktions-pipeline-video_preprod)
5. [Web-Research-Pipeline (web_research_report)](#web-research-pipeline-web_research_report)
6. [Design Studio (design_studio)](#design-studio-design_studio)
7. [Development Pack (development)](#development-pack-development)

---

## Allgemeiner Workflow-Lebenszyklus

Jede Task — unabhaengig vom Pack — durchlaeuft diesen Kern-Lebenszyklus:

```
inbox → planned → in_progress → review → done
                      ↑            │
                      └── revision ┘
```

### Task-Erstellung

1. **Der Nutzer erstellt eine Task** ueber die UI oder API (`POST /api/tasks`).
2. Die Task bekommt den Status `inbox` oder `planned`, je nach Kontext.
3. Es ist noch kein Agent zugewiesen; es existieren keine Subtasks.

### Task-Ausfuehrung (`POST /api/tasks/:id/run`)

1. **Agent-Aufloesung** — das System prueft, ob bereits ein Agent zugewiesen ist. Falls nicht, waehlt `selectAutoAssignableAgentForTask()` einen aus, basierend auf:
   - Pack-spezifischer Abteilungs-Prioritaetsreihenfolge (z.B. Video bevorzugt `design` → `planning` → `dev`)
   - Agent-Verfuegbarkeit (Status `idle` bevorzugt)
   - Erfahrungs-Ranking (`stats_tasks_done`)
   - CLI-Provider- und Modell-Kompatibilitaet
2. **Pipeline-Seeding** — bei der ersten Ausfuehrung erzeugen Multi-Phasen-Packs ihre Subtasks (siehe Pack-spezifische Abschnitte unten). Dies passiert nur einmal pro Task (Idempotenz-Pruefung).
3. **Phasen-Routing** — bei Multi-Phasen-Packs prueft das System die aktuelle Pipeline-Phase und weist den Agent bei Bedarf der korrekten Abteilung zu, via `selectAgentForDepartment()`.
4. **Worktree-Erstellung** — fuer Code-basierte Tasks wird ein isolierter Git-Worktree erstellt.
5. **Guidance-Injektion** — `buildWorkflowPackExecutionGuidance()` stellt pack-spezifische Regeln, Phasen-Prompts, Artefakt-Kontext und sprachspezifische Anweisungen (EN/KO/JA/ZH) zusammen.
6. **Agent-Start** — der Agent wird ueber seinen CLI-Provider (`spawnCliAgent`), API-Provider (`launchApiProviderAgent`) oder HTTP-Provider (`launchHttpAgent`) gestartet.
7. Der Task-Status wird auf `in_progress` gesetzt.

### Abschluss der Ausfuehrung (`handleTaskRunComplete`)

Wenn der Agent-Prozess endet, wird die Run-Complete-Handler-Kette ausgefuehrt:

1. **Prozess-Bereinigung** — Entfernung aus aktiven Prozessen, Stopp des Fortschritts-Timers, Freigabe von Server-Allokationen.
2. **Log-Erfassung** — die letzten 2000 Zeichen der Ausgabe werden in `tasks.result` gespeichert.
3. **Exit Code 0 (Erfolg):**
   - Automatische Fertigstellung eigener Abteilungs-Subtasks (Pipeline-Subtasks ausgenommen — werden durch Phasen-Logik behandelt).
   - Delegation von Fremd-Abteilungs-Subtasks via `processSubtaskDelegations()`.
   - Synchronisation der Docs zurueck zum Knowledge-Vault falls zutreffend.
   - Ausfuehrung der Phasen-Fortschrittslogik (pack-spezifisch, siehe unten).
   - Wenn keine weiteren Phasen ausstehen → Status auf `review` setzen → Review-Meeting starten.
   - Wenn weitere Phasen ausstehen → Status auf `planned` setzen → naechste Phase automatisch ausfuehren.
4. **Exit Code != 0 (Fehler):**
   - **QA-Bounce** — wenn ein QA-Schritt fehlschlaegt, zurueck zum vorherigen Dev-Schritt (max. 2 Bounces).
   - **Auto-Retry** — falls in `workflow_meta_json.auto_retry` konfiguriert, Neuzuweisung an einen anderen Agent und erneute Ausfuehrung.
   - **Harter Fehler** — Status auf `failed` setzen, CEO benachrichtigen.
5. **Agent-Bereinigung** — Agent auf `idle` setzen, `stats_tasks_done` und `stats_xp` erhoehen, Status-Update broadcasten.

### Review & Freigabe

Nach Abschluss der letzten Phase wird ein **Review-Konsens-Meeting** einberufen (siehe [Meeting-System](#meeting-system)). Ergebnisse:

| Entscheidung | Auswirkung |
|-------------|------------|
| **Freigegeben** | Task-Status → `done`, Abschluss wird verzeichnet |
| **Ueberarbeitung angefordert** | Task-Status → `planned`, Revisions-Memo angehaengt, Task wird erneut ausgefuehrt |

---

## Agent-Koordination & Kommunikation

### Nachrichtentypen

Agents kommunizieren ueber mehrere Kanaele:

| Typ | Beschreibung | Ausloeser |
|-----|-------------|-----------|
| `chat` | Direkte Konversation zwischen Agents | Manuell oder automatisiert |
| `task_assign` | Task-Delegations-Benachrichtigung | Agent-Zuweisung |
| `announcement` | Unternehmensweiter Broadcast | CEO-Direktive |
| `directive` | CEO-Direktive (`$`-Praefix) | Nutzereingabe |
| `report` | Task-Abschlussbericht | Task abgeschlossen |
| `status_update` | Agent-Statusaenderung | Statusuebergang |

Alle Nachrichten werden in der `messages`-Tabelle persistiert und via WebSocket (`new_message`-Event) fuer Echtzeit-UI-Updates gebroadcastet.

### CEO-Direktiven (`$`-Praefix)

1. Nutzer sendet eine Nachricht mit `$` am Anfang.
2. System erstellt eine Ankuendigung und plant ein Teamleiter-Meeting.
3. Der Planning-Teamleiter beruft das Meeting ein und schlaegt einen Plan vor.
4. Smart Routing delegiert an den am besten passenden Agent.
5. Ausfuehrung beginnt.

### Task-Board-Posting (`#`-Praefix)

1. Nutzer sendet eine Nachricht mit `#` am Anfang.
2. Task wird im `inbox`-Status auf das Board gepostet.
3. System fragt nach dem Projektpfad, falls dieser fehlt.
4. Ein passender Agent wird ausgewaehlt und die Ausfuehrung beginnt.

### Abteilungsuebergreifende Zusammenarbeit

Wenn eine Task Arbeit aus mehreren Abteilungen erfordert:

1. Agent erstellt Subtasks, die auf Fremd-Abteilungen abzielen.
2. `processSubtaskDelegations()` erstellt Kind-Tasks, die der Ziel-Abteilung gehoeren.
3. `CrossDeptDelivery`-Events verfolgen Uebergaben (von → zu Agent, Baton-Label).
4. Die Original-Task wartet, bis alle delegierten Subtasks abgeschlossen sind.

### Echtzeit-Status (WebSocket)

Das Frontend bleibt via WebSocket-Events synchronisiert:

| Event | Inhalt | Batching |
|-------|--------|----------|
| `task_update` | Task-Status/-Details | Sofort |
| `agent_status` | Agent-Statusaenderung | Sofort |
| `cli_output` | CLI-Prozessausgabe | 250ms Batch |
| `subtask_update` | Subtask-Fortschritt | 150ms Batch |
| `ceo_office_call` | Meeting-Praesenz | Sofort |
| `new_message` | Agent-/CEO-Nachricht | Sofort |
| `cross_dept_delivery` | Abteilungs-Uebergabe | Sofort |

---

## Meeting-System

### Wann Meetings stattfinden

Meetings werden an bestimmten Workflow-Punkten ausgeloest:

1. **Planungs-Freigabe-Meeting** — nach einer CEO-Direktive, wenn `skipPlannedMeeting` false ist. Der Planning-Teamleiter leitet eine Diskussion, um einen Aktionsplan zu erstellen.
2. **Review-Konsens-Meeting** — wenn eine Task den Status `review` erreicht (nach Abschluss der letzten Phase). Teamleiter bewerten die Arbeit und entscheiden ueber Freigabe oder Ueberarbeitung.

Multi-Phasen-Packs (Video, Research) verschieben das Review-Meeting bis alle Phasen abgeschlossen sind. Einzelne Phasenuebergaenge loesen KEINE Meetings aus.

### Meeting-Ort

Alle Meetings finden im **CEO-Buero** in der Pixel-Art-Bueroansicht statt. Bis zu 6 Teamleiter koennen gleichzeitig sitzen (Plaetze 0–5).

### Meeting-Ablauf (Review-Konsens)

```
1. callLeadersToCeoOffice()
   └─ Broadcast von ceo_office_call-Events
   └─ Teamleiter wechseln von ihren Abteilungen ins CEO-Buero

2. Teamleiter-Auswahl
   └─ getTaskReviewLeaders(taskId, departmentId)
   └─ Planning-Teamleiter = primaerer Reviewer
   └─ Teamleiter verwandter Abteilungen = sekundaere Reviewer

3. Meeting-Phasen
   ├─ Eroeffnung: Planning-Teamleiter praesentiert Task-Zusammenfassung
   ├─ Feedback: Andere Teamleiter geben Kritik
   └─ Zusammenfassung: Konsensbildung

4. Entscheidung
   ├─ Freigegeben → Task-Status = 'done'
   └─ Ueberarbeitung → Task-Status = 'planned', Revisions-Memo angehaengt

5. dismissLeadersFromCeoOffice()
   └─ Teamleiter kehren in ihre Abteilungen zurueck
```

### Meeting-Parameter

| Parameter | Wert |
|-----------|------|
| Max. Review-Runden | 3 (konfigurierbar ueber `REVIEW_MAX_ROUNDS`) |
| Meeting-Timeout | 65 Sekunden pro Durchlauf (mit Retry) |
| Planungs-Freigabe-Dauer | 90 Sekunden |
| Review-Konsens-Dauer | 600 Sekunden (10 Minuten) |
| Max. Revisions-Signale pro Runde | Konfigurierbar |
| Max. Revisions-Signale pro Abteilung pro Runde | Konfigurierbar |

### Meeting-Sprache

Waehrend Meetings geben Agents Sprache via `emitMeetingSpeech()` aus:
- Sprache wird in die CEO-Buero-UI gebroadcastet.
- Zusammengefasst auf 96 Zeichen fuer die Sprechblase.
- Entscheidungs-Klassifikation: `"approved"`, `"hold"` oder `"reviewing"`.
- Dargestellt als animierte Sprechblasen in der Pixi.js-Bueroansicht.

### Meeting-Protokolle

Alle Meetings werden persistiert:
- `meeting_minutes`-Tabelle — Meeting-Metadaten (Typ, Runde, Status, Zeitstempel).
- `meeting_minute_entries`-Tabelle — einzelne Redebeitraege mit Inhalt und Nachrichtentyp.
- Revisions-Punkte werden via `collectRevisionMemoItems()` extrahiert und der Task angehaengt.

---

## Video-Produktions-Pipeline (`video_preprod`)

### Ueberblick

Eine 7-Phasen-sequenzielle Pipeline, die Kurzform-Videoinhalte produziert. Verwendet ComfyUI fuer Bild-/Videogenerierung und ffmpeg fuer die finale Zusammenstellung.

### Phasen-Sequenz

```
concept → screenplay → image_generation → image_review → video_generation → voice_prep → assembly
   │          │              │                 │               │                │            │
planning   planning         dev               qa             dev           planning        dev
```

### Pipeline-Seeding

Bei der ersten Ausfuehrung erstellt `seedVideoPipelineSubtasks()` 7 Subtasks:

| # | Phase | Abteilung | Anfangsstatus |
|---|-------|-----------|---------------|
| 1 | `concept` | planning | `pending` |
| 2 | `screenplay` | planning | `blocked` |
| 3 | `image_generation` | dev | `blocked` |
| 4 | `image_review` | qa | `blocked` |
| 5 | `video_generation` | dev | `blocked` |
| 6 | `voice_prep` | planning | `blocked` |
| 7 | `assembly` | dev | `blocked` |

Nur die erste Phase (`concept`) startet als `pending`. Alle anderen sind `blocked`, bis die vorherige Phase abgeschlossen ist.

### Phasen-Workflow im Detail

#### Phase 1: Konzept (Planning)

**Agent:** Planning-Abteilung (z.B. Vision)
**Eingabe:** Task-Beschreibung/Thema
**Ausgabe:** Konzept-Pitch mit Charakter-Beschreibungen

Der Agent:
1. Analysiert das Thema und die Zielplattform.
2. Erstellt einen Konzept-Pitch mit Charakteren, visuellem Stil und Erzaehlbogen.
3. Definiert prompt-fertige Charakter-Beschreibungen, die woertlich ueber alle Shots hinweg wiederverwendet werden.

**Abschluss → entsperrt Phase 2.**

#### Phase 2: Drehbuch & Storyboard (Planning)

**Agent:** Planning-Abteilung (z.B. Script)
**Eingabe:** Konzept-Pitch aus Phase 1
**Ausgabe:** Shot-Liste als JSON mit ComfyUI-Prompts

Der Agent:
1. Erstellt eine strukturierte Shot-Liste (JSON) mit Details pro Szene.
2. Jeder Shot enthaelt:
   - **Positiv-Prompt** (4-teilige Struktur): Subjekt (mit Charaktername), Setting, Kuenstlerischer Stil, Beleuchtung.
   - **Motion-Prompt** (LTX I2V): beschreibt NUR Bewegung/Aktion, keine statischen Elemente.
   - Timing- und Uebergangsinformationen.
3. Die Szenenanzahl wird durch `workflow_meta_json.scene_count` beeinflusst, falls gesetzt.

**Abschluss → entsperrt Phase 3.**

#### Phase 3: Bildgenerierung (Dev)

**Agent:** Dev-Abteilung (z.B. Pixel)
**Eingabe:** Shot-Liste aus Phase 2
**Ausgabe:** Bilder unter `video_output/images/shot_XX.png`

Der Agent:
1. Fuehrt ComfyUI-`text2img`-Workflows fuer jeden Shot aus.
2. Nutzt den ComfyUI-Connector: `submitWorkflow()` → `pollJobCompletion()` → `downloadOutput()`.
3. Workflow-JSON-Templates werden mit Shot-spezifischen Parametern via `injectParameters()` injiziert.
4. Im **Regenerierungsmodus** (ausgeloest durch `workflow_meta_json.image_regen_shots`) werden nur markierte Shots regeneriert.

**Abschluss → entsperrt Phase 4.**

#### Phase 4: Bild-Review (QA)

**Agent:** QA-Abteilung (z.B. Lens)
**Eingabe:** Generierte Bilder aus Phase 3
**Ausgabe:** Review-Notizen; optional Markierung von Shots zur Regenerierung

Der Agent:
1. Prueft jedes Bild auf Qualitaet, Konsistenz und Uebereinstimmung mit der Shot-Liste.
2. Prueft Charakter-Konsistenz ueber alle Shots hinweg.
3. Bei Problemen: schreibt `review_notes.json` mit markierten Shot-Indizes.
4. Bei Regenerierungsbedarf: der Run-Complete-Handler setzt `image_generation` auf `pending` und `image_review` auf `blocked` zurueck und erhoeht den Regenerierungszyklus.

**Bei Regen-Bedarf → Schleife zurueck zu Phase 3.**
**Bei Freigabe → entsperrt Phase 5.**

#### Phase 5: Videogenerierung (Dev)

**Agent:** Dev-Abteilung (z.B. Clip)
**Eingabe:** Freigegebene Bilder (artefakt-verbrueckt via `bridgeImagesForVideoGeneration()`)
**Ausgabe:** Clips unter `video_output/clips/shot_XX.mp4`

Der Agent:
1. Fuehrt ComfyUI-`img2video`-Workflows fuer jedes freigegebene Bild aus.
2. Nutzt LTX-I2V-Motion-Prompts aus dem Drehbuch.
3. Bildpfade werden durch die Artefakt-Bruecke in die Subtask-Beschreibung injiziert.

**Abschluss → entsperrt Phase 6.**

#### Phase 6: Sprachvorbereitung (Planning)

**Agent:** Planning-Abteilung
**Eingabe:** Drehbuch und Timing-Daten
**Ausgabe:** Voiceover-Skript mit Timecodes

Der Agent:
1. Erstellt ein Voiceover-Skript, abgestimmt auf das Shot-Timing.
2. Fuegt Timecodes zur Synchronisation hinzu.
3. Die TTS-Ausfuehrung ist derzeit ein Stub (`tts-stub-connector.ts`) — der eigentliche TTS-Dienst ist noch offen.

**Abschluss → entsperrt Phase 7.**

#### Phase 7: Zusammenstellung (Dev)

**Agent:** Dev-Abteilung (z.B. Clip)
**Eingabe:** Video-Clips (artefakt-verbrueckt via `bridgeClipsForAssembly()`) + Voiceover-Skript
**Ausgabe:** `video_output/final.mp4`

Der Agent:
1. Verkettet alle Clips mittels ffmpeg.
2. Zielformat: 720x1280 Hochformat.
3. Legt Voiceover drueber, falls verfuegbar.
4. Finale Ausgabe unter `video_output/final.mp4`.

**Abschluss → Task geht in `review` → Review-Konsens-Meeting.**

### Phasenuebergaenge

```
Phase-N-Agent schliesst ab (Exit Code 0)
  ↓
handleVideoPhaseAdvancement()
  ├─ Pruefe review_notes.json auf Regen-Flags
  │   ├─ Regen noetig → Phase 3 auf pending, Phase 4 auf blocked zuruecksetzen
  │   └─ Kein Regen → weiter
  ├─ Aktuelle Phase-Subtask als 'done' markieren
  ├─ advancePipelinePhase() → naechste Phase entsperren
  ├─ Wenn weitere Phasen ausstehen:
  │   └─ Task-Status = 'planned' → triggerTaskReRun()
  │      → Agent fuer naechste Abteilung wird ausgewaehlt → naechste Phase wird ausgefuehrt
  └─ Wenn alle Phasen abgeschlossen:
      └─ Task-Status = 'review' → Review-Meeting starten
```

### Agent-Neuzuweisung zwischen Phasen

Jede Phase ist einer Abteilung zugeordnet. Wenn die Pipeline fortschreitet:
1. `getCurrentPipelinePhase()` bestimmt die aktive Phase.
2. `VIDEO_PHASE_DEPARTMENT_MAP[phaseId]` gibt die Ziel-Abteilung zurueck.
3. Wenn der aktuelle Agent nicht in dieser Abteilung ist, waehlt `selectAgentForDepartment()` einen neuen Agent.
4. Der neue Agent uebernimmt den Task-Kontext und fuehrt die Ausfuehrung fort.

### Artefakt-Fluss

```
concept ──Pitch──→ screenplay ──Shot-Liste──→ image_generation ──Bilder──→ image_review
                                                                              │
                                                          ┌──Regen-Flags─────┘
                                                          ↓
                                                   image_generation (Retry)
                                                          │
                                              ┌───Bilder──┘
                                              ↓
                                      video_generation ──Clips──→ assembly ──→ final.mp4
```

Artefakt-Brueckenfunktionen injizieren Dateipfade und Inhalte aus vorherigen Phasen in die Subtask-Beschreibung der naechsten Phase:
- `bridgeImagesForVideoGeneration()` — scannt `video_output/images/`, injiziert Pfade in die video_generation-Subtask.
- `bridgeClipsForAssembly()` — scannt `video_output/clips/`, injiziert Pfade in die assembly-Subtask.

---

## Web-Research-Pipeline (`web_research_report`)

### Ueberblick

Eine 5-Phasen-Fan-Out/Fan-In-Pipeline, die parallele Web-Recherche durchfuehrt, Ergebnisse synthetisiert, Behauptungen faktenprüft und einen finalen Bericht mit Inline-Quellenverweisen erstellt.

### Phasen-Sequenz

```
planning ──→ crawl:0 ──┐
             crawl:1 ──┤──→ synthesis ──→ fact_check ──→ final_report
             crawl:2 ──┘
             (Fan-Out)     (Fan-In)      (sequenziell)  (sequenziell)
```

### Tiefenkonfiguration

Der `depth`-Parameter (aus `workflow_meta_json.depth`) steuert Parallelitaet und Gruendlichkeit:

| Tiefe | Crawler | Phasen | Max. Runden |
|-------|---------|--------|-------------|
| `quick` | 1 | planning → crawl → final_report (fact_check uebersprungen) | 5 |
| `standard` | 3 | alle 5 Phasen | 5 |
| `deep` | 5 | alle 5 Phasen | 5 |

### Pipeline-Seeding

Bei der ersten Ausfuehrung erstellt `seedResearchPipelineSubtasks()` Subtasks basierend auf der Tiefe:

**Beispiel Standard-Tiefe (3 Crawler):**

| # | Subtask | Abteilung | Anfangsstatus |
|---|---------|-----------|---------------|
| 1 | `[pipeline:planning]` | planning | `pending` |
| 2 | `[pipeline:crawl:0]` | dev | `blocked` |
| 3 | `[pipeline:crawl:1]` | dev | `blocked` |
| 4 | `[pipeline:crawl:2]` | dev | `blocked` |
| 5 | `[pipeline:synthesis]` | planning | `blocked` |
| 6 | `[pipeline:fact_check]` | qa | `blocked` |
| 7 | `[pipeline:final_report]` | qa | `blocked` |

Bei `quick`-Tiefe: 1 Crawler, `fact_check` wird als `cancelled` geseedet.

### Phasen-Workflow im Detail

#### Phase 1: Planung (Planning-Abteilung)

**Agent:** Planning-Abteilung (z.B. Sage)
**Eingabe:** Forschungsthema aus der Task-Beschreibung
**Ausgabe:** `research_output/search_strategy.json`

Der Agent:
1. Analysiert das Thema und identifiziert Wissenslücken.
2. Fuehrt MECE-Zerlegung in N Unterfragen durch.
3. Definiert fuer jede Unterfrage:
   - Suchbegriffe
   - Quellentypen (akademisch, Nachrichten, offiziell etc.)
   - Prioritaetsstufe
4. Gibt strukturiertes JSON aus, validiert durch `SearchStrategySchema` (Zod).

**Abschluss → loest Fan-Out aus: alle Crawler-Subtasks werden entsperrt.**

#### Phase 2: Crawl (Dev-Abteilung — paralleler Fan-Out)

**Agents:** Dev-Abteilung (z.B. Crawl, Archive, Spider — einer pro Crawler)
**Eingabe:** Unterfrage aus der Suchstrategie (artefakt-verbrueckt via `bridgePlanningForCrawlers()`)
**Ausgabe:** `research_output/findings/crawler_N.md` pro Crawler

Jeder Crawler-Agent:
1. Erhaelt seine zugewiesene Unterfrage mit Suchbegriffen und Quellentypen.
2. Nutzt WebSearch- und WebFetch-Tools zur Recherche.
3. Bewertet Quellenqualitaet (Autoritaet, Aktualitaet, Typ).
4. Dokumentiert Ergebnisse mit Quellenverweisen.

**Alle Crawler laufen parallel.** Das System nutzt `areAllCrawlersComplete()`, um zu pruefen, ob ALLE Crawler fertig sind, bevor es weitergeht.

**Alle Crawler abgeschlossen → loest Fan-In aus: Synthese-Subtask wird entsperrt.**

#### Phase 3: Synthese (Planning-Abteilung — Fan-In)

**Agent:** Planning-Abteilung (z.B. Sage)
**Eingabe:** Alle Crawler-Ergebnisse (artefakt-verbrueckt via `bridgeCrawlerFindingsForSynthesis()`, begrenzt auf 8KB pro Crawler)
**Ausgabe:** `research_output/draft_report.md`

Der Agent:
1. Erhaelt zusammengefuehrte Ergebnisse aller Crawler.
2. Fuehrt eine **thematische** Zusammenfuehrung durch (NICHT Crawler-fuer-Crawler-Zusammenfassung).
3. Identifiziert Widersprueche zwischen Quellen und loest diese auf.
4. Fuehrt Lueckenanalyse durch — markiert Bereiche mit duenner Evidenz.
5. Erstellt einen strukturierten Berichtsentwurf.

**Abschluss → entsperrt Phase 4 (oder Phase 5, wenn fact_check uebersprungen wird).**

#### Phase 4: Faktenpruefung (QA-Abteilung)

**Agent:** QA-Abteilung (z.B. Verify)
**Eingabe:** Berichtsentwurf (artefakt-verbrueckt via `bridgeSynthesisForFactCheck()`, begrenzt auf 8KB)
**Ausgabe:** `research_output/fact_check_results.json`

Der Agent:
1. Ueberprueft zentrale Behauptungen anhand der Originalquellen.
2. Kreuzvalidiert Fakten ueber mehrere Quellen hinweg.
3. Vergibt Konfidenzbewertungen: `high`, `medium` oder `low`.
4. Ausgabe validiert durch `FactCheckResultSchema` (Zod): Behauptung, verifiziert, Konfidenz, Originalquelle, Verifikationsquelle, Anmerkungen.

**Wird bei `quick`-Tiefe uebersprungen.**
**Abschluss → entsperrt Phase 5.**

#### Phase 5: Finaler Bericht (QA-Abteilung)

**Agent:** QA-Abteilung (z.B. Verify)
**Eingabe:** Berichtsentwurf + Faktenpruefungs-Ergebnisse (artefakt-verbrueckt via `bridgeFactCheckForFinalReport()`)
**Ausgabe:** `research_output/final_report.md`

Der Agent:
1. Poliert den Berichtsentwurf mit den Faktenpruefungs-Ergebnissen.
2. Fuegt durchgehend Inline-Quellenverweise hinzu.
3. Passt Konfidenzniveaus basierend auf Faktenpruefungs-Ergebnissen an.
4. Erstellt den finalen, veroeffentlichungsreifen Bericht.

**Abschluss → Task geht in `review` → Review-Konsens-Meeting.**

### Phasenuebergaenge

```
Phase schliesst ab (Exit Code 0)
  ↓
handleResearchPhaseAdvancement()
  ├─ In DB-Transaktion einwickeln
  ├─ Bestimmen, welche Phasen abgeschlossen/blockiert sind
  ├─ Artefakt-Bruecke fuer den Uebergang ausfuehren:
  │   ├─ planning fertig + crawler blockiert → bridgePlanningForCrawlers()
  │   ├─ ALLE Crawler fertig + synthesis blockiert → bridgeCrawlerFindingsForSynthesis()
  │   ├─ synthesis fertig + fact_check blockiert → bridgeSynthesisForFactCheck()
  │   ├─ synthesis fertig + fact_check cancelled → bridgeFactCheckForFinalReport()
  │   └─ fact_check fertig + final_report blockiert → bridgeFactCheckForFinalReport()
  ├─ advanceResearchPipelinePhase()
  │   ├─ Fan-Out: planning → ALLE Crawler gleichzeitig entsperren
  │   ├─ Fan-In: letzter Crawler → synthesis entsperren
  │   └─ Sequenziell: jede verbleibende Phase → naechste entsperren
  └─ Wenn weitere Phasen ausstehen:
      └─ Agent auf idle → Task-Status = 'planned' → triggerTaskReRun()
```

### Agent-Neuzuweisung zwischen Phasen

Abteilungszuordnung pro Phase:

| Phase | Abteilung | Ideales Modellprofil |
|-------|-----------|---------------------|
| Planning | `planning` | Starkes Reasoning (Opus, o3) |
| Crawl | `dev` | Schnell + Tool-Use (Sonnet, GPT-4o) |
| Synthesis | `planning` | Grosser Kontext + Reasoning |
| Fact Check | `qa` | Praezise + Tool-Use |
| Final Report | `qa` | Gutes Schreiben |

Bei jedem Phasenuebergang waehlt `selectAgentForDepartment()` einen verfuegbaren Agent aus der Ziel-Abteilung. Mehrere Crawler koennen gleichzeitig mit verschiedenen Dev-Abteilungs-Agents laufen.

### Artefakt-Fluss

```
planning ──search_strategy.json──→ crawl:0 ──crawler_0.md──┐
                                   crawl:1 ──crawler_1.md──┤──→ synthesis ──draft_report.md──→ fact_check
                                   crawl:2 ──crawler_2.md──┘                                      │
                                                                              fact_check_results.json
                                                                                      │
                                                                                      ↓
                                                                                final_report.md
```

Artefakt-Validierung ist nicht-blockierend:
- `SearchStrategySchema` validiert die Suchstrategie; Fallback auf Legacy-Format mit einfachem String-Array.
- `FactCheckResultSchema` validiert Faktenpruefungs-Ergebnisse; Fallback auf Roh-Inhalt bei ungueltigem JSON.
- Pro-Crawler-Ergebnisse werden auf 8KB begrenzt, bevor sie in die Synthese injiziert werden.

---

## Design Studio (`design_studio`)

### Ueberblick

Ein Einzel-Phasen-Workflow (keine Multi-Phasen-Pipeline) fuer UI-Design-Aufgaben mit strukturierter Ein-/Ausgabe, Barrierefreiheits-Audit und Entwickler-Uebergabe.

### Workflow

Anders als Video- und Research-Packs laeuft Design Studio als **eine durchgehende Task-Ausfuehrung** — kein Subtask-Seeding, keine Phasenuebergaenge.

```
Task erstellt → Agent zugewiesen → Einzelne Ausfuehrung → Review-Meeting → Fertig
```

### Eingabe-Schema

| Feld | Pflicht | Beschreibung |
|------|---------|-------------|
| `design_goal` | Ja | Was das Design erreichen soll |
| `target_surface` | Ja | Plattform-/Geraeteziel |
| `brand_constraints` | Ja | Einzuhaltende Markenrichtlinien |
| `figma_url` | Nein | Figma-Datei-URL als Referenz |
| `accessibility_target` | Nein | WCAG-Level oder benutzerdefiniertes A11y-Ziel |
| `component_inventory` | Nein | Vorhandene Komponenten zur Wiederverwendung |
| `handoff_scope` | Nein | Was in die Entwickler-Uebergabe einbezogen werden soll |

### Ausfuehrungsablauf

1. **Agent-Zuweisung** — Design-Abteilung bevorzugt, Fallback auf Planning → Dev.
2. **Guidance-Injektion** — Pack-Regeln beinhalten:
   - Verweis auf Skill-Docs: `ui_design.md`, `component_creation.md`, `design_review.md`, `accessibility_audit.md`.
   - Erforderliche Barrierefreiheits-Pruefungen: Kontrast, Fokus-Reihenfolge, Trefferflaeche, Zustandssichtbarkeit.
   - Erforderliche Ausgabestruktur (siehe unten).
3. **Agent fuehrt aus** — erstellt alle Ausgabesektionen in einem Durchlauf.
4. **Design-Artefakt-Sync** — `syncDesignArtifactsFromWorktree()` kopiert Design-Dateien aus dem Worktree nach `design_output/task-{taskId}/`.
5. **Review-Meeting** — folgt dem Standard-Review-Konsens-Ablauf.

### Erforderliche Ausgabesektionen

| Sektion | Inhalt |
|---------|--------|
| `design_brief` | Zusammenfassung der Design-Entscheidungen und Begruendung |
| `mockup_summary` | Beschreibung der erstellten Mockups |
| `design_tokens` | Extrahierte Design-Tokens (Farben, Abstaende, Typografie) |
| `accessibility_audit` | A11y-Pruefergebnisse (Kontrast, Fokus-Reihenfolge, Treffflaechen) |
| `design_review_notes` | Notizen fuer das Review-Meeting |
| `design_to_code_handoff` | Strukturiertes JSON fuer Entwickler |

### Entwickler-Uebergabe-JSON-Struktur

```json
{
  "components": [...],
  "tokens": {...},
  "interaction_states": [...],
  "layout_rules": [...],
  "implementation_notes": "...",
  "asset_manifest": [...]
}
```

### QA-Review-Kette

```
Design-Agent → QA-Agent → CEO-Freigabe
```

- Erforderliche A11y-Pruefungen: Kontrast, Fokus-Reihenfolge, Trefferflaeche.
- Max. Auto-Fix-Durchlaeufe: 2 (Agent kann Barrierefreiheits-Probleme bis zu zweimal selbst korrigieren, bevor eskaliert wird).

### Design-Artefakt-Sync

Nach der Ausfuehrung scannt `syncDesignArtifactsFromWorktree()` nach Design-Dateien:

**Quellverzeichnisse (Prioritaetsreihenfolge):** `design_output`, `design-assets`, `design_assets`, `screenshots`, `tokens`, `assets/design`

**Datei-Kategorien:**

| Kategorie | Erweiterungen |
|-----------|--------------|
| Mockup | `.png`, `.jpg`, `.jpeg`, `.webp`, `.svg`, `.pdf` |
| Screenshot | `.gif` |
| Token | `.json`, `.yaml`, `.yml`, `.css`, `.scss` |

Ausgabe wird nach `design_output/task-{taskId}/` kopiert, mit einer `manifest.json`, die alle Dateien auflistet.

### Agent-Namenspool

| Abteilung | Agents |
|-----------|--------|
| Design-Planung | Design PM |
| UI-Design | UI Designer |
| Design-QA | Design QA |
| Uebergabe-Engineering | Handoff Engineer |

---

## Development Pack (`development`)

### Ueberblick

Das Allzweck-Pack fuer Software-Entwicklungsaufgaben. Keine Multi-Phasen-Pipeline — laeuft als einzelne Ausfuehrung mit optionaler Subtask-Delegation.

### Workflow

```
Task erstellt → Agent zugewiesen → Ausfuehrung → (Subtask-Delegation) → Review-Meeting → Fertig
```

### Eingabe-Schema

| Feld | Pflicht | Beschreibung |
|------|---------|-------------|
| `project` | Ja | Projektpfad oder Bezeichner |
| `instruction` | Ja | Was gebaut/gefixt werden soll |
| `constraints` | Nein | Technische oder geschaeftliche Einschraenkungen |

### Ausfuehrungsablauf

1. **Agent-Zuweisung** — Dev-Abteilung bevorzugt, dann QA → DevSecOps → Operations → Planning → Design.
2. **Worktree-Erstellung** — isolierter Git-Worktree fuer die Task.
3. **Agent fuehrt aus** — der CLI-Agent arbeitet im Worktree, schreibt Code, fuehrt Tests aus usw.
4. **Subtask-Erstellung** — Agents koennen waehrend der Ausfuehrung Subtasks erstellen:
   - Claude Code: erkannt via `tool_use` mit `tool='Task'`.
   - Codex: erkannt via `collab_tool_call` mit `tool='spawn_agent'`.
   - Gemini: erkannt via Plan-Ausgabe `{"subtasks": [...]}`.
5. **Fremd-Abteilungs-Subtasks** — wenn ein Subtask auf eine andere Abteilung abzielt, wird er via `processSubtaskDelegations()` delegiert, wobei eine Kind-Task in der Ziel-Abteilung erstellt wird.
6. **Abschluss** — bei Exit Code 0 werden eigene Abteilungs-Subtasks automatisch abgeschlossen, dann beginnt das Review-Meeting.

### QA-Regeln

| Regel | Wert |
|-------|------|
| Test-Evidenz erforderlich | Ja |
| Risiko-Hinweise erforderlich | Ja |
| Max. Auto-Fix-Durchlaeufe | 3 |
| Max. Runden | 3 |

### Abteilungs-Pipeline (Optional)

Development-Tasks koennen optional eine **Abteilungs-Pipeline** via `workflow_meta_json.pipeline` nutzen:

```json
{
  "pipeline": {
    "current_step": 0,
    "steps": [
      { "department": "dev", "label": "Implementierung" },
      { "department": "qa", "label": "Testing" },
      { "department": "devsecops", "label": "Security-Review" }
    ]
  }
}
```

Dies erstellt eine sequenzielle Abteilungs-Uebergabe:
1. Dev implementiert → bei Erfolg zum naechsten Schritt.
2. QA testet → bei Erfolg weiter.
3. DevSecOps reviewt → bei Erfolg zum finalen Review.

Wenn ein QA-Schritt fehlschlaegt (Exit Code != 0), wird er zum vorherigen Dev-Schritt zurueckgeworfen (max. 2 Bounces via `MAX_QA_BOUNCES`).

---

## CLI-Provider: OpenClaw

### Ueberblick

OpenClaw ist ein CLI-Provider-Typ (`openclaw`), der es ermoeglicht, **lokale LLM-Modelle** (z.B. vLLM mit Qwen) als Agents im Buero einzusetzen. Das entscheidende Merkmal ist **profilbasierte Isolation**: Jedes Profil bekommt sein eigenes Konfigurationsverzeichnis, eigene Modell-Einstellungen und eigene Tool-Berechtigungen — damit verschiedene Modelle nicht kollidieren.

### Unterschiede zu anderen Providern

| Feature | Claude / Codex / Gemini | OpenClaw |
|---------|------------------------|----------|
| Prompt-Uebergabe | via stdin | via `--message`-Flag |
| Modell-Konfiguration | CLI-Flag (`--model`) | Profil-Config (`openclaw.json`) |
| Isolation | Keine | Pro-Profil-Verzeichnis (`~/.openclaw-<name>/`) |
| Authentifizierung | OAuth oder API-Key | Keine (nur lokal) |
| Gateway-Modus | n/a | Entfernt — nur `--local`-Modus |
| Reasoning-Level | Unterstuetzt (Codex) | Nicht unterstuetzt |
| Session-Tracking | Nicht verwendet | `--session-id` pro Task |

### Profil-System

Jedes OpenClaw-Profil ist vollstaendig isoliert:

```
~/.openclaw-qwen/
├── openclaw.json        # Modell-Provider, API-Endpunkt, Kontextfenster
├── workspace-qwen/
│   └── SOUL.md          # Agent-Persoenlichkeit und Tool-Anweisungen
└── ...                  # Separater State, Logs, Cache
```

**Profil-Konfiguration** (`~/.openclaw-<name>/openclaw.json`):

```json
{
  "models": { "providers": { "vllm": {
    "baseUrl": "http://<host>:<port>/v1",
    "apiKey": "vllm-local",
    "api": "openai-completions",
    "models": [{ "id": "<model-id>", "contextWindow": 32768, "maxTokens": 8192 }]
  }}},
  "agents": { "defaults": { "model": { "primary": "vllm/<model-id>" }}},
  "tools": { "elevated": { "enabled": true }}
}
```

**Einrichtungsbeispiel:**

```bash
openclaw --profile qwen config set agents.defaults.model.primary "vllm/qwen3.5-35b-moe"
openclaw --profile qwen config set tools.elevated.enabled true
```

### Spawn-Befehl

Wenn eine Task einem OpenClaw-Agent zugewiesen wird, startet das System:

```bash
openclaw --profile <name> agent --local --json --session-id <taskId> --message "<prompt>"
```

Wichtige Punkte:
- `--profile <name>` — waehlt das isolierte Profil-Verzeichnis.
- `--local` — fuehrt den eingebetteten Agent direkt aus (keine Gateway-Abhaengigkeit).
- `--json` — strukturierter Ausgabemodus.
- `--session-id <taskId>` — verfolgt den Konversationsstatus pro Task.
- `--message "<prompt>"` — liefert den Prompt (NICHT via stdin wie bei anderen Providern).

**Im Code** (`cli-tools.ts`, `buildAgentArgs`):

```typescript
case "openclaw": {
  const args = ["openclaw"];
  if (profile) args.push("--profile", profile);
  args.push("agent", "--local", "--json");
  return args;
}
```

Die `--session-id`- und `--message`-Flags werden zum Spawn-Zeitpunkt in `cli-runtime.ts` angehaengt:

```typescript
if (provider === "openclaw") {
  args.push("--session-id", taskId, "--message", prompt);
}
// stdin wird fuer openclaw NICHT beschrieben
if (provider !== "openclaw") {
  child.stdin?.write(prompt);
}
```

### Datenbank-Schema

Die `agents`-Tabelle speichert OpenClaw-spezifische Daten:

```sql
cli_provider TEXT CHECK(cli_provider IN ('claude','codex','gemini','opencode','copilot','antigravity','api','openclaw'))
cli_profile  TEXT  -- nullable, wird NUR fuer openclaw verwendet
```

- `cli_profile` speichert den Profilnamen (z.B. `'qwen'`).
- Andere Provider haben immer `cli_profile = NULL`.
- Beim Wechsel weg von OpenClaw wird das Profil automatisch geloescht.

### Frontend-Integration

**Agent-Detail-Editor** (`CliEditorInline.tsx`): Wenn der Provider eines Agents auf `openclaw` gesetzt ist, erscheint ein Profil-Textfeld mit Platzhalter "Profile (e.g. qwen)". Die Anzeige zeigt: `OpenClaw · qwen · <model>`.

**Agent-Erstellungsformular** (`AgentFormModal.tsx`): Enthaelt ein `cli_profile`-Feld, initialisiert als leerer String.

**Validierungsregeln:**
- Profil ist nur erlaubt, wenn `cli_provider = 'openclaw'`.
- Ein Profil bei einem Nicht-OpenClaw-Agent setzen gibt `400 cli_profile_requires_openclaw_provider` zurueck.
- Wechsel weg von OpenClaw loescht das Profil automatisch auf `null`.

### Meetings & One-Shot-Ausfuehrung

OpenClaw-Agents nehmen an Meetings via One-Shot-Runner teil (`one-shot-runner.ts`):

```typescript
if (provider === "openclaw") {
  args.push("--session-id", `chat-${agent.id}-${Date.now()}`, "--message", prompt);
}
```

Jedes Meeting bekommt eine eindeutige Session-ID, um Session-Kontamination zu vermeiden.

### Authentifizierung & Lebenszyklus

OpenClaw benoetigt **keine Authentifizierung** — es laeuft lokal. Waehrend der Provider-Fallback-Logik in `lifecycle.ts` werden OpenClaw-Agents **uebersprungen** (nicht auf einen Fallback-Provider umgeleitet):

```typescript
if (prov === "copilot" || prov === "antigravity" || prov === "api" || prov === "openclaw") continue;
```

### Umgebungskonfiguration

Optionale Umgebungsvariable in `.env`:

```bash
OPENCLAW_CONFIG="/path/to/openclaw.json"  # Standard-Konfigurationspfad ueberschreiben
```

Setup-Skripte (`scripts/openclaw-setup.sh`, `scripts/openclaw-setup.ps1`) erkennen und konfigurieren OpenClaw automatisch.

### Wichtige Quelldateien

| Mechanismus | Datei |
|-------------|-------|
| CLI-Argument-Builder | `server/modules/workflow/core/cli-tools.ts` |
| Spawn-Logik (--message, stdin-Skip) | `server/modules/workflow/agents/cli-runtime.ts` |
| One-Shot-/Meeting-Ausfuehrung | `server/modules/workflow/core/one-shot-runner.ts` |
| Agent-CRUD + Profil-Validierung | `server/modules/routes/core/agents/crud.ts` |
| Agent-Spawn-Endpunkt | `server/modules/routes/core/agents/spawn.ts` |
| DB-Schema (cli_profile-Spalte) | `server/modules/bootstrap/schema/base-schema.ts` |
| Frontend-Profil-Eingabe | `src/components/agent-detail/CliEditorInline.tsx` |
| Frontend-State-Management | `src/components/agent-detail/useAgentDetailState.ts` |
| Agent-Erstellungsformular | `src/components/agent-manager/AgentFormModal.tsx` |
| Provider-Konstanten & Labels | `src/components/agent-detail/constants.ts` |
| Setup-Skripte | `scripts/openclaw-setup.sh`, `scripts/openclaw-setup.ps1` |

---

## Anhang: Wichtige Quelldateien

| Mechanismus | Datei |
|-------------|-------|
| Pack-Definitionen | `server/modules/workflow/packs/definitions.ts` |
| Ausfuehrungs-Guidance (alle Packs) | `server/modules/workflow/packs/execution-guidance.ts` |
| Video-Phasen-Seeding & -Fortschritt | `server/modules/workflow/packs/video-pipeline-phases.ts` |
| Video-Artefakt-Verbrueckung | `server/modules/workflow/packs/video-pipeline-artifact-bridge.ts` |
| Research-Phasen-Seeding & -Fortschritt | `server/modules/workflow/packs/research-pipeline-phases.ts` |
| Research-Artefakt-Verbrueckung | `server/modules/workflow/packs/research-artifact-bridge.ts` |
| Design-Artefakt-Sync | `server/modules/workflow/packs/design-asset.ts` |
| Task-Ausfuehrungs-Einstiegspunkt | `server/modules/routes/core/tasks/execution-run.ts` |
| Agent-Auto-Zuweisung | `server/modules/routes/core/tasks/execution-run-auto-assign.ts` |
| Run-Complete-Handler-Kette | `server/modules/workflow/orchestration/run-complete-handler.ts` |
| Video-Phasen-Fortschritt | `server/modules/workflow/orchestration/run-complete-video.ts` |
| Research-Phasen-Fortschritt | `server/modules/workflow/orchestration/run-complete-research.ts` |
| Abteilungs-Pipeline-Fortschritt | `server/modules/workflow/orchestration/run-complete-dept-pipeline.ts` |
| Meeting-Orchestrator | `server/modules/workflow/orchestration/meetings.ts` |
| Review-Konsens | `server/modules/workflow/orchestration/meetings/review-consensus.ts` |
| Teamleiter-Auswahl | `server/modules/workflow/orchestration/meetings/leader-selection.ts` |
| Meeting-Praesenz (CEO-Buero) | `server/modules/workflow/orchestration/meetings/presence.ts` |
| Meeting-Protokolle | `server/modules/workflow/orchestration/meetings/minutes.ts` |
| Office-Pack-Konfiguration (Namenspools) | `src/app/office-workflow-pack.ts` |
| CLI-Agent-Start | `server/modules/workflow/agents/cli-runtime.ts` |
| Subtask-Seeding | `server/modules/workflow/agents/subtask-seeding.ts` |
| Meeting-Prompt-Builder | `server/modules/workflow/core/meeting-prompt-tools.ts` |
