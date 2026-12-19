# Maera Syntax & Architecture Reference (v0.6.0)

This document covers the complete specification of the `.maera` declarative configuration language, the file-based routing conventions for the `pages/` folder, and runtime behavior across `@maera-js/core`, `@maera-js/ui`, `@maera-js/router`, and `@maera-js/cli` (`0.6.0`).

---

## 1. Project structure, routing (`pages/`), and build (`public/`)

By default, `maera dev` and `maera build` scan the `pages/` folder using file-based routing. Both commands also accept a single-file override argument, such as `maera dev custom.maera` or `maera build custom.maera`.

### Route mapping

| File in `pages/`           | URL route (`maera dev`) | Build output (`public/`)       |
| :------------------------- | :---------------------- | :----------------------------- |
| `pages/index.maera`        | `/`                     | `public/index.html`            |
| `pages/sensors.maera`      | `/sensors`              | `public/sensors.html`          |
| `pages/gedung-a/hvac.maera`| `/gedung-a/hvac`        | `public/gedung-a/hvac.html`    |
| `pages/about.html`         | `/about`                | `public/about.html` (pass-through) |
| `pages/404.html`           | HTTP status `404`       | `public/404.html`              |

### `maera build` output structure

`maera build` produces a modular layout in `public/` so that CSS and JavaScript are shared across all pages:

```text
public/
├── index.html              # Page markup + AST payload in <script id="__MAERA_DATA__">
├── sensors.html
├── 404.html
└── src/
    ├── maera.css           # Theme & layout stylesheet from @maera-js/ui
    └── maera.js            # Runtime bundle (@maera-js/core + @maera-js/ui + @maera-js/router)
```

Relative paths to `./src/maera.css` and `./src/maera.js` are computed automatically based on the subdirectory depth of each route (e.g., `../src/maera.css` for `public/gedung-a/hvac.html`).

### SPA navigation and shared source pool

`@maera-js/router` intercepts internal link clicks (`<a href="/sensors">`) and Back/Forward button events (`popstate`) to swap the AST inside `#maera-root` and update the `<header>` title without a full page reload. Sources with identical configurations across pages remain alive in the **shared source pool**; sources no longer used on the destination page are stopped automatically.

### Fail-safe rules and static inspection

- **Missing or empty `pages/` folder:** the CLI stops with a friendly message and suggests running `maera init`.
- **`.maera` files outside `pages/`:** ignored from routing; emits a non-blocking `MAERA_OUTSIDE_PAGES` warning.
- **`pages/**/*.html` validation:**
  - **Errors (block build):** route collisions (`foo.maera` and `foo.html` coexisting), local asset references outside `/src/maera.{css,js}`, raw `<script type="module">` with bare `import ... from '...'`, or server template tags (`<?php`, `<%`).
  - **Warnings (non-blocking):** raw code files inside `pages/` (`.js`, `.ts`, `.jsx`, `.tsx`, `.vue`, `.css`) and external CDN dependencies (`https://...`).

---

## 2. Anatomy of a `.maera` file

Each `.maera` file uses standard YAML syntax with three top-level blocks:

1. `app` *(required)* — Application metadata and visual theme.
2. `sources` *(optional)* — Real-time or mock data source definitions.
3. `widgets` *(required)* — List of visualization cards and interactive controls inside the 12-column grid.

The compiler rejects unknown keys (`UNKNOWN_KEY`) on `app`, `sources`, and `widgets`, and reports the precise line number of each error.

---

## 3. The `app` block

Controls dashboard identity and the global color theme.

| Property | Type                 | Required | Description                                                                   |
| :------- | :------------------- | :------- | :---------------------------------------------------------------------------- |
| `title`  | `string`             | Yes      | Main dashboard title, shown in the `<header>` and `document.title`.           |
| `theme`  | `"light" \| "dark"` | No       | Default color scheme. Further customization is available via `--m-*` CSS variables. |

```yaml
app:
  title: Server Room Control
  theme: dark

sources:
  room:
    type: mock

widgets:
  - type: chart
    title: Temperature trend
    bind: room.temperature
    cols: 12
    rows: 3
```

---

## 4. The `sources` block

