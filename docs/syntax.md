# Maera Syntax Reference

A Maera dashboard is a declarative YAML document saved with the `.maera` extension (for example `pages/index.maera`). **One file defines one dashboard.** This reference documents every key accepted by the compiler in `@maera-js/core`, the file-based routing conventions in `@maera-js/cli`, and the client runtime behavior in `@maera-js/ui` and `@maera-js/router` (v0.6.0).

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

sources:
  room:
    type: mock

widgets:
  - type: chart
    title: Temperature Trend
    bind: room.temperature
    cols: 12
    rows: 3
```

---

## Data Sources (`sources`)

Each key under `sources:` defines a named data source referenced by widgets via `<source_name>.<property>` (or `<source_name>.value` for scalar values).

### `mock`

Generates simulated numeric telemetry for local development and layout prototyping. `mode: random` (default) emits random values periodically; `mode: static` publishes a fixed `data` object once.

| Property | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `type` | `"mock"` | Yes | Selects the built-in mock generator. |
| `mode` | `"random" \| "static"` | No | `random` (default) or `static`. Any other value is rejected. |
| `interval` | `number` | No | Update interval in milliseconds (minimum 50). Only valid in `random` mode. |
| `min` | `number` | No | Minimum generated value (default 0). Only valid in `random` mode. |
| `max` | `number` | No | Maximum generated value (default 100). Only valid in `random` mode. |
| `unit` | `string` | No | Default unit metadata for the simulated stream. Only valid in `random` mode. |
| `data` | `object` | In `static` mode | Fixed payload published once. Must be an object; only valid in `static` mode. |

Fields cannot be mixed: `data` is rejected in `random` mode, while `interval`, `min`, `max`, and `unit` are rejected in `static` mode.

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

```yaml
app:
  title: Static Snapshot Demo
  theme: light

sources:
  snapshot:
    type: mock
    mode: static
    data:
      samples:
        - sensor: Suhu Udara
          value: 27.4
          unit: "°C"
          status: Normal

widgets:
  - type: table
    title: Ringkasan Sensor
    bind: snapshot.samples
    columns:
      - key: sensor
        label: Sensor
      - key: value
        label: Nilai
        align: right
        decimals: 1
      - key: unit
        label: Unit
      - key: status
        label: Status
    cols: 12
    rows: 3
```

### `rest`

Polls a JSON HTTP endpoint via `GET`. Write endpoints (`write_url`, `write_method`) are available to the Store write API.

| Property | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `type` | `"rest"` | Yes | Selects the HTTP REST source runner. |
| `url` | `string` | Yes | Endpoint URL polled via `GET`. |
| `interval` | `number` | No | Polling interval in milliseconds. |
| `path` | `string` | No | Dot-separated path to extract a nested object or value from the JSON response. |
| `headers` | `object` | No | Key-value map of custom HTTP headers sent with requests. |
| `write_url` | `string` | No | Target URL for Store writes (falls back to `url` if omitted). |
| `write_method` | `string` | No | HTTP method for writes (`POST`, `PUT`, `PATCH`; defaults to `POST`). |

Write payload mapping is automatic: when the Store writes to a specific property name other than `.value` (for example `cpu_ctrl.target` or `metrics_stream.paused`), the REST runner sends `{ "<property>": <value> }`. When writing to `.value`, it sends `{ "path": "value", "value": <value> }`.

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
  - type: chart
    title: CPU Load (%)
    bind: cpu_ctrl.load
    min: 0
    max: 100
    cols: 6
    rows: 3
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
    rows: 3
```

### `mqtt`

Subscribes to an MQTT 3.1.1 broker over WebSocket (`ws://` or `wss://`) with automatic reconnection and QoS 0 publishing for Store writes.

| Property | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `type` | `"mqtt"` | Yes | Selects the MQTT-over-WebSocket source runner. |
| `url` | `string` | Yes | Broker WebSocket URL (`ws://` or `wss://`). |
| `topic` | `string` | Yes | Non-empty MQTT topic subscribed for incoming messages. |
| `write_topic` | `string` | No | MQTT topic used when publishing Store writes (falls back to `topic`). |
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
  - type: chart
    title: Line Pressure
    bind: line1_mqtt.pressure
    min: 0
    max: 100
    unit: bar
    cols: 6
    rows: 3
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
| `type` | `string` | Yes | One of `stat`, `chart`, or `table`. |
| `title` | `string` | Yes | Card header title. |
| `cols` | `number` | No | Horizontal column span (`1..12`, replaces legacy `span`). Defaults to `2` for `stat` and `6` for `chart`; charts below `6` are raised to `6` with a non-blocking warning. |
| `rows` | `number` | No | Vertical row span (`1..6`, default `1`, or `3` for `chart`); charts below `3` are raised to `3` with a non-blocking warning. |
| `state` | `object` | No | Single-threshold condition block. Cannot be combined with `steps`. |
| `steps` | `array` | No | Multi-threshold condition list. Cannot be combined with `state`. |

### Widget types

| Type | `bind` | Type-Specific Properties | Behavior & Adaptive Sizing |
| :--- | :--- | :--- | :--- |
| `stat` | Required | `unit` (`string`), `decimals` (`number`), `default_value` (`string`, `number`, or `boolean`) | Displays primary metric value and active condition caption. `default_value` shows while the binding is empty (unit hidden); scalar values are stored as strings. |
| `chart` | `bind` or `series` | `min` (`number`), `max` (`number`), `points` (`number`), `decimals` (`number`), `unit` (`string`), `series` (`array`), `y_label` (`string`) | Real-time SVG line chart from store history; minimum 6 columns × 3 rows (defaults 6/3). Supports 1–2 overlay series via `series`, axes, interactive legend (>= 2 series), hover tooltip, and clickable latest-value meta. Without `min`/`max` the Y axis zooms to the active series; `min`/`max` lock the range. |
| `table` | Required | `columns` (`array`), `limit` (`number`), `empty` (`string`) | Renders an array of objects with explicit columns; defaults to 6 columns × 3 rows. `columns` is required: each item has `key` (required, `a.b` allowed), optional `label`, `align` (`left`/`right`/`center`), and `decimals` (`0..20`). `limit` is an integer `1..1000` (default `100`); `empty` defaults to `"Tidak ada data."`. `state`/`steps` are not supported. |

### Chart multi-series (`series`)

Use either `bind` for a single series or `series` for 1–2 series; combining both is rejected. Each item requires `bind` (`<source>.<path>`) and may include a non-empty `label` (defaults to the binding path). Duplicate binds, more than 2 items, and unknown keys are rejected by both compiler and JSON Schema.

- Two series share one plot as an overlay with a translucent gradient area fill per series (no stacking).
- X axis shows time (`HH:MM:SS`, first tick with date); Y axis auto-fits the active series with ticks in multiples of 5.
- Legend renders only for 2 or more series; clicking legend or meta items toggles a series. Off items stay dimmed with a strikethrough label while their latest value stays visible. Both series may be turned off: the Y axis, grid, X ticks, and tooltip are hidden while legend/meta remain visible, and turning a series on again renders the axes from the active series.
- Hover tooltip shows the timestamp and active series values only; meta below shows the latest value per series.
- The chart Y axis uses widget `min`/`max` when both are set; otherwise it uses the data range across all series (so hiding a series never rescales the axis). Ticks are multiples of 5, and toggling a series animates smoothly.
- Lines/gradient stops use `--m-chart-series-1` / `--m-chart-series-2`, not `--m-status`; conditions still color the card/caption.
- Conditions (`state`/`steps`) are rejected when `series` has 2 items.

```yaml
app:
  title: Multi-series Chart
  theme: light

sources:
  temperature:
    type: mock
    unit: "°C"
  humidity:
    type: mock
    unit: "%"

widgets:
  - type: chart
    title: Suhu & Kelembapan
    series:
      - bind: temperature.value
        label: Suhu
      - bind: humidity.value
        label: Kelembapan
    min: 0
    max: 100
    unit: "%"
    points: 60
    rows: 3
```

### Table (`table`)

A `table` renders an array of objects from `bind` using explicit `columns` (no auto-detection); it defaults to 6 columns × 3 rows. If the bound value is not an array, the `empty` text is shown; non-object rows produce empty cells. `state`/`steps` are rejected for tables (`UNKNOWN_KEY`) and are absent from the JSON Schema.

| Property | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `bind` | `string` | Yes | Binding to an array of objects, e.g. `metrics.samples`. |
| `columns` | `array` | Yes | Non-empty list of columns. Each item has `key` (required dot path; prototype segments rejected), optional `label`, `align` (`left` default, `right`, `center`), and `decimals` (integer `0..20`). Duplicate `key` is allowed with a non-blocking `DUPLICATE_KEY` warning. |
| `limit` | `number` | No | Integer `1..1000`; shows the first N rows (default `100`). |
| `empty` | `string` | No | Text shown when the bound value is not an array (default `"Tidak ada data."`). |

```yaml
app:
  title: Metrics Table
  theme: light

sources:
  metrics:
    type: rest
    url: http://localhost:8080/api/metrics

widgets:
  - type: table
    title: Diameter error counters
    bind: metrics.samples
    columns:
      - key: Time
        label: Time
      - key: instance
      - key: job
      - key: Value
        align: right
        decimals: 3
    limit: 20
    empty: Tidak ada data.
```

---

## Conditions (`state` and `steps`)

Both `state` and `steps` are supported on **`stat` and `chart`**, but **cannot be used together** on the same widget. They do not apply to `table` widgets, where they are rejected (`UNKNOWN_KEY`) and absent from the JSON Schema. On `chart`, conditions are rejected when `series` contains 2 items (only single-series charts support conditions). Each matching branch applies `text` (caption) and `status` (`"ok" | "info" | "warning" | "danger"`) via the card's `data-status` attribute.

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

  - type: chart
    title: Uplink Latency
    bind: node.latency
    cols: 6
    rows: 3
    state:
      threshold: 200
      above:
        text: Slow
        status: warning
      below:
        text: Healthy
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
  - type: chart
    title: Bearing Temperature
    bind: turbine.bearing_temp
    min: 0
    max: 120
    unit: "°C"
    cols: 6
    rows: 3
    steps:
      - at: 90
        text: Critical
        status: danger
      - at: 70
        text: Elevated
        status: warning
      - text: Normal
        status: ok

  - type: stat
    title: Controller State
    bind: turbine.mode
    cols: 6
    rows: 1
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
  - type: stat
    title: Air Temperature
    bind: climate.value
    unit: "°C"
    decimals: 1
    cols: 4
    rows: 1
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
    rows: 3
    state:
      threshold: 32
      above:
        text: Threshold Exceeded
        status: danger
      below:
        text: Stable
        status: ok

  - type: stat
    title: Irrigation Pressure
    bind: irrigation.pressure
    unit: bar
    cols: 6
    rows: 1

  - type: chart
    title: Flow Rate (%)
    bind: irrigation.flow_rate
    min: 0
    max: 100
    cols: 6
    rows: 3
```