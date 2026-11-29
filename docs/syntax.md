# Maera Syntax Reference

A Maera dashboard is a declarative YAML document saved with the `.maera` extension (for example `pages/index.maera`). **One file defines one dashboard.** This reference documents every key accepted by the compiler in `@maera-js/core`, the file-based routing conventions in `@maera-js/cli`, and the client runtime behavior in `@maera-js/ui` and `@maera-js/router` (v0.5.4).

- [Project Structure, Routing, & Build](#project-structure-routing--build)
- [Top-Level Structure](#top-level-structure)
- [App Configuration (`app`)](#app-configuration-app)
- [Data Sources (`sources`)](#data-sources-sources)
- [Widgets & 12-Column Grid (`widgets`)](#widgets--12-column-grid-widgets)
- [Conditions (`state` and `steps`)](#conditions-state-and-steps)
- [CLI Reference](#cli-reference)
- [Editor Integration (JSON Schema)](#editor-integration-json-schema)
- [Complete Examples](#complete-examples)

---

## Project Structure, Routing, & Build

By default, `maera dev` and `maera build` scan the `pages/` directory using **file-based routing** (single-file overrides remain supported via `maera dev <file.maera>` and `maera build <file.maera>`).

### Route mapping

| Source File in `pages/` | Dev Server URL (`maera dev`) | Build Output (`public/`) |
| :--- | :--- | :--- |
| `pages/index.maera` | `/` | `public/index.html` |
| `pages/sensors.maera` | `/sensors` | `public/sensors.html` |
| `pages/floor-1/hvac.maera` | `/floor-1/hvac` | `public/floor-1/hvac.html` |
| `pages/about.html` | `/about` | `public/about.html` (*pass-through*) |
| `pages/404.html` | HTTP `404` response | `public/404.html` |

### Modular build output (`public/`)

Running `maera build` compiles all valid pages into lightweight HTML files that share static runtime assets under `public/src/`:

```text
public/
├── index.html              # Page container (#maera-root) + compiled AST (<script id="__MAERA_DATA__">)
├── sensors.html
├── 404.html
└── src/
    ├── maera.css           # Shared theme & layout stylesheet from @maera-js/ui
    └── maera.js            # Shared IIFE runtime (@maera-js/core + @maera-js/ui + @maera-js/router)
```

Relative paths to `./src/maera.css` and `./src/maera.js` are automatically adjusted based on route directory depth (for example `../src/maera.css` for `public/floor-1/hvac.html`).

### SPA navigation and shared source pool

`@maera-js/router` intercepts internal `<a href="...">` clicks and browser `popstate` (Back/Forward) events to fetch target HTML, update `document.title` and the dashboard `<header>`, and swap the AST inside `#maera-root` without a full page reload:

- **Shared source pool:** data sources with identical configurations across pages stay connected across route transitions; sources unused on the target page are stopped automatically.
- **Static and 404 fallbacks:** custom static `.html` pages and `404.html` responses render without requiring `__MAERA_DATA__`. When opened over `file://`, client-side `pushState` interception is disabled so standard browser navigation works offline.

### Fail-safe rules and static HTML validation

- **Missing or empty `pages/` directory:** the CLI exits with a message suggesting `npx maera init`.
- **`.maera` files outside `pages/`:** ignored from routing with a non-blocking `warning[MAERA_OUTSIDE_PAGES]` (monitored live during `maera dev`).
- **Static inspection on `pages/**/*.html`:**
  - **Errors (block `maera build`):** route collisions (`foo.maera` alongside `foo.html`), local asset references outside `/src/maera.{css,js}`, `<script type="module">` containing bare `import ... from '...'` specifiers, or server-side template tags (`<?php`, `<%`).
  - **Warnings (non-blocking):** raw source files inside `pages/` (`.js`, `.ts`, `.jsx`, `.tsx`, `.vue`, `.css`) and external CDN URLs (`https://...`, reported as `CDN_EXTERNAL_DEPENDENCY`).

---

## Top-Level Structure

Every `.maera` file is a YAML document containing up to three top-level keys. Unknown keys at any level are rejected with exact line numbers and typo suggestions (`UNKNOWN_KEY`).

| Key | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `app` | `object` | Yes | Dashboard title and color theme. |
| `sources` | `object` | No | Named telemetry and control data sources. Optional for static dashboards. |
| `widgets` | `array` | Yes | Ordered list of visualization and control widgets placed on the 12-column grid. |

---

## App Configuration (`app`)

Configures global dashboard metadata and styling. Maera uses a fixed **12-column grid** (`columns` is not configurable).

| Property | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `title` | `string` | Yes | Primary title displayed in the dashboard `<header>` and `document.title`. |
| `theme` | `"light" \| "dark"` | No | Built-in color scheme (customizable via `--m-*` CSS custom properties). |

```yaml
app:
  title: Server Room Overview
  theme: dark

widgets:
  - type: text
    title: System Notice
    content: All monitoring nodes are online.
    cols: 12
    rows: 1
```

---

## Data Sources (`sources`)

Each key under `sources:` defines a named data source referenced by widgets via `<source_name>.<property>` (or `<source_name>.value` for scalar values).

### `mock`

Generates simulated numeric telemetry for local development and layout prototyping.

| Property | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `type` | `"mock"` | Yes | Selects the built-in mock generator. |
| `interval` | `number` | No | Update interval in milliseconds. |
| `min` | `number` | No | Minimum generated value. |
| `max` | `number` | No | Maximum generated value. |
| `unit` | `string` | No | Default unit metadata for the simulated stream. |

```yaml
app:
  title: Mock Telemetry Demo
  theme: light

sources:
  room_temp:
    type: mock
    interval: 1000
    min: 20
    max: 32
    unit: "°C"

widgets:
  - type: stat
    title: Room Temperature
    bind: room_temp.value
    unit: "°C"
    cols: 6
    rows: 1
```

### `rest`

Polls a JSON HTTP endpoint via `GET` and supports two-way writes for `switch` and `slider` controls.

| Property | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `type` | `"rest"` | Yes | Selects the HTTP REST source runner. |
| `url` | `string` | Yes | Endpoint URL polled via `GET`. |
| `interval` | `number` | No | Polling interval in milliseconds. |
| `path` | `string` | No | Dot-separated path to extract a nested object or value from the JSON response. |
| `headers` | `object` | No | Key-value map of custom HTTP headers sent with requests. |
| `write_url` | `string` | No | Target URL for control widget writes (falls back to `url` if omitted). |
| `write_method` | `string` | No | HTTP method for writes (`POST`, `PUT`, `PATCH`; defaults to `POST`). |

Write payload mapping is automatic: when a control widget binds to a specific property name other than `.value` (for example `bind: cpu_ctrl.target` or `bind: metrics_stream.paused`), the REST runner sends `{ "<property>": <value> }`. When bound to `.value`, it sends `{ "path": "value", "value": <value> }`.

```yaml
app:
  title: REST Control Integration
  theme: dark

sources:
  cpu_ctrl:
    type: rest
    url: http://localhost:8080/api/state
    write_url: http://localhost:8080/api/metrics/cpu
    write_method: PATCH
    interval: 2000
    path: metrics.cpu

widgets:
  - type: slider
    title: CPU Target (%)
    bind: cpu_ctrl.target
    min: 0
    max: 100
    step: 5
    cols: 6
    rows: 1
```

### `websocket`

Opens a persistent WebSocket connection with automatic exponential-backoff reconnection and bidirectional JSON writes (`{"path": "...", "value": ...}`).

| Property | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `type` | `"websocket"` | Yes | Selects the WebSocket source runner. |
| `url` | `string` | Yes | WebSocket endpoint URL (`ws://` or `wss://`). |
| `path` | `string` | No | Dot-separated path to extract nested JSON fields from incoming messages. |

```yaml
app:
  title: WebSocket Telemetry
  theme: dark

sources:
  gateway_ws:
    type: websocket
    url: ws://localhost:8080/ws/telemetry
    path: data

widgets:
  - type: chart
    title: Power Draw (W)
    bind: gateway_ws.power
    cols: 12
    rows: 2
```

### `mqtt`

Subscribes to an MQTT 3.1.1 broker over WebSocket (`ws://` or `wss://`) with automatic reconnection and QoS 0 publishing for control widgets.

| Property | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `type` | `"mqtt"` | Yes | Selects the MQTT-over-WebSocket source runner. |
| `url` | `string` | Yes | Broker WebSocket URL (`ws://` or `wss://`). |
| `topic` | `string` | Yes | Non-empty MQTT topic subscribed for incoming messages. |
| `write_topic` | `string` | No | MQTT topic used when publishing control writes (falls back to `topic`). |
| `path` | `string` | No | Dot-separated path to extract nested JSON fields from message payloads. |

```yaml
app:
  title: Factory Line MQTT
  theme: dark

sources:
  line1_mqtt:
    type: mqtt
    url: wss://broker.example.com:8083/mqtt
    topic: factory/line1/telemetry
    write_topic: factory/line1/command
    path: payload

widgets:
  - type: gauge
    title: Line Pressure
    bind: line1_mqtt.pressure
    min: 0
    max: 100
    unit: bar
    cols: 6
    rows: 2
```

---

## Widgets & 12-Column Grid (`widgets`)

Widgets are placed inside a fixed **12-column CSS Grid** (`grid-auto-flow: dense`) with fluid `@container` responsiveness:

- Wide containers (`>= 960px`): full 12-column grid honoring each widget's `cols` (`1..12`) and `rows` (`1..6`, default `1`, row unit `minmax(var(--m-row-height, 110px), auto)`).
- Medium containers (`600px–959px`): widgets with `cols <= 3` expand to 6 columns (2 per row), and widgets with `cols >= 7` expand to full width (12 columns).
- Narrow containers (`< 600px`): all widgets stack at full width (`1 / -1`) with auto row height.

### Common widget properties

| Property | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `type` | `string` | Yes | One of `stat`, `gauge`, `chart`, `status`, `text`, `switch`, or `slider`. |
| `title` | `string` | Yes | Card header title. |
| `cols` | `number` | No | Horizontal column span (`1..12`, replaces legacy `span`). |
| `rows` | `number` | No | Vertical row span (`1..6`, default `1`). |
| `state` | `object` | No | Single-threshold condition block. Cannot be combined with `steps`. |
| `steps` | `array` | No | Multi-threshold condition list. Cannot be combined with `state`. |

### Widget types

| Type | `bind` | Type-Specific Properties | Behavior & Adaptive Sizing |
| :--- | :--- | :--- | :--- |
| `stat` | Required | `unit` (`string`) | Displays primary metric value and active condition caption. |
| `gauge` | Required | `min` (`number`), `max` (`number`), `unit` (`string`) | Radial arc gauge; compact mini-gauge at `rows: 1`, full-scale gauge at `rows >= 2`. |
| `chart` | Required | `min` (`number`), `max` (`number`), `points` (`number`) | Real-time SVG line chart from store history; sparkline at `rows: 1`, full chart at `rows >= 2`. Line/area color adapts to active condition status. |
| `status` | Required | — | Operational status card with indicator dot and label. |
| `text` | Optional | `content` (`string`) | Displays static text, `{{value}}` interpolation when paired with `bind`, raw `bind` text when `content` is omitted, and internal SPA links `[Label](/route)`. At least one of `content` or `bind` is required. |
| `switch` | Required | `label` (`string`) | Two-way boolean toggle with pending confirmation indicator and automatic revert on write error. |
| `slider` | Required | `min` (`number`), `max` (`number`), `step` (`number`, `> 0`) | Two-way numeric range slider (`min < max`) with pending confirmation indicator. |

---

## Conditions (`state` and `steps`)

Both `state` and `steps` are supported on **all 7 widget types**, but **cannot be used together** on the same widget. Each matching branch applies `text` (caption) and `status` (`"ok" | "info" | "warning" | "danger"`) via the card's `data-status` attribute.

### Single threshold (`state`)

- `threshold` accepts `number`, `string`, or `boolean`.
- **Numeric `threshold`:** Supports `above`, `below`, and `equal` branches (`{ text, status }`). If `equal` is omitted, values strictly equal to `threshold` evaluate as `above`.
- **String or Boolean `threshold`:** Supports `equal` (`value === threshold`). Using `above` or `below` with a non-numeric `threshold` is rejected by the compiler (`INVALID_TYPE`).

```yaml
app:
  title: State Condition Examples
  theme: dark

sources:
  node:
    type: mock

widgets:
  - type: stat
    title: Enclosure Temperature
    bind: node.temperature
    unit: "°C"
    cols: 6
    rows: 1
    state:
      threshold: 35
      above:
        text: Overheating
        status: danger
      below:
        text: Normal
        status: ok

  - type: status
    title: Uplink Connection
    bind: node.connected
    cols: 6
    rows: 1
    state:
      threshold: true
      equal:
        text: Online
        status: ok
```

### Multi-level thresholds (`steps`)

- Each entry defines `at` (`number`, `string`, or `boolean`), `text`, and `status`.
- At most one entry without `at` serves as the **fallback** when no `at` rule matches.
- **Numeric `at`:** Inclusive comparison (`value >= at`), evaluated from highest `at` to lowest regardless of declaration order.
- **String or Boolean `at`:** Exact match (`value === at`). Mixing numeric and non-numeric `at` values within the same `steps` array is rejected by the compiler.

```yaml
app:
  title: Steps Condition Examples
  theme: dark

sources:
  turbine:
    type: mock

widgets:
  - type: gauge
    title: Bearing Temperature
    bind: turbine.bearing_temp
    min: 0
    max: 120
    unit: "°C"
    cols: 6
    rows: 2
    steps:
      - at: 90
        text: Critical
        status: danger
      - at: 70
        text: Elevated
        status: warning
      - text: Normal
        status: ok

  - type: status
    title: Controller State
    bind: turbine.mode
    cols: 6
    rows: 2
    steps:
      - at: "fault"
        text: Fault Detected
        status: danger
      - at: "maintenance"
        text: Maintenance Mode
        status: warning
      - at: "running"
        text: Running
        status: ok
      - text: Standby
        status: info
```

---

## CLI Reference

```bash
# Scaffold pages/ and a minimal starter pages/index.maera
npx maera init

# Overwrite an existing pages/index.maera
npx maera init --force

# Generate a theme-aware static pages/404.html template
npx maera add 404

# Start the local dev server on pages/ (default http://127.0.0.1:3000)
npx maera dev

# Start the dev server in single-file override mode
npx maera dev examples/index.maera

# Validate and build modular static output into public/
npx maera build

# Export the official JSON Schema for editor autocomplete and validation
npx maera schema -o maera.schema.json
```

---

## Editor Integration (JSON Schema)

Generate `maera.schema.json` with `npx maera schema -o maera.schema.json` and associate `*.maera` files with YAML in `.vscode/settings.json` (requires the Red Hat YAML extension):

```json
{
  "files.associations": {
    "*.maera": "yaml"
  },
  "yaml.schemas": {
    "./maera.schema.json": "*.maera"
  }
}
```

---

## Complete Examples

### Multi-source IoT operations dashboard (`pages/index.maera`)

```yaml
app:
  title: Smart Greenhouse Operations
  theme: dark

sources:
  climate:
    type: mock
    interval: 1000
    min: 18
    max: 36
    unit: "°C"

  irrigation:
    type: rest
    url: http://localhost:8080/api/irrigation
    write_url: http://localhost:8080/api/irrigation
    write_method: PATCH
    interval: 2000

widgets:
  - type: gauge
    title: Air Temperature
    bind: climate.value
    min: 15
    max: 40
    unit: "°C"
    cols: 4
    rows: 2
    steps:
      - at: 32
        text: High Heat
        status: danger
      - at: 28
        text: Warm
        status: warning
      - text: Optimal
        status: ok

  - type: chart
    title: Temperature History
    bind: climate.value
    min: 15
    max: 40
    points: 30
    cols: 8
    rows: 2
    state:
      threshold: 32
      above:
        text: Threshold Exceeded
        status: danger
      below:
        text: Stable
        status: ok

  - type: switch
    title: Main Valve
    label: Enable Irrigation
    bind: irrigation.active
    cols: 4
    rows: 1
    state:
      threshold: true
      equal:
        text: Irrigating
        status: info

  - type: slider
    title: Target Flow Rate (%)
    bind: irrigation.flow_target
    min: 0
    max: 100
    step: 5
    cols: 4
    rows: 1

  - type: text
    title: Zone Navigation
    content: "Inspect individual sensors on [Zone Sensors](/sensors)."
    cols: 4
    rows: 1
```