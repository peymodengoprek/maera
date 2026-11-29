# Maera Syntax & Architecture Reference (v0.5.4)

This document covers the complete specification of the `.maera` declarative configuration language, the file-based routing conventions for the `pages/` folder, and runtime behavior across `@maera-js/core`, `@maera-js/ui`, `@maera-js/router`, and `@maera-js/cli` (`0.5.4`).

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

widgets:
  - type: text
    title: System status
    content: All monitoring services are active.
    cols: 12
    rows: 1
```

---

## 4. The `sources` block

Defines named data sources that one or more widgets can bind to using the format `<source_name>.<property>`.

### Type `mock`

Generates simulated telemetry data at regular intervals for rapid development and layout testing.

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

### Type `rest`

Polls an HTTP GET endpoint that returns JSON, and supports two-way writes for `switch` and `slider` widgets.

| Property       | Type       | Required | Description                                                              |
| :------------- | :--------- | :------- | :----------------------------------------------------------------------- |
| `type`         | `"rest"`   | Yes      | Declares an HTTP REST data source.                                       |
| `url`          | `string`   | Yes      | Endpoint URL for reading JSON state.                                     |
| `path`         | `string`   | No       | Dot-notation path to extract a nested property from the JSON response (e.g., `streams.metrics`). |
| `write_url`    | `string`   | No       | Endpoint URL used when a control widget writes a new value.              |
| `write_method` | `string`   | No       | HTTP method for writes (e.g., `POST`, `PUT`, `PATCH`).                   |

**Automatic write payload mapping:** when a control widget binds to a specific property other than `.value` (e.g., `bind: metrics_stream.paused`), the `rest` runner automatically sends a JSON object named after that property (`{"paused": true}`). When bound to `.value` or the root source, the payload is sent as `{"path": "...", "value": ...}`.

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
  - type: switch
    title: Telemetry stream
    label: Pause delivery
    bind: metrics_stream.paused
    cols: 6
    rows: 1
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
    rows: 2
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
  - type: gauge
    title: Pipe pressure
    bind: broker_line1.pressure
    min: 0
    max: 100
    unit: bar
    cols: 6
    rows: 2
```

---

## 5. The `widgets` block and 12-column grid layout

All widgets are placed inside a strict **12-column grid** with responsive dimensions based on CSS `@container` queries.

### Common widget properties

| Property | Type     | Description                                                                                      |
| :------- | :------- | :----------------------------------------------------------------------------------------------- |
| `type`   | `string` | Required. One of `stat`, `gauge`, `chart`, `status`, `text`, `switch`, or `slider`.             |
| `title`  | `string` | Required. The widget card title.                                                                 |
| `cols`   | `number` | Optional (1–12). Number of horizontal columns the widget spans (replaces `span`).               |
| `rows`   | `number` | Optional. Number of vertical rows (`minmax(--m-row-height, auto)`).                             |
| `state`  | `object` | Optional. Single-condition evaluation (`threshold`). Cannot be combined with `steps`.           |
| `steps`  | `array`  | Optional. Multi-step condition evaluation (`at`). Cannot be combined with `state`.              |

### The 7 widget types

| Type     | `bind`   | Specific properties  | Purpose                                                                                   |
| :------- | :------- | :------------------- | :---------------------------------------------------------------------------------------- |
| `stat`   | Required | `unit`               | Displays a primary metric value with a status label.                                      |
| `gauge`  | Required | `min`, `max`, `unit` | Displays a radial arc indicator against a value range.                                    |
| `chart`  | Required | —                    | Displays a time-series graph from the data history in the Store.                          |
| `status` | Required | —                    | Displays an operational status indicator card.                                            |
| `text`   | Optional | `content`            | Displays static text, `{{value}}` interpolation when `bind` is set, or SPA navigation links `[Label](/route)`. At least one of `content` or `bind` is required. |
| `switch` | Required | `label`              | Two-way boolean toggle control with a pending-confirmation indicator.                     |
| `slider` | Required | `min`, `max`, `step` | Two-way numeric slider control with a pending-confirmation indicator.                     |

```yaml
app:
  title: All widget types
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

  - type: gauge
    title: CPU load
    bind: device.cpu
    min: 0
    max: 100
    unit: "%"
    cols: 3
    rows: 2

  - type: status
    title: Node health
    bind: device.health
    cols: 3
    rows: 1

  - type: switch
    title: Main relay
    label: Enable output
    bind: device.relay
    cols: 3
    rows: 1

  - type: slider
    title: Fan target
    bind: device.fan_target
    min: 0
    max: 100
    step: 5
    cols: 6
    rows: 1

  - type: text
    title: Live reading
    content: "Current value: {{value}} — see [Sensor detail](/sensors)"
    bind: device.voltage
    cols: 6
    rows: 1

  - type: chart
    title: Temperature history
    bind: device.temperature
    cols: 12
    rows: 2
```

---

## 6. Condition evaluation (`state:` and `steps:`)

Both `state:` and `steps:` are supported on all 7 widget types, but they cannot be used together on the same widget. Each condition branch produces a `text` and a `status` value (`ok`, `info`, `warning`, or `danger`) that updates the card's appearance via the `data-status` attribute.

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

  - type: status
    title: Connection status
    bind: sensor.connected
    cols: 6
    rows: 1
    state:
      threshold: true
      equal:
        text: Connected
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
  - type: gauge
    title: Motor temperature
    bind: machine.motor_temp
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
        text: Warning
        status: warning
      - text: Safe
        status: ok

  - type: status
    title: Operating mode
    bind: machine.mode
    cols: 6
    rows: 2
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

## 7. CLI command reference (`@maera-js/cli@0.5.4`)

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
