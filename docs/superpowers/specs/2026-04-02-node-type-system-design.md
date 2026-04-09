# Node-Type-System Design

**Datum:** 2026-04-02
**Status:** Approved
**Scope:** Baustein 1 von 5 — Grundlage für Built-in Nodes, Graph Editor, Feedback Loop, System-Dokumentation

---

## Kontext & Motivation

### Das aktuelle Problem

OctoOffice hat aktuell zwei parallele Subtask-Systeme die sich nicht berühren:

1. **`[pipeline:*]` Subtasks** — Pack-Phasen aus pack.yaml, ausgeführt via `graphRunner.seedSubtasks()`. Wird **nur** vom Dashboard-Flow genutzt (wenn User manuell "Run" klickt).

2. **`[Plan Item]` / `[Collaboration]` Subtasks** — Aus Meeting-Notizen generiert via `seedApprovedPlanSubtasks()`. Wird vom `$`-Directive-Flow genutzt. Ignoriert die Pack-Phasen komplett.

Außerdem gibt es orchestrierte Logik (Planning Meetings, Cross-Department Collaboration) die hardcoded in der Directive-Chain verdrahtet ist — nicht wiederverwendbar, nicht konfigurierbar, nicht dokumentiert.

### Die Lösung

Ein **Node-Type-System** das Orchestrierungs- und Compute-Logik als wiederverwendbare, austauschbare Bausteine kapselt. Die Meeting- und Cross-Dept-Logik wird als Built-in Node Types implementiert und kann damit in jedem Pack-Workflow genutzt werden.

Der Pack-DAG bleibt das einzige Ausführungssystem. Die Entry Points (Dashboard, $-Directive, Direct Chat, CEO Orchestrator) bleiben vollständig unverändert. Neu erstellte Packs können ab sofort Node Types in ihren Phasen nutzen — das ist alles.

### Was NICHT geändert wird

- Entry Points (Telegram, $-Directive, Direct Chat, CEO Orchestrator) — bleiben wie sie sind
- Das bestehende `capability_mode: server` Pattern — bleibt als Legacy-Weg erhalten
- Die Connector-Architektur — bleibt unverändert, Connectors werden intern von Node Types genutzt
- MCP-Server-Integration — MCP bleibt Agent-Equipment, keine Nodes

---

## Überblick: 5 Bausteine

Diese Spec behandelt **Baustein 1**. Alle 5 Bausteine zusammen bilden das überarbeitete Workflow-System:

| # | Baustein | Abhängig von |
|---|----------|-------------|
| 1 | **Node-Type-System** (diese Spec) | — |
| 2 | Built-in Nodes (Meeting, Cross-Dept, ComfyUI, Web Search) | Baustein 1 |
| 3 | Graph Editor (Palette + Property Panel für Node Types) | Baustein 1+2 |
| 4 | Feedback Loop (Telegram konfigurierbar, Dashboard-Verbesserungen) | Baustein 1 |
| 5 | System-Dokumentation (exakte Flows, alle Prompts, Entry Points) | Baustein 1–4 |

---

## Architektur

### Verzeichnisstruktur

```
server/
└── node-types/
    ├── node-type-interface.ts      # NodeTypeDefinition + zugehörige Typen
    ├── node-type-registry.ts       # NodeTypeRegistry (Singleton)
    ├── node-type-loader.ts         # Scannt built-in/ und community/ beim Start
    ├── built-in/
    │   ├── planning-meeting/
    │   │   └── index.ts            # Planning Meeting Node Type
    │   ├── cross-dept/
    │   │   └── index.ts            # Cross-Department Handoff Node Type
    │   ├── comfyui-generate/
    │   │   └── index.ts            # Wrappt bestehenden ComfyUI-Connector
    │   └── web-search/
    │       └── index.ts            # Wrappt bestehenden Web-Search-Connector
    └── community/
        └── <key>/
            └── index.ts            # Community Node Types (override built-in per key)
```

**Prinzip:** Gleich wie bei Packs — `community/` überschreibt `built-in/` per key. Server-Restart lädt neu. Kein Eingriff in bestehenden Code nötig.

### Einbettung ins Gesamtsystem

```
pack.yaml (Phasen-DAG)
    ↓
graph-runner.ts (Ausführung)
    ↓ phase hat node_type?
    ├── Ja  → NodeTypeRegistry.get(key) → NodeTypeDefinition.execute()
    └── Nein → Agent spawnen (wie bisher)

NodeTypeRegistry
    ├── Built-in Node Types (planning-meeting, cross-dept, comfyui-generate, ...)
    └── Community Node Types (überschreiben built-in per key)

ConnectorRegistry (unverändert)
    └── Wird intern von Connector-basierten Node Types genutzt
```

---

## Interface-Definition

### `NodeTypeDefinition`

Das ist das Interface das jeder Node Type implementiert — Community-Entwickler exportieren genau dieses Objekt:

```typescript
// server/node-types/node-type-interface.ts

export interface NodeTypeDefinition {
  /**
   * Eindeutiger Schlüssel für diesen Node Type.
   * Wird in pack.yaml als `node_type: <key>` referenziert.
   * Format: snake_case, z.B. "planning_meeting", "comfyui_generate"
   */
  key: string;

  /**
   * Anzeige-Metadaten für Editor und Dokumentation.
   */
  meta: {
    /** Anzeigename im Editor (z.B. "Planning Meeting") */
    label: string;

    /** Kurze Beschreibung wofür dieser Node Type gedacht ist */
    description: string;

    /** Emoji oder Pfad zu einer SVG-Datei */
    icon: string;

    /** Hex-Farbe für die Node-Darstellung im Graph Editor */
    color: string;

    /**
     * Kategorie bestimmt die Gruppierung in der Node-Palette.
     * - "collaboration": Orchestrierungs-Nodes (Meetings, Handoffs)
     * - "connector": Anbindungen an externe Dienste (ComfyUI, APIs)
     * - "control": Steuerungslogik (Gates, Conditions, Fan-Out)
     * - "custom": Alles andere (Community Nodes)
     */
    category: "collaboration" | "connector" | "control" | "custom";

    /** Optionaler Link zur ausführlichen Dokumentationsseite */
    docsUrl?: string;
  };

  /**
   * Schema der Konfigurationsfelder die in pack.yaml unter `node_config`
   * gesetzt werden können. Diese Felder erscheinen im Property Panel
   * des Graph Editors mit Labels und Beschreibungen.
   */
  configSchema: NodeConfigField[];

  /**
   * Schema der Eingaben die dieser Node aus anderen Phasen oder
   * dem Pack-Input empfängt.
   */
  inputs: NodePortSchema[];

  /**
   * Schema der Ausgaben die dieser Node an nachfolgende Phasen weitergibt.
   */
  outputs: NodePortSchema[];

  /**
   * Die eigentliche Ausführungslogik.
   * Wird vom Graph-Runner aufgerufen wenn die Phase an der Reihe ist.
   */
  execute(context: NodeExecuteContext): Promise<NodeExecuteResult>;

  /**
   * Optional: Text der in den Agent-Prompt injiziert wird.
   * Nur relevant für "hybrid"-Nodes wo ein Agent mit Node-Unterstützung arbeitet.
   */
  getAgentGuidance?(context: NodeExecuteContext, lang: string): string;

  /**
   * Optional: Prüft ob die Verbindung zum externen Dienst funktioniert.
   * Nur relevant für Connector-basierte Nodes.
   */
  testConnection?(config: Record<string, unknown>): Promise<{
    ok: boolean;
    message: string;
  }>;
}
```

### `NodeConfigField`

Jedes Konfigurationsfeld das in `node_config` im pack.yaml gesetzt werden kann:

```typescript
export interface NodeConfigField {
  /** Schlüssel wie er in node_config steht (snake_case) */
  key: string;

  /** Datentyp des Feldes */
  type: "string" | "number" | "boolean" | "select";

  /** Lesbarer Name im Editor (z.B. "Maximale Meeting-Runden") */
  label: string;

  /**
   * Erklärt dem Benutzer was dieses Feld bewirkt.
   * Wird im Editor direkt unter dem Label angezeigt.
   * Beispiel: "Wie viele Diskussionsrunden das Planning Meeting durchläuft (empfohlen: 3–5)"
   */
  description: string;

  /** Standardwert wenn nicht in node_config angegeben */
  default?: string | number | boolean;

  /** Nur für type: "select" — die verfügbaren Optionen */
  options?: Array<{ value: string; label: string }>;

  /** Nur für type: "number" */
  min?: number;
  max?: number;

  /** Ob das Feld ausgefüllt sein muss */
  required?: boolean;
}
```

### `NodePortSchema`

Beschreibt einen Input oder Output eines Nodes:

```typescript
export interface NodePortSchema {
  /** Interner Name des Ports (wird in `from:` Referenzen genutzt) */
  name: string;

  /**
   * Datentyp — bestimmt die Farbe der Verbindungslinie im Editor:
   * string/number/boolean → grau, json → lila, markdown → cyan,
   * image → grün, video → amber, audio → pink, document → blau
   */
  type: "string" | "number" | "boolean" | "markdown" | "json" | "image" | "video" | "audio" | "document";

  /** Lesbarer Name im Editor (z.B. "Planungsergebnis") */
  label: string;

  /** Ob dieser Port für die Ausführung zwingend benötigt wird */
  required: boolean;

  /** Beschreibung was dieser Port enthält oder erwartet */
  description?: string;
}
```

### `NodeExecuteContext`

Der Kontext der bei der Ausführung übergeben wird:

```typescript
export interface NodeExecuteContext {
  /** ID der übergeordneten Task */
  taskId: string;

  /** ID der aktuellen Phase */
  phaseId: string;

  /**
   * Aufgelöste Eingabewerte — Keys entsprechen den `name` Feldern
   * aus dem `inputs` Schema. Werte wurden bereits aus den
   * `from:` Referenzen der vorherigen Phasen geladen.
   */
  inputs: Record<string, unknown>;

  /**
   * Statische Konfigurationswerte aus `node_config` in pack.yaml.
   * Keys entsprechen den `key` Feldern aus `configSchema`.
   * Fehlende Felder enthalten den `default` Wert aus dem Schema.
   */
  config: Record<string, unknown>;

  /** Datenbankzugriff für Task-/Subtask-Operationen */
  db: Database;

  /** WebSocket-Broadcast für Echtzeit-Updates ans Frontend */
  broadcast: BroadcastFn;

  /** Sprache des Users (en/de/ko/ja/zh) für mehrsprachige Outputs */
  lang: string;
}
```

### `NodeExecuteResult`

```typescript
export interface NodeExecuteResult {
  /**
   * - "success": Phase abgeschlossen, nächste Phase wird entsperrt
   * - "error": Phase fehlgeschlagen, Task wird gestoppt
   * - "awaiting_approval": Phase pausiert und wartet auf User-Freigabe
   *   (entspricht gate: "user_approval" im bestehenden System)
   */
  status: "success" | "error" | "awaiting_approval";

  /**
   * Ausgabewerte — Keys entsprechen den `name` Feldern aus dem `outputs` Schema.
   * Diese Werte werden als Artifacts gespeichert und stehen nachfolgenden
   * Phasen via `from:` Referenzen zur Verfügung.
   */
  outputs: Record<string, unknown>;

  /** Kurze Beschreibung was passiert ist — erscheint im Task-Log */
  summary?: string;

  /** Fehlermeldung bei status: "error" */
  error?: string;
}
```

---

## Registry & Laden

### NodeTypeRegistry

```typescript
// server/node-types/node-type-registry.ts

export class NodeTypeRegistry {
  private types = new Map<string, NodeTypeDefinition>();

  /** Registriert einen Node Type. Community überschreibt built-in per key. */
  register(def: NodeTypeDefinition): void {
    this.types.set(def.key, def);
  }

  /** Gibt einen Node Type zurück, undefined wenn nicht gefunden. */
  get(key: string): NodeTypeDefinition | undefined {
    return this.types.get(key);
  }

  /** Alle registrierten Node Types (für API + Editor-Palette). */
  list(): NodeTypeDefinition[] {
    return Array.from(this.types.values());
  }
}

export const nodeTypeRegistry = new NodeTypeRegistry();
```

### Node Type Loader

Beim Server-Start werden `built-in/` und `community/` gescannt. Community überschreibt built-in per key — genau wie beim Pack-System:

```typescript
// server/node-types/node-type-loader.ts

export async function loadNodeTypes(): Promise<NodeTypeRegistry> {
  const registry = new NodeTypeRegistry();

  // 1. Built-in Node Types laden
  for (const dir of await scanDirectory("server/node-types/built-in")) {
    const def = (await import(path.join(dir, "index.ts"))).default;
    registry.register(def);
  }

  // 2. Community Node Types laden (überschreiben built-in per key)
  for (const dir of await scanDirectory("server/node-types/community")) {
    const def = (await import(path.join(dir, "index.ts"))).default;
    registry.register(def); // überschreibt falls key bereits existiert
  }

  return registry;
}
```

**Server-Start** (`server-main.ts`):
```typescript
const nodeTypeRegistry = await loadNodeTypes();
// wird als Dependency an GraphRunner und API-Routes übergeben
```

---

## Pack YAML Erweiterung

Das bestehende Pack-Schema (`pack-schema.ts`) erhält zwei neue optionale Felder pro Phase:

```yaml
phases:
  # Neuer Node-Type-Stil:
  - id: planning
    node_type: planning_meeting          # Referenziert NodeTypeDefinition.key
    node_config:                         # Statische Config-Werte (aus configSchema)
      max_rounds: 4
      require_approval: true
    inputs:
      - name: task_context
        from: input.description
    outputs:
      - name: plan_items
        type: json
        path: planning/plan.json

  # Bestehender Agent-Stil (unverändert):
  - id: development
    department: development
    guidance: guidance/development.en.md
    inputs:
      - name: plan
        from: planning.plan_items

  # Bestehender Connector-Stil via capability_mode (weiterhin unterstützt):
  - id: generate_image
    capability: text2img
    capability_mode: server
```

**Rückwärtskompatibilität:** Phasen ohne `node_type` funktionieren exakt wie bisher. Keine bestehenden Packs müssen geändert werden.

---

## Graph-Runner Integration

Minimale Änderung am `graph-runner.ts` — eine zusätzliche Verzweigung beim Phase-Dispatch:

```typescript
// graph-runner.ts — beim Ausführen einer Phase:

async function executePhase(phase: Phase, context: PhaseContext) {
  // Neuer Pfad: Node Type
  if (phase.node_type) {
    const nodeDef = nodeTypeRegistry.get(phase.node_type);
    if (!nodeDef) {
      throw new Error(
        `Node Type "${phase.node_type}" nicht gefunden. ` +
        `Verfügbare Typen: ${nodeTypeRegistry.list().map(n => n.key).join(", ")}`
      );
    }
    const result = await nodeDef.execute(buildNodeExecuteContext(phase, context));
    await onPhaseComplete(context.taskId, phase.id, result.outputs);
    return;
  }

  // Bestehender Pfad: capability_mode: server (Connector)
  if (phase.capability_mode === "server") {
    return executeConnectorPhase(phase, context); // unverändert
  }

  // Bestehender Pfad: Agent spawnen
  return spawnAgentForPhase(phase, context); // unverändert
}
```

---

## API Endpoint

Neuer Endpoint damit der Graph Editor die verfügbaren Node Types laden kann:

```
GET /api/ops/node-types
```

Response:
```json
[
  {
    "key": "planning_meeting",
    "meta": {
      "label": "Planning Meeting",
      "description": "Lässt Team-Leader den Aufgabenplan diskutieren und verfeinern",
      "icon": "🗣️",
      "color": "#a78bfa",
      "category": "collaboration"
    },
    "configSchema": [
      {
        "key": "max_rounds",
        "type": "number",
        "label": "Maximale Meeting-Runden",
        "description": "Wie viele Diskussionsrunden durchlaufen werden (empfohlen: 3–5)",
        "default": 4,
        "min": 1,
        "max": 10
      }
    ],
    "inputs": [...],
    "outputs": [...]
  }
]
```

---

## Beispiel: Community Node Type

So sieht ein vollständiger Community Node Type aus — das ist alles was ein Entwickler schreiben muss:

```typescript
// server/node-types/community/send-report/index.ts

import type { NodeTypeDefinition } from "../../node-type-interface";

const SendReportNode: NodeTypeDefinition = {
  key: "send_report",

  meta: {
    label: "Abschlussbericht senden",
    description: "Fasst die Ergebnisse aller vorherigen Phasen zusammen und sendet " +
                 "einen Bericht an den konfigurierten Kanal (Telegram, Dashboard, Slack).",
    icon: "📋",
    color: "#22d3ee",
    category: "custom",
  },

  configSchema: [
    {
      key: "channel",
      type: "select",
      label: "Zielkanal",
      description: "Wo der Abschlussbericht zugestellt werden soll",
      options: [
        { value: "dashboard", label: "Nur Dashboard" },
        { value: "telegram", label: "Telegram" },
        { value: "both", label: "Dashboard + Telegram" },
      ],
      default: "dashboard",
      required: true,
    },
    {
      key: "include_artifacts",
      type: "boolean",
      label: "Dateien anhängen",
      description: "Ob generierte Dateien (Bilder, Dokumente) im Bericht verlinkt werden",
      default: true,
    },
  ],

  inputs: [
    {
      name: "summary",
      type: "markdown",
      label: "Zusammenfassung",
      required: true,
      description: "Der Bericht-Text der gesendet wird",
    },
  ],

  outputs: [
    {
      name: "sent",
      type: "boolean",
      label: "Gesendet",
      required: true,
      description: "True wenn der Bericht erfolgreich zugestellt wurde",
    },
  ],

  async execute(ctx) {
    const summary = ctx.inputs.summary as string;
    const channel = ctx.config.channel as string;

    // ... Versand-Logik

    return {
      status: "success",
      outputs: { sent: true },
      summary: `Bericht via ${channel} gesendet`,
    };
  },
};

export default SendReportNode;
```

**Fertig.** Datei ablegen, Server neustarten, Node erscheint in der Palette.

---

## Dokumentations-Anforderungen (Baustein 5)

Jeder Node Type braucht eine Doku-Seite unter `docs/node-types/<key>.md` mit:

1. **Was macht dieser Node** — Ein-Satz-Erklärung
2. **Wann benutze ich ihn** — Typische Anwendungsfälle
3. **Konfiguration** — Jedes `configSchema`-Feld mit Beispielwert und Erklärung
4. **Inputs & Outputs** — Was reinkommt, was rausgeht
5. **Beispiel pack.yaml** — Vollständiges Beispiel wie der Node eingebunden wird
6. **Häufige Fehler** — Was schief gehen kann und wie man es behebt

Zusätzlich braucht `docs/node-types/README.md` eine Übersicht aller verfügbaren Nodes mit Kurzbeschreibung und Link zur Detail-Seite.

---

## Abgrenzung: Node Types vs. MCP vs. Connectors

| | MCP Tools | Connectors | Node Types |
|--|-----------|-----------|------------|
| **Was ist es** | Werkzeuge für Agents | API-Wrapper für externe Dienste | Workflow-Schritte im DAG |
| **Wer entscheidet wann** | Agent selbst | Graph-Runner (capability_mode: server) | Graph-Runner (node_type) |
| **Granularität** | Fein (eine Aktion) | Mittel (ein Dienst) | Grob (ein Prozessschritt) |
| **Typische Beispiele** | Slack senden, GitHub PR, Datei lesen | ComfyUI, Web Search | Planning Meeting, Cross-Dept, QA Gate |
| **Community-Erweiterung** | MCP-Server installieren | Connector implementieren | Node Type implementieren |

**Faustregel:** Wenn es ein diskreter Schritt im Workflow ist der Inputs empfängt und Outputs produziert → Node Type. Wenn es ein Werkzeug ist das ein Agent bei seiner Arbeit benutzt → MCP Tool.

---

## Nicht in dieser Spec

Folgendes ist bewusst ausgeklammert und wird in separaten Specs behandelt:

- **Baustein 2:** Konkrete Implementierung von Planning Meeting, Cross-Dept, ComfyUI, Web Search als Node Types
- **Baustein 3:** Graph Editor Änderungen (Palette-Update, Property Panel für node_config)
- **Baustein 4:** Feedback Loop (Telegram Summary/Link konfigurierbar, Dashboard-Notifications)
- **Baustein 5:** Vollständige System-Dokumentation aller Flows und Prompts
