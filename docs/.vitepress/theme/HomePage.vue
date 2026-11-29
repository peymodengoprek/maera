<template>
  <div
    class="maera-home"
    style="font-family: &quot;Inter&quot;, system-ui, sans-serif"
  >
    <!-- =========================================================
         HERO SECTION
         ========================================================= -->
    <section class="hero-section">
      <!-- Subtle grid texture background -->
      <div class="grid-texture" aria-hidden="true"></div>

      <div class="hero-inner">
        <!-- LEFT COLUMN -->
        <div class="hero-left">
          <!-- Kicker badge -->
          <div class="kicker">
            <span class="kicker-dot"></span>
            Maera
          </div>

          <!-- Headline -->
          <h1 class="hero-h1">
            Declarative framework<br />for building dashboard
          </h1>

          <!-- Subtitle -->
          <p class="hero-subtitle">
            Build real-time IoT and telemetry dashboards from a single
            clean YAML file with zero boilerplate.
          </p>

          <!-- CTA Buttons -->
          <div class="cta-row">
            <a href="/syntax" class="btn-primary">Get Started</a>
            <a
              href="https://github.com/peymodengoprek/maera"
              target="_blank"
              rel="noopener noreferrer"
              class="btn-secondary"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
              >
                <path
                  d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0 0 24 12c0-6.63-5.37-12-12-12z"
                />
              </svg>
              GitHub
            </a>
          </div>
        </div>

        <!-- RIGHT COLUMN — Code snippet card with ambient glow -->
        <div class="hero-right">
          <!-- Isolat wrapper: glow behind, card in front -->
          <div class="hero-code-wrap">
            <!-- Animated SaaS ambient glow layer (z-0, behind card) -->
            <div class="hero-glow-layer" aria-hidden="true"></div>

            <!-- Editor card (relative z-10 so it sits above glow) -->
            <div class="code-card">
              <!-- Card header / window chrome -->
              <div class="code-card-header">
                <div class="window-dots" aria-hidden="true">
                  <span class="dot dot-red"></span>
                  <span class="dot dot-yellow"></span>
                  <span class="dot dot-green"></span>
                </div>
                <span class="file-name">pages/index.maera</span>
                <button
                  class="copy-btn"
                  @click="copyCode"
                  :aria-label="copied ? 'Copied!' : 'Copy code'"
                >
                  <span v-if="!copied">
                    <svg
                      width="13"
                      height="13"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="2"
                    >
                      <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                      <path
                        d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"
                      />
                    </svg>
                  </span>
                  <span v-else>✓</span>
                  {{ copied ? "Copied!" : "Copy" }}
                </button>
              </div>

              <!-- Syntax-highlighted YAML -->
              <div class="code-body">
                <pre class="code-pre">
<code><span class="yaml-key">app</span><span class="yaml-colon">:</span>
  <span class="yaml-key">title</span><span class="yaml-colon">:</span> <span class="yaml-string">Factory MQTT sensors</span>
  <span class="yaml-key">theme</span><span class="yaml-colon">:</span> <span class="yaml-string">dark</span>

<span class="yaml-key">sources</span><span class="yaml-colon">:</span>
  <span class="yaml-key">broker_line1</span><span class="yaml-colon">:</span>
    <span class="yaml-key">type</span><span class="yaml-colon">:</span> <span class="yaml-string">mqtt</span>
    <span class="yaml-key">url</span><span class="yaml-colon">:</span> <span class="yaml-string">wss://broker.example.com:8083/mqtt</span>
    <span class="yaml-key">topic</span><span class="yaml-colon">:</span> <span class="yaml-string">factory/line1/telemetry</span>
    <span class="yaml-key">path</span><span class="yaml-colon">:</span> <span class="yaml-string">data</span>

<span class="yaml-key">widgets</span><span class="yaml-colon">:</span>
  <span class="yaml-dash">-</span> <span class="yaml-key">type</span><span class="yaml-colon">:</span> <span class="yaml-string">gauge</span>
    <span class="yaml-key">title</span><span class="yaml-colon">:</span> <span class="yaml-string">Pipe pressure</span>
    <span class="yaml-key">bind</span><span class="yaml-colon">:</span> <span class="yaml-string">broker_line1.pressure</span></code>
                </pre>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- =========================================================
         FEATURES SECTION
         ========================================================= -->
    <section class="features-section">
      <div class="features-inner">
        <div class="features-grid">
          <!-- Card 1 -->
          <div class="feature-card">
            <div class="feature-icon">
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.5"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <path d="M12 2L2 7l10 5 10-5-10-5z" />
                <path d="M2 17l10 5 10-5" />
                <path d="M2 12l10 5 10-5" />
              </svg>
            </div>
            <h3 class="feature-title">Keep it Simple</h3>
            <p class="feature-desc">
              Maera handles widgets, routes, and error handling out of the box
              so you can focus on your whole system.
            </p>
          </div>

          <!-- Card 2 -->
          <div class="feature-card">
            <div class="feature-icon">
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.5"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <rect x="3" y="3" width="7" height="7" rx="1" />
                <rect x="14" y="3" width="7" height="7" rx="1" />
                <rect x="3" y="14" width="7" height="7" rx="1" />
                <rect x="14" y="14" width="7" height="7" rx="1" />
              </svg>
            </div>
            <h3 class="feature-title">Visually Rich</h3>
            <p class="feature-desc">
              Maera comes with built-in themes and templates. Just copy, paste,
              and point them to your data sources.
            </p>
          </div>

          <!-- Card 3 -->
          <div class="feature-card">
            <div class="feature-icon">
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.5"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <path
                  d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"
                />
                <polyline points="14 2 14 8 20 8" />
                <line x1="9" y1="13" x2="15" y2="13" />
                <line x1="9" y1="17" x2="12" y2="17" />
              </svg>
            </div>
            <h3 class="feature-title">Zero Boilerplate</h3>
            <p class="feature-desc">
              Each dashboard is represented as a single
              <code class="inline-code">.maera</code> file, so you never get
              lost in deeply nested folders.
            </p>
          </div>

          <!-- Card 4 -->
          <div class="feature-card">
            <div class="feature-icon">
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.5"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
              </svg>
            </div>
            <h3 class="feature-title">Built-in Real-Time Streams</h3>
            <p class="feature-desc">
              Connect directly to MQTT, WebSocket, and REST endpoints with
              automatic reconnection and live reactive bindings.
            </p>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { ref } from "vue";

const copied = ref(false);

const rawCode = `app:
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
    rows: 2`;

function copyCode() {
  navigator.clipboard.writeText(rawCode).then(() => {
    copied.value = true;
    setTimeout(() => {
      copied.value = false;
    }, 2000);
  });
}
</script>

<style scoped>
/* =====================================================================
   BASE — dark-first, light on .light body
   The design.md spec is "Cursor" theme: true-black, white type, flat.
   We honour it in dark mode and invert cleanly for light mode.
   ===================================================================== */

/* ---- Tokens ---- */
.maera-home {
  --fg: #ffffff;
  --fg-muted: #8c8c8c;
  --bg: #000000;
  --surface: #111111;
  --border: #222222;
  --accent: #ffffff;
  --accent-bg: #ffffff;
  --accent-fg: #000000;

  --radius-sm: 4px;
  --radius-md: 8px;
  --radius-lg: 12px;
}

/* Light mode — invert: white bg, black type */
:global(.vp-doc) .maera-home,
:global(html:not(.dark)) .maera-home {
  --fg: #000000;
  --fg-muted: #555555;
  --bg: #ffffff;
  --surface: #f5f5f5;
  --border: #e0e0e0;
  --accent: #000000;
  --accent-bg: #000000;
  --accent-fg: #ffffff;
}

/* ---- Hero section ---- */
.hero-section {
  position: relative;
  overflow: hidden;
  background-color: var(--bg);
  border-bottom: 1px solid var(--border);
  padding: 80px 0 90px;
}

/* Grid texture overlay */
.grid-texture {
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(var(--border) 1px, transparent 1px),
    linear-gradient(90deg, var(--border) 1px, transparent 1px);
  background-size: 40px 40px;
  mask-image: radial-gradient(
    ellipse 80% 70% at 50% 40%,
    black 30%,
    transparent 100%
  );
  -webkit-mask-image: radial-gradient(
    ellipse 80% 70% at 50% 40%,
    black 30%,
    transparent 100%
  );
  opacity: 0.35;
  pointer-events: none;
}

.hero-inner {
  max-width: 1200px;
  margin: 0 auto;
  padding: 0 32px;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 64px;
  align-items: center;
  position: relative;
  z-index: 1;
}

/* ---- Left column ---- */
.hero-left {
  display: flex;
  flex-direction: column;
  gap: 24px;
}

/* Kicker / badge */
.kicker {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-family: "Geist Mono", "Fira Code", monospace;
  font-size: 0.72rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--fg-muted);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  padding: 4px 10px;
  width: fit-content;
}

.kicker-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--accent);
}

/* Hero h1 */
.hero-h1 {
  font-size: clamp(2rem, 4vw, 3.5rem);
  font-weight: 500;
  letter-spacing: -0.04em;
  line-height: 1.1;
  color: var(--fg);
  margin: 0;
}

/* Subtitle */
.hero-subtitle {
  font-size: 0.95rem;
  line-height: 1.65;
  color: var(--fg-muted);
  margin: 0;
  max-width: 480px;
}

/* CTA row */
.cta-row {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  margin-top: 4px;
}

.btn-primary {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: var(--accent-bg);
  color: var(--accent-fg);
  border: 1px solid var(--accent-bg);
  border-radius: var(--radius-md);
  padding: 12px 20px;
  font-size: 0.875rem;
  font-weight: 500;
  text-decoration: none;
  transition: opacity 0.15s;
}

.btn-primary:hover {
  opacity: 0.85;
}

.btn-secondary {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: transparent;
  color: var(--fg);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  padding: 12px 20px;
  font-size: 0.875rem;
  font-weight: 500;
  text-decoration: none;
  transition:
    border-color 0.15s,
    color 0.15s;
}

.btn-secondary:hover {
  border-color: var(--fg-muted);
  color: var(--fg-muted);
}

/* ---- Right column ---- */
.hero-right {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
}

/* Animated ambient glow — now handled by .hero-glow-layer in custom.css */
/* Old .ambient-glow / .glow-blob classes kept for backward compat but unused */

/* ---- Code card ---- */
.code-card {
  position: relative;
  z-index: 10;
  width: 100%;
  max-width: 520px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  overflow: hidden;
  box-shadow:
    0 0 0 1px var(--border),
    0 20px 60px rgba(0, 0, 0, 0.6);
}

/* Card header */
.code-card-header {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  border-bottom: 1px solid var(--border);
  background: var(--bg);
}

.window-dots {
  display: flex;
  gap: 6px;
}

.dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
}

.dot-red {
  background: #ff5f57;
}

.dot-yellow {
  background: #febc2e;
}

.dot-green {
  background: #28c840;
}

.file-name {
  font-family: "Geist Mono", "Fira Code", monospace;
  font-size: 0.72rem;
  letter-spacing: 0.02em;
  color: var(--fg-muted);
  flex: 1;
  text-align: center;
}

.copy-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-family: "Geist Mono", "Fira Code", monospace;
  font-size: 0.65rem;
  letter-spacing: 0.03em;
  color: var(--fg-muted);
  background: transparent;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  padding: 3px 8px;
  cursor: pointer;
  transition:
    color 0.15s,
    border-color 0.15s;
}

.copy-btn:hover {
  color: var(--fg);
  border-color: var(--fg-muted);
}

/* Code body */
.code-body {
  padding: 20px;
  overflow-x: auto;
}

.code-pre {
  margin: 0;
  font-family: "Geist Mono", "Fira Code", monospace;
  font-size: 0.8rem;
  line-height: 1.65;
  color: var(--fg);
  background: transparent;
  border: none;
  padding: 0;
  white-space: pre;
}

/* YAML syntax colours — white/grey only, flat design */
.yaml-key {
  color: #ffffff;
}

.yaml-colon {
  color: #8c8c8c;
}

.yaml-string {
  color: #cccccc;
}

.yaml-number {
  color: #aaaaaa;
}

.yaml-dash {
  color: #8c8c8c;
}

/* Light mode: invert code colours */
:global(html:not(.dark)) .yaml-key {
  color: #111111;
}

:global(html:not(.dark)) .yaml-colon {
  color: #555555;
}

:global(html:not(.dark)) .yaml-string {
  color: #333333;
}

:global(html:not(.dark)) .yaml-number {
  color: #444444;
}

:global(html:not(.dark)) .yaml-dash {
  color: #555555;
}

/* =====================================================================
   FEATURES SECTION
   ===================================================================== */
.features-section {
  background: var(--bg);
  padding: 80px 0 100px;
}

.features-inner {
  max-width: 1200px;
  margin: 0 auto;
  padding: 0 32px;
}

.features-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 1px;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  overflow: hidden;
}

/* Feature card */
.feature-card {
  background: var(--surface);
  padding: 32px 28px;
  display: flex;
  flex-direction: column;
  gap: 16px;
  transition: background 0.15s;
}

.feature-card:hover {
  background: var(--bg);
}

/* Thin dividers between cards */
.feature-card + .feature-card {
  border-left: 1px solid var(--border);
}

.feature-icon {
  color: var(--fg-muted);
  display: flex;
  align-items: center;
  justify-content: flex-start;
}

.feature-title {
  font-size: 0.95rem;
  font-weight: 500;
  letter-spacing: -0.01em;
  color: var(--fg);
  margin: 0;
}

.feature-desc {
  font-size: 0.875rem;
  line-height: 1.6;
  color: var(--fg-muted);
  margin: 0;
}

.inline-code {
  font-family: "Geist Mono", "Fira Code", monospace;
  font-size: 0.8em;
  background: var(--border);
  border-radius: var(--radius-sm);
  padding: 1px 5px;
  color: var(--fg);
}

/* =====================================================================
   RESPONSIVE
   ===================================================================== */
@media (max-width: 900px) {
  .hero-inner {
    grid-template-columns: 1fr;
    gap: 48px;
  }

  .features-grid {
    grid-template-columns: repeat(2, 1fr);
  }

  .feature-card + .feature-card {
    border-left: none;
  }

  .feature-card:nth-child(odd) {
    border-right: 1px solid var(--border);
  }

  .feature-card:nth-child(n + 3) {
    border-top: 1px solid var(--border);
  }
}

@media (max-width: 540px) {
  .hero-section {
    padding: 48px 0 56px;
  }

  .hero-inner {
    padding: 0 20px;
  }

  .features-inner {
    padding: 0 20px;
  }

  .features-grid {
    grid-template-columns: 1fr;
  }

  .feature-card + .feature-card {
    border-left: none;
    border-top: 1px solid var(--border);
  }

  .feature-card:nth-child(odd) {
    border-right: none;
  }
}
</style>