Defines named data sources that one or more widgets can bind to using the format `<source_name>.<property>`.

### Type `mock`

Generates simulated telemetry data at regular intervals for rapid development and layout testing. With `mode: static`, it instead publishes a fixed object once.

| Property   | Type                    | Required | Description                                                                 |
| :--------- | :---------------------- | :------- | :-------------------------------------------------------------------------- |
| `type`     | `"mock"`                | Yes      | Declares a mock data source.                                                |
| `mode`     | `"random" \| "static"`  | No       | `random` (default) emits random values periodically; `static` publishes `data` once. |
| `interval` | `number`                | No       | Update interval in milliseconds (minimum 50, default 1000). Only valid in `random` mode. |
| `min`      | `number`                | No       | Minimum generated value (default 0). Only valid in `random` mode.           |
| `max`      | `number`                | No       | Maximum generated value (default 100). Only valid in `random` mode.         |
| `unit`     | `string`                | No       | Unit metadata for the simulated stream. Only valid in `random` mode.        |
| `data`     | `object`                | In `static` mode | Static payload published once. Must be an object; forbidden in `random` mode. |

Fields cannot be mixed: `data` is rejected in `random` mode, while `interval`, `min`, `max`, and `unit` are rejected in `static` mode.

```yaml
app:
  title: Sensor simulation
  theme: light

sources:
  simulation:
    type: mock

widgets:
  - type: stat
    title: Simulated temperature
    bind: simulation.temperature
    unit: "°C"
    cols: 6
    rows: 1
```

```yaml
app:
  title: Static snapshot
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

### Type `rest`

Polls an HTTP GET endpoint that returns JSON. Write endpoints (`write_url`, `write_method`) are available to the Store write API.

| Property       | Type       | Required | Description                                                              |
| :------------- | :--------- | :------- | :----------------------------------------------------------------------- |
| `type`         | `"rest"`   | Yes      | Declares an HTTP REST data source.                                       |
| `url`          | `string`   | Yes      | Endpoint URL for reading JSON state.                                     |
| `path`         | `string`   | No       | Dot-notation path to extract a nested property from the JSON response (e.g., `streams.metrics`). |
| `write_url`    | `string`   | No       | Endpoint URL used when the Store writes a new value.                     |
| `write_method` | `string`   | No       | HTTP method for writes (e.g., `POST`, `PUT`, `PATCH`).                   |

```yaml
app:
  title: REST API integration
  theme: dark

sources:
  metrics_stream:
    type: rest
    url: http://localhost:8080/api/state
    write_url: http://localhost:8080/api/streams/metrics
    write_method: PATCH
    path: streams.metrics

widgets:
  - type: chart
    title: Metric stream
    bind: metrics_stream.load
    cols: 6
    rows: 3
```

### Type `websocket`

Opens a persistent WebSocket connection with automatic reconnection using exponential backoff.

| Property | Type            | Required | Description                                              |
| :------- | :-------------- | :------- | :------------------------------------------------------- |
| `type`   | `"websocket"`   | Yes      | Declares a WebSocket data source.                        |
| `url`    | `string`        | Yes      | Server URL with a `ws://` or `wss://` scheme.            |
| `path`   | `string`        | No       | Dot-notation path to extract a JSON property from each incoming message. |

```yaml
app:
  title: WebSocket telemetry
  theme: dark

sources:
  ws_gateway:
    type: websocket
    url: ws://localhost:8080/ws/telemetry
    path: payload

widgets:
  - type: chart
    title: Electrical power (W)
    bind: ws_gateway.power
    cols: 12
    rows: 3
```

### Type `mqtt`

Connects to an MQTT 3.1.1 broker over a WebSocket transport (`ws://` or `wss://`), entirely in the browser.

| Property | Type       | Required | Description                                                        |
| :------- | :--------- | :------- | :----------------------------------------------------------------- |
| `type`   | `"mqtt"`   | Yes      | Declares an MQTT-over-WebSocket data source.                       |
| `url`    | `string`   | Yes      | Broker URL with a `ws://` or `wss://` scheme.                      |
| `topic`  | `string`   | Yes      | MQTT topic to subscribe to (must not be empty).                    |
| `path`   | `string`   | No       | Dot-notation path to extract a JSON property from each MQTT message payload. |

```yaml
app:
  title: Factory MQTT sensors
  theme: dark

sources:
  broker_line1:
    type: mqtt
    url: wss://broker.example.com:8083/mqtt
    topic: factory/line1/telemetry
    path: data

widgets:
  - type: chart
    title: Pipe pressure
    bind: broker_line1.pressure
    min: 0
    max: 100
    unit: bar
    cols: 6
    rows: 3
```

---

## 5. The `widgets` block and 12-column grid layout

All widgets are placed inside a strict **12-column grid** with responsive dimensions based on CSS `@container` queries.

### Common widget properties

| Property | Type     | Description                                                                                      |
| :------- | :------- | :----------------------------------------------------------------------------------------------- |
| `type`   | `string` | Required. One of `stat`, `chart`, or `table`.                                                    |
| `title`  | `string` | Required. The widget card title.                                                                 |
| `cols`   | `number` | Optional (1–12). Number of horizontal columns the widget spans (replaces `span`). Defaults to `2` for `stat` and `6` for `chart`. Charts below `6` are raised to `6` with a non-blocking warning. |
| `rows`   | `number` | Optional. Number of vertical rows (`minmax(--m-row-height, auto)`). Defaults to `1`, or `3` for `chart`. Charts below `3` are raised to `3` with a non-blocking warning. |
| `state`  | `object` | Optional. Single-condition evaluation (`threshold`). Cannot be combined with `steps`.           |
| `steps`  | `array`  | Optional. Multi-step condition evaluation (`at`). Cannot be combined with `state`.              |

### The widget types

| Type    | `bind`   | Specific properties  | Purpose                                                          |
| :------ | :------- | :------------------- | :--------------------------------------------------------------- |
| `stat`  | Required | `unit`, `decimals`, `default_value` | Displays a primary metric value with a status label. `default_value` (string/number/boolean) shows while the binding is empty. |
| `chart` | `bind` or `series` | `points`, `decimals`, `min`, `max`, `unit`, `series`, `y_label` | Displays a time-series graph from the data history in the Store. Without `min`/`max` the Y axis zooms to the active series; `min`/`max` lock the range. |
| `table` | Required | `columns`, `limit`, `empty` | Renders an array of objects as a table with explicit columns. `state`/`steps` are not supported. |

```yaml
app:
  title: Widget types
  theme: dark

sources:
  device:
    type: mock

widgets:
  - type: stat
    title: Voltage
    bind: device.voltage
    unit: V
    cols: 3
    rows: 1

  - type: stat
    title: CPU load
    bind: device.cpu
    unit: "%"
    decimals: 1
    cols: 3
    rows: 1

  - type: chart
    title: Temperature history
    bind: device.temperature
    min: 0
    max: 100
    cols: 12
    rows: 3
```

### Chart multi-series (`series`)

A `chart` accepts either a single `bind` (one series) or a `series` block (1–2 items); `bind` and `series` cannot be used together. Each series item requires `bind` and accepts an optional non-empty `label` (defaults to the binding path). More than 2 series, duplicate binds, and unknown keys are rejected by the compiler and JSON Schema.

- Two series are drawn as an overlay in one plot with a translucent gradient area fill per series (no stacking).
- The X axis shows time (`HH:MM:SS`, first tick with date); the Y axis auto-fits the active series with ticks in multiples of 5.
- The legend appears only for 2 or more series; clicking a legend item or a meta item toggles that series. Off items stay dimmed with a strikethrough label while their latest value remains visible. Both series may be turned off: the Y axis, grid, X ticks, and tooltip are hidden while the legend/meta row stays visible, and turning a series back on renders the axes from the active series again.
- Hovering shows a tooltip with the timestamp and active series values only; the meta row below shows the latest value per series.
- The chart Y axis uses widget `min`/`max` when both are set; otherwise it uses the data range across all series (so hiding a series never rescales the axis). Ticks are multiples of 5, and toggling a series animates smoothly.
- Series lines and gradient stops use `--m-chart-series-1` and `--m-chart-series-2`; condition status still colors the card/caption, and conditions are rejected when a chart has 2 series.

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

A `table` renders an array of objects from `bind` with explicit `columns` (no auto-detection). It defaults to `cols: 6` and `rows: 3`. If the bound value is not an array, the `empty` message is shown; non-object rows render empty cells. `state`/`steps` are rejected for tables.

| Property  | Type      | Required | Description                                                                                       |
| :-------- | :-------- | :------- | :------------------------------------------------------------------------------------------------ |
| `bind`    | `string`  | Yes      | Binding to an array of objects, e.g. `metrics.samples`.                                            |
| `columns` | `array`   | Yes      | Non-empty list of columns. Each item has `key` (required, dot path allowed), plus optional `label`, `align` (`left`/`right`/`center`; default `left`), and `decimals` (integer `0..20`). Duplicate `key` values are allowed with a non-blocking `DUPLICATE_KEY` warning. |
| `limit`   | `number`  | No       | Integer `1..1000`; shows the first N rows (default `100`).                                         |
| `empty`   | `string`  | No       | Text shown when the bound value is not an array (default `"Tidak ada data."`).                     |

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

## 6. Condition evaluation (`state:` and `steps:`)

Both `state:` and `steps:` are supported on `stat` and `chart`, but they cannot be used together on the same widget. They do not apply to `table` widgets and are rejected there (`UNKNOWN_KEY`, and absent from the JSON Schema). On `chart`, conditions are rejected when `series` contains 2 items (only single-series charts support conditions). Each condition branch produces a `text` and a `status` value (`ok`, `info`, `warning`, or `danger`) that updates the card's appearance via the `data-status` attribute.

### Single condition (`state:`)

- `threshold` can be a **`number`**, **`string`**, or **`boolean`**.
- For a **number** `threshold`: supports `above`, `below`, and `equal` branches. If `equal` is omitted, a value exactly matching `threshold` is counted as `above`.
- For a **`string` or `boolean`** `threshold`: only `equal` is supported (`value === threshold`). Using `above` or `below` on a non-numeric value is rejected by the compiler.

```yaml
app:
  title: State evaluation example
  theme: dark

sources:
  sensor:
    type: mock

widgets:
  - type: stat
    title: Room temperature
    bind: sensor.temperature
    unit: "°C"
    cols: 6
    rows: 1
    state:
      threshold: 30
      above:
        text: Too hot
        status: danger
      below:
        text: Normal
        status: ok

  - type: chart
    title: Connection history
    bind: sensor.latency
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

### Multi-step conditions (`steps:`)

- Each step has an `at` value (`number`, `string`, or `boolean`), a `text`, and a `status`.
- One step without an `at` property acts as the **fallback** when no other `at` condition is met.
- For **numeric** `at` values: comparison is inclusive (`value >= at`) and step order does not matter (the compiler evaluates from the highest threshold down).
- For **`string` or `boolean`** `at` values: matching is exact (`value === at`). Mixing numeric and non-numeric `at` types within a single `steps:` block is rejected by the compiler.

```yaml
app:
  title: Steps evaluation example
  theme: dark

sources:
  machine:
    type: mock

widgets:
  - type: chart
    title: Motor temperature
    bind: machine.motor_temp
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
        text: Warning
        status: warning
      - text: Safe
        status: ok

  - type: stat
    title: Operating mode
    bind: machine.mode
    cols: 6
    rows: 1
    steps:
      - at: "fault"
        text: System fault
        status: danger
      - at: "maintenance"
        text: Maintenance
        status: warning
      - at: "auto"
        text: Automatic
        status: ok
      - text: Unknown
        status: info
```

---

## 7. CLI command reference (`@maera-js/cli@0.6.0`)

```bash
# Create the pages/ folder and a minimal pages/index.maera ready to run
npx maera init

# Overwrite an existing pages/index.maera
npx maera init --force

# Create a custom static page pages/404.html themed with --m-* CSS variables
npx maera add 404

# Start the dev server against the pages/ folder (default port 3000)
npx maera dev

# Start the dev server for a single file (override mode)
npx maera dev examples/index.maera

# Validate and build a modular production output into the public/ folder
npx maera build

# Export the official JSON Schema for editor autocomplete and validation
npx maera schema -o maera.schema.json
```
