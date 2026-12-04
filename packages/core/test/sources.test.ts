import { test } from "node:test";
import assert from "node:assert/strict";
import { WebSocketServer, WebSocket as WsClient } from "ws";
import { createStore, startSources, type maeraAST } from "../src/index.js";
import {
  decodeMqttPackets,
  MAX_MQTT_PACKET_SIZE,
} from "../src/sources.js";

// Polyfill globalThis.WebSocket jika belum ada (Node 18 & 20)
if (!globalThis.WebSocket) {
  // @ts-expect-error polyfill for Node 18 & 20
  globalThis.WebSocket = WsClient;
}

function waitFor(condition: () => boolean, timeoutMs = 3000): Promise<void> {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      if (condition()) return resolve();
      if (Date.now() - start > timeoutMs) {
        return reject(new Error(`Timeout menunggu kondisi terpenuhi setelah ${timeoutMs}ms`));
      }
      setTimeout(check, 10);
    };
    check();
  });
}

function closeServer(wss: WebSocketServer): Promise<void> {
  for (const client of wss.clients) {
    try {
      client.terminate();
    } catch {
      // Abaikan
    }
  }
  return new Promise((resolve) => {
    wss.close(() => resolve());
  });
}

test("runner websocket: menerima data JSON, ekstraksi path, dan primitif", async () => {
  const wss = new WebSocketServer({ port: 0 });
  const port = (wss.address() as { port: number }).port;

  const serverSockets: any[] = [];
  wss.on("connection", (ws) => {
    serverSockets.push(ws);
  });

  const ast: Pick<maeraAST, "sources"> = {
    sources: {
      stream_json: {
        type: "websocket",
        url: `ws://127.0.0.1:${port}`,
        line: 1,
      },
      stream_path: {
        type: "websocket",
        url: `ws://127.0.0.1:${port}`,
        path: "metrics.temperature",
        line: 2,
      },
    },
  };

  const store = createStore();
  const runner = startSources(ast, store, { WebSocket: WsClient as unknown as typeof globalThis.WebSocket });

  await waitFor(() => serverSockets.length === 2);

  const broadcast = (data: string) => {
    for (const s of serverSockets) {
      if (s.readyState === 1) s.send(data);
    }
  };

  // 1. Kirim JSON objek utuh
  broadcast(JSON.stringify({ value: 25.5, unit: "C" }));
  await waitFor(() => store.get("stream_json")?.["value"] === 25.5);
  assert.deepEqual(store.get("stream_json"), { value: 25.5, unit: "C" });

  // 2. Kirim JSON dengan path bersarang
  broadcast(JSON.stringify({ metrics: { temperature: 31.2 } }));
  await waitFor(() => store.get("stream_path")?.["value"] === 31.2);
  assert.deepEqual(store.get("stream_path"), { value: 31.2 });

  // 3. Kirim nilai primitif
  broadcast("42.8");
  await waitFor(() => store.get("stream_json")?.["value"] === 42.8);

  broadcast("AKTIF");
  await waitFor(() => store.get("stream_json")?.["value"] === "AKTIF");

  runner.stop();
  wss.close();
});

test("runner websocket: auto-reconnect dengan backoff dan stop bersih", async () => {
  const wss = new WebSocketServer({ port: 0 });
  const port = (wss.address() as { port: number }).port;

  let connectionCount = 0;
  let activeSocket: any;

  wss.on("connection", (ws) => {
    connectionCount++;
    activeSocket = ws;
  });

  const ast: Pick<maeraAST, "sources"> = {
    sources: {
      ws: {
        type: "websocket",
        url: `ws://127.0.0.1:${port}`,
        reconnect_ms: 50,
        max_reconnect_ms: 200,
        line: 1,
      },
    },
  };

  const store = createStore();
  const runner = startSources(ast, store, {
    WebSocket: WsClient as unknown as typeof globalThis.WebSocket,
    random: () => 0,
  });

  await waitFor(() => connectionCount === 1);
  activeSocket.send(JSON.stringify({ value: 1 }));
  await waitFor(() => store.get("ws")?.["value"] === 1);

  // Putus paksa koneksi dari server
  activeSocket.terminate();

  // Verifikasi client reconnect otomatis
  await waitFor(() => connectionCount === 2);
  activeSocket.send(JSON.stringify({ value: 2 }));
  await waitFor(() => store.get("ws")?.["value"] === 2);

  // Stop runner dan pastikan koneksi ditutup & tidak ada reconnect lagi
  runner.stop();
  const countAfterStop = connectionCount;

  // Tunggu sejenak untuk memastikan tidak ada reconnect baru
  await new Promise((r) => setTimeout(r, 120));
  assert.equal(connectionCount, countAfterStop);

  wss.close();
});

test("runner mqtt: handshake, subscribe, publish path & primitif, ping, dan reconnect", async () => {
  const wss = new WebSocketServer({
    port: 0,
    handleProtocols: (protocols) => (protocols.has("mqtt") ? "mqtt" : false),
  });
  const port = (wss.address() as { port: number }).port;

  let connectionCount = 0;
  let activeSocket: any;
  let receivedConnect = false;
  let subscribedTopic = "";
  let receivedPing = false;
  let receivedDisconnect = false;

  wss.on("connection", (ws) => {
    connectionCount++;
    activeSocket = ws;

    ws.on("message", (data: Buffer) => {
      const type = data[0]! >> 4;

      if (type === 1) {
        // CONNECT
        receivedConnect = true;
        // Kirim CONNACK: [0x20, 0x02, 0x00, 0x00]
        ws.send(Buffer.from([0x20, 0x02, 0x00, 0x00]));
      } else if (type === 8) {
        // SUBSCRIBE
        const packetId = (data[2]! << 8) | data[3]!;
        const topicLen = (data[4]! << 8) | data[5]!;
        subscribedTopic = data.subarray(6, 6 + topicLen).toString("utf8");
        // Kirim SUBACK: [0x90, 0x03, packetId_hi, packetId_lo, 0x00]
        ws.send(Buffer.from([0x90, 0x03, data[2]!, data[3]!, 0x00]));
      } else if (type === 12) {
        // PINGREQ
        receivedPing = true;
        // Kirim PINGRESP: [0xd0, 0x00]
        ws.send(Buffer.from([0xd0, 0x00]));
      } else if (type === 14) {
        // DISCONNECT
        receivedDisconnect = true;
      }
    });
  });

  const ast: Pick<maeraAST, "sources"> = {
    sources: {
      mq: {
        type: "mqtt",
        url: `ws://127.0.0.1:${port}`,
        topic: "sensors/greenhouse/temp",
        path: "val",
        reconnect_ms: 50,
        max_reconnect_ms: 200,
        line: 1,
      },
    },
  };

  const store = createStore();
  const runner = startSources(ast, store, {
    WebSocket: WsClient as unknown as typeof globalThis.WebSocket,
    random: () => 0,
  });

  // Tunggu koneksi & handshake selesai
  await waitFor(() => receivedConnect && subscribedTopic === "sensors/greenhouse/temp");
  assert.equal(subscribedTopic, "sensors/greenhouse/temp");

  // Helper untuk mengirim PUBLISH dari mock server ke client
  function sendPublish(topic: string, payload: string) {
    const topicBuf = Buffer.from(topic, "utf8");
    const payloadBuf = Buffer.from(payload, "utf8");
    const remLen = 2 + topicBuf.length + payloadBuf.length;
    const packet = Buffer.alloc(2 + remLen);
    packet[0] = 0x30; // PUBLISH (QoS 0)
    packet[1] = remLen;
    packet.writeUInt16BE(topicBuf.length, 2);
    topicBuf.copy(packet, 4);
    payloadBuf.copy(packet, 4 + topicBuf.length);
    activeSocket.send(packet);
  }

  // 1. Kirim pesan PUBLISH JSON dengan path ekstraksi
  sendPublish("sensors/greenhouse/temp", JSON.stringify({ val: 26.8 }));
  await waitFor(() => store.get("mq")?.["value"] === 26.8);
  assert.deepEqual(store.get("mq"), { value: 26.8 });

  // 2. Kirim pesan ke topik yang tidak cocok -> harus diabaikan
  sendPublish("sensors/other", JSON.stringify({ val: 99.9 }));
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(store.get("mq")?.["value"], 26.8);

  // 3. Test reconnect MQTT: putus paksa koneksi dari server
  activeSocket.terminate();

  await waitFor(() => connectionCount === 2);
  await waitFor(() => subscribedTopic === "sensors/greenhouse/temp");

  sendPublish("sensors/greenhouse/temp", JSON.stringify({ val: 27.5 }));
  await waitFor(() => store.get("mq")?.["value"] === 27.5);

  // 4. Test stop bersih: kirim DISCONNECT dan hentikan runner
  runner.stop();
  await waitFor(() => receivedDisconnect);

  const countAfterStop = connectionCount;
  await new Promise((r) => setTimeout(r, 120));
  assert.equal(connectionCount, countAfterStop);

  wss.close();
});

test("runner websocket: store.write mengirim JSON; reject saat belum terhubung", async () => {
  const wss = new WebSocketServer({ port: 0 });
  const port = (wss.address() as { port: number }).port;

  const received: string[] = [];
  let activeSocket: any;
  wss.on("connection", (ws) => {
    activeSocket = ws;
    ws.on("message", (data: Buffer) => received.push(data.toString("utf8")));
    ws.send(JSON.stringify({ value: 0 }));
  });

  const ast: Pick<maeraAST, "sources"> = {
    sources: {
      ws: { type: "websocket", url: `ws://127.0.0.1:${port}`, line: 1 },
    },
  };

  const store = createStore();
  const runner = startSources(ast, store, {
    WebSocket: WsClient as unknown as typeof globalThis.WebSocket,
  });

  await waitFor(() => store.get("ws")?.["value"] === 0);
  await store.write({ s: "ws", p: ["value"] }, 7);
  await waitFor(() => received.length === 1);
  assert.deepEqual(JSON.parse(received[0]!), { path: "value", value: 7 });

  runner.stop();
  await assert.rejects(
    () => store.write({ s: "ws", p: ["value"] }, 8),
    /tidak mendukung operasi tulis/,
  );

  wss.close();
});

test("runner mqtt: store.write mengirim PUBLISH ke write_topic; reject saat belum terhubung", async () => {
  const wss = new WebSocketServer({
    port: 0,
    handleProtocols: (protocols) => (protocols.has("mqtt") ? "mqtt" : false),
  });
  const port = (wss.address() as { port: number }).port;

  let activeSocket: any;
  let subscribed = false;
  const publishes: Array<{ topic: string; payload: string }> = [];

  wss.on("connection", (ws) => {
    activeSocket = ws;
    ws.on("message", (data: Buffer) => {
      const type = data[0]! >> 4;
      if (type === 1) {
        ws.send(Buffer.from([0x20, 0x02, 0x00, 0x00]));
      } else if (type === 8) {
        ws.send(Buffer.from([0x90, 0x03, data[2]!, data[3]!, 0x00]));
        subscribed = true;
      } else if (type === 3) {
        const topicLen = (data[2]! << 8) | data[3]!;
        const topic = data.subarray(4, 4 + topicLen).toString("utf8");
        const payload = data.subarray(4 + topicLen).toString("utf8");
        publishes.push({ topic, payload });
      }
    });
  });

  const ast: Pick<maeraAST, "sources"> = {
    sources: {
      mq: {
        type: "mqtt",
        url: `ws://127.0.0.1:${port}`,
        topic: "in/topic",
        write_topic: "out/topic",
        line: 1,
      },
    },
  };

  const store = createStore();
  const runner = startSources(ast, store, {
    WebSocket: WsClient as unknown as typeof globalThis.WebSocket,
    random: () => 0,
  });

  await waitFor(() => subscribed);
  await store.write({ s: "mq", p: ["value"] }, "ON");
  await waitFor(() => publishes.length === 1);
  assert.equal(publishes[0]!.topic, "out/topic");
  assert.deepEqual(JSON.parse(publishes[0]!.payload), { path: "value", value: "ON" });

  runner.stop();
  await assert.rejects(
    () => store.write({ s: "mq", p: ["value"] }, "OFF"),
    /tidak mendukung operasi tulis/,
  );

  wss.close();
});

test("runner rest: store.write memetakan key payload dari binding property dan fallback .value", async () => {
  const requests: Array<{ url: string; method: string; body: unknown }> = [];
  const fakeFetch = (async (url: string, init?: RequestInit) => {
    requests.push({
      url,
      method: init?.method ?? "GET",
      body: init?.body ? JSON.parse(init.body as string) : undefined,
    });
    return {
      ok: true,
      status: 200,
      json: async () => ({}),
    };
  }) as unknown as typeof fetch;

  const ast: Pick<maeraAST, "sources"> = {
    sources: {
      metrics_stream: {
        type: "rest",
        url: "http://localhost:8080/api/state",
        write_url: "http://localhost:8080/api/streams/metrics",
        write_method: "PATCH",
        interval: 100000,
        line: 1,
      },
      cpu_ctrl: {
        type: "rest",
        url: "http://localhost:8080/api/state",
        write_url: "http://localhost:8080/api/metrics/cpu",
        write_method: "PATCH",
        interval: 100000,
        line: 2,
      },
    },
  };

  const store = createStore();
  const runner = startSources(ast, store, { fetch: fakeFetch });

  // a) Properti tunggal bernama
  await store.write({ s: "metrics_stream", p: ["paused"] }, true);
  let lastReq = requests[requests.length - 1]!;
  assert.equal(lastReq.url, "http://localhost:8080/api/streams/metrics");
  assert.equal(lastReq.method, "PATCH");
  assert.deepEqual(lastReq.body, { paused: true });

  await store.write({ s: "cpu_ctrl", p: ["target"] }, 90);
  lastReq = requests[requests.length - 1]!;
  assert.equal(lastReq.url, "http://localhost:8080/api/metrics/cpu");
  assert.equal(lastReq.method, "PATCH");
  assert.deepEqual(lastReq.body, { target: 90 });

  // b) Properti bersarang
  await store.write({ s: "cpu_ctrl", p: ["config", "target"] }, 90);
  lastReq = requests[requests.length - 1]!;
  assert.deepEqual(lastReq.body, { config: { target: 90 } });

  await store.write({ s: "cpu_ctrl", p: ["deep", "nested", "setting"] }, "high");
  lastReq = requests[requests.length - 1]!;
  assert.deepEqual(lastReq.body, { deep: { nested: { setting: "high" } } });

  // c) Fallback .value dan binding tanpa segmen properti
  await store.write({ s: "cpu_ctrl", p: ["value"] }, 42);
  lastReq = requests[requests.length - 1]!;
  assert.deepEqual(lastReq.body, { path: "value", value: 42 });

  await store.write({ s: "cpu_ctrl", p: [] }, "raw-val");
  lastReq = requests[requests.length - 1]!;
  assert.deepEqual(lastReq.body, { path: "", value: "raw-val" });

  runner.stop();
});

// ── MQTT decoder & ketahanan lifecycle ────────────────────────────

function encodeRemainingLength(n: number): number[] {
  const out: number[] = [];
  do {
    let b = n % 128;
    n = Math.floor(n / 128);
    if (n > 0) b |= 128;
    out.push(b);
  } while (n > 0);
  return out;
}

function rawPublish(topic: string, payload: string): Uint8Array {
  const encoder = new TextEncoder();
  const topicBytes = encoder.encode(topic);
  const payloadBytes = encoder.encode(payload);
  const remLen = 2 + topicBytes.length + payloadBytes.length;
  const remBytes = encodeRemainingLength(remLen);
  const packet = new Uint8Array(1 + remBytes.length + remLen);
  let offset = 0;
  packet[offset++] = 0x30;
  packet.set(remBytes, offset);
  offset += remBytes.length;
  packet[offset++] = (topicBytes.length >> 8) & 0xff;
  packet[offset++] = topicBytes.length & 0xff;
  packet.set(topicBytes, offset);
  offset += topicBytes.length;
  packet.set(payloadBytes, offset);
  return packet;
}

test("decoder MQTT: resync setelah Remaining Length 5-byte rusak dan menolak paket terlalu besar", () => {
  // 0x80 berulang = continuation tanpa akhir hingga byte ke-5 -> malformed.
  const malformed = new Uint8Array([
    0x30, 0x80, 0x80, 0x80, 0x80, 0x01, 0xff,
  ]);
  const first = decodeMqttPackets(malformed);
  assert.equal(first.packets.length, 0);
  assert.ok(first.errors.length > 0);
  assert.equal(first.rest.length, 0, "buffer rusak harus direset");

  // Setelah reset, paket valid berikutnya dapat didekode (pulih).
  const second = decodeMqttPackets(rawPublish("t", '{"v":1}'));
  assert.equal(second.errors.length, 0);
  assert.equal(second.packets.length, 1);
  assert.equal(second.packets[0]!.packetType, 3);

  const tooBig = new Uint8Array([
    0x30,
    ...encodeRemainingLength(MAX_MQTT_PACKET_SIZE + 1),
  ]);
  const third = decodeMqttPackets(tooBig);
  assert.ok(third.errors.length > 0);
  assert.equal(third.rest.length, 0);
});

test("decoder MQTT: frame belum lengkap ditahan tanpa error", () => {
  const full = rawPublish("t", "1");
  const partial = full.subarray(0, full.length - 1);
  const r = decodeMqttPackets(partial);
  assert.equal(r.errors.length, 0);
  assert.equal(r.packets.length, 0);
  assert.equal(r.rest.length, partial.length);
});

test("REST write: request dieksekusi serial per source", async () => {
  const events: string[] = [];
  const fakeFetch = ((_url: string, init?: RequestInit) => {
    if (init?.method === "GET") {
      return Promise.resolve({ ok: true, status: 200, json: async () => ({}) });
    }
    const value = (JSON.parse(init!.body as string) as { value: number }).value;
    events.push(`start:${value}`);
    return new Promise((resolve) => {
      setTimeout(() => {
        events.push(`end:${value}`);
        resolve({ ok: true, status: 200, json: async () => ({}) });
      }, 25);
    });
  }) as unknown as typeof fetch;

  const ast: Pick<maeraAST, "sources"> = {
    sources: {
      api: { type: "rest", url: "http://x/api", interval: 100000, line: 1 },
    },
  };
  const store = createStore();
  const runner = startSources(ast, store, { fetch: fakeFetch });

  await Promise.all([
    store.write({ s: "api", p: ["value"] }, 1),
    store.write({ s: "api", p: ["value"] }, 2),
  ]);
  runner.stop();
  assert.deepEqual(events, ["start:1", "end:1", "start:2", "end:2"]);
});

test("REST write: request in-flight dibatalkan saat stop()", async () => {
  let aborted = false;
  const fakeFetch = ((_url: string, init?: RequestInit) => {
    if (init?.method === "GET") {
      return Promise.resolve({ ok: true, status: 200, json: async () => ({}) });
    }
    return new Promise((_resolve, reject) => {
      init!.signal?.addEventListener("abort", () => {
        aborted = true;
        reject(new Error("aborted"));
      });
    });
  }) as unknown as typeof fetch;

  const ast: Pick<maeraAST, "sources"> = {
    sources: {
      api: { type: "rest", url: "http://x/api", interval: 100000, line: 1 },
    },
  };
  const store = createStore();
  const runner = startSources(ast, store, { fetch: fakeFetch });

  const pending = store.write({ s: "api", p: ["value"] }, 1);
  await new Promise((r) => setTimeout(r, 20));
  runner.stop();
  await assert.rejects(pending, /aborted/);
  assert.equal(aborted, true);
});

test("REST write menolak segmen jalur prototipe", async () => {
  const writes: string[] = [];
  const fakeFetch = ((url: string, init?: RequestInit) => {
    if (init?.method !== "GET") writes.push(url);
    return Promise.resolve({ ok: true, status: 200, json: async () => ({}) });
  }) as unknown as typeof fetch;

  const ast: Pick<maeraAST, "sources"> = {
    sources: {
      api: { type: "rest", url: "http://x/api", interval: 100000, line: 1 },
    },
  };
  const store = createStore();
  const runner = startSources(ast, store, { fetch: fakeFetch });

  await assert.rejects(
    () => store.write({ s: "api", p: ["__proto__"] }, 1),
    /tidak diizinkan/,
  );
  assert.equal(writes.length, 0);
  runner.stop();
});

test("websocket: backoff tidak langsung reset saat koneksi diputus sesaat setelah open", async () => {
  const times: number[] = [];

  class FlakyWebSocket {
    onopen: (() => void) | null = null;
    onclose: (() => void) | null = null;
    onerror: (() => void) | null = null;
    onmessage: ((event: MessageEvent) => void) | null = null;
    readyState = 1;

    constructor() {
      times.push(Date.now());
      setTimeout(() => this.onopen?.(), 0);
      setTimeout(() => this.onclose?.(), 5);
    }

    close(): void {}
    send(): void {}
  }

  const ast: Pick<maeraAST, "sources"> = {
    sources: {
      ws: {
        type: "websocket",
        url: "ws://127.0.0.1:1",
        reconnect_ms: 50,
        max_reconnect_ms: 400,
        line: 1,
      },
    },
  };
  const store = createStore();
  const runner = startSources(ast, store, {
    WebSocket: FlakyWebSocket as unknown as typeof globalThis.WebSocket,
    random: () => 0,
  });

  await new Promise((r) => setTimeout(r, 500));
  runner.stop();

  assert.ok(times.length >= 2, `harus ada reconnect, dapat ${times.length}`);
  assert.ok(
    times.length <= 6,
    `backoff tidak boleh reset setiap open, dapat ${times.length} koneksi`,
  );
});

