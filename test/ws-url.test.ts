import { beforeEach, describe, expect, it } from "vitest";
import { createClient } from "../src/create-client.js";
import { ConfigError } from "../src/errors.js";
import type { WebSocketCtor } from "../src/ws-connection.js";
import { withWsKey } from "../src/ws-url.js";
import { FakeWebSocket } from "./fixtures/fake-ws.js";

// The final WebSocket URL, the handshake headers and the REST call behind
// them, for every source. Responses are in the documented shape
// (https://1322.io/docs); every key is a placeholder.

const API_KEY = "rest-api-key";
const WS = FakeWebSocket as unknown as WebSocketCtor;

interface Call {
  method: string | undefined;
  url: string;
  headers: Record<string, string>;
}

/** Fake fetch keyed by full URL, so a call to the wrong endpoint fails the test. */
function api(routes: Record<string, unknown>) {
  const calls: Call[] = [];
  const fetchImpl = (async (input: string | URL, init?: { method?: string; headers?: Record<string, string> }) => {
    calls.push({ method: init?.method, url: String(input), headers: init?.headers ?? {} });
    const body = routes[String(input)];
    if (body === undefined) throw new Error(`unexpected request: ${String(input)}`);
    return { ok: true, status: 200, text: async () => JSON.stringify(body) } as Response;
  }) as typeof fetch;
  return { fetchImpl, calls };
}

/** Connects and returns every socket the client opened. */
async function open(client: { connect(): Promise<void> }, sockets = 1): Promise<FakeWebSocket[]> {
  const done = client.connect();
  for (let i = 0; i < 50 && FakeWebSocket.instances.length < sockets; i++) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  FakeWebSocket.instances.forEach((socket) => socket.triggerOpen());
  await done;
  return FakeWebSocket.instances;
}

function keyParams(url: string): string[] {
  return new URL(url).searchParams.getAll("key");
}

const common = { WebSocketImpl: WS, reconnect: { enabled: false } };

const INSTAGRAM_DASHBOARD = {
  cached_at: 1766448000,
  server_id: "1000000000000000001",
  status: "active",
  is_lifetime: false,
  expires_at: 1769040000,
  days_remaining: 30,
  max_tracked: 5,
  current_tracked: 1,
  remaining_slots: 4,
  rpm: 60,
  ws_enabled: true,
  ws_url: "wss://1322.io/ig_0a1b2c3d",
  ws_key: "ig-ws-key",
  discord_enabled: false,
  tracked: [{ handle: "examplebrand", display_name: "Example Brand", added_at: "2026-12-01T00:00:00Z" }],
};

const TRUTH_DASHBOARD = {
  cached_at: "2026-12-23T00:00:00Z",
  server_id: "1000000000000000001",
  status: "active",
  is_lifetime: false,
  expires_at: 1769040000,
  days_remaining: 30,
  max_tracked: 5,
  current_tracked: 1,
  remaining_slots: 4,
  rpm: 60,
  ws_enabled: true,
  ws_url: "wss://truth.1322.io/truth_0a1b2c",
  ws_key: "truth-ws-key",
  discord_enabled: false,
  tracked: [{ handle: "examplecampaign", display_name: "Example", uid: "1", added_at: "2026-12-01T00:00:00Z" }],
};

const BINANCE_WS_STATUS = {
  tenant_id: "example",
  ws_enabled: true,
  ws_key: "ws_example",
  ws_path: "/ws/0a1b2c3d",
  ws_url: "wss://binance.1322.io/ws/0a1b2c3d?key=ws_example",
};

const BINANCE_DASHBOARD = {
  tenant_id: "example",
  name: "Example",
  max_tracked: 5,
  tracked_count: 1,
  expires_at: "2027-01-22T00:00:00Z",
  ws_enabled: true,
  discord_enabled: false,
  default_channel: "",
  tracked: [{ username: "examplecrypto", square_uid: "abc", display_name: "Example", added_at: "2026-12-01T00:00:00Z" }],
};

const NEWS_DASHBOARD = {
  cached_at: "2026-12-23T00:00:00Z",
  server_id: "1000000000000000001",
  status: "active",
  is_lifetime: false,
  expires_at: 1769040000,
  days_remaining: 30,
  max_feeds: 30,
  current_feeds: 1,
  remaining_slots: 29,
  ws_enabled: true,
  ws_url: "wss://newsfeed.1322.io/news_0a1b2c3d",
  ws_key: "news-ws-key",
  discord_enabled: false,
  feeds: [{ name: "BBC News", subscribed_at: "" }],
  available_feeds: ["BBC News", "NYPost"],
};

describe("WebSocket URL and headers per source", () => {
  beforeEach(() => {
    FakeWebSocket.reset();
  });

  it("x: one fixed URL per stream, each with its own key", async () => {
    const { fetchImpl, calls } = api({});
    const client = createClient({ platform: "x", tier: "hybrid", apiKey: API_KEY, ultimateApiKey: "ultimate-key", fetchImpl, ...common });
    const sockets = await open(client, 2);
    expect(sockets.map((s) => s.url).sort()).toEqual([
      `wss://ws.normal.1322.io/ws/normal?token=${API_KEY}`,
      "wss://ws.ultimate.1322.io/ws/ultimate?token=ultimate-key",
    ]);
    expect(calls).toEqual([]);
  });

  it("instagram: ws_url plus ws_key from GET /v1/dashboard, never /IG and never the API key", async () => {
    const { fetchImpl, calls } = api({ "https://1322.io/v1/dashboard": INSTAGRAM_DASHBOARD });
    const [socket] = await open(createClient({ platform: "instagram", apiKey: API_KEY, fetchImpl, ...common }));

    expect(calls).toEqual([{ method: "GET", url: "https://1322.io/v1/dashboard", headers: expect.objectContaining({ "X-API-Key": API_KEY }) }]);
    expect(socket!.url).toBe("wss://1322.io/ig_0a1b2c3d?key=ig-ws-key");
    expect(keyParams(socket!.url)).toEqual(["ig-ws-key"]);
    expect(socket!.url).not.toContain(API_KEY);
    expect(socket!.options).toBeUndefined();
  });

  it("instagram: an explicit wsUrl needs no REST call; wsKey is added once", async () => {
    const { fetchImpl, calls } = api({});
    const base = { platform: "instagram" as const, apiKey: API_KEY, fetchImpl, ...common };
    await open(createClient({ ...base, wsUrl: "wss://1322.io/ig_0a1b2c3d", wsKey: "ig ws+key" }));
    await open(createClient({ ...base, wsUrl: "wss://1322.io/ig_0a1b2c3d?key=copied", wsKey: "ig-ws-key" }), 2);
    await open(createClient({ ...base, wsUrl: "wss://proxy.example.test/ig" }), 3);
    expect(FakeWebSocket.instances.map((s) => s.url)).toEqual([
      "wss://1322.io/ig_0a1b2c3d?key=ig%20ws%2Bkey",
      "wss://1322.io/ig_0a1b2c3d?key=copied",
      "wss://proxy.example.test/ig",
    ]);
    expect(calls).toEqual([]);
  });

  it("truth: ws_url plus ws_key from GET /v1/dashboard when only apiKey is given", async () => {
    const { fetchImpl, calls } = api({ "https://truth.1322.io/v1/dashboard": TRUTH_DASHBOARD });
    const [socket] = await open(createClient({ platform: "truth", apiKey: API_KEY, fetchImpl, ...common }));
    expect(calls.map((c) => c.headers["X-Api-Key"])).toEqual([API_KEY]);
    expect(socket!.url).toBe("wss://truth.1322.io/truth_0a1b2c?key=truth-ws-key");
    expect(socket!.options).toBeUndefined();
  });

  it("truth: a wsPath without wsKey reads the WS key instead of sending the API key", async () => {
    const { fetchImpl } = api({ "https://truth.1322.io/v1/dashboard": TRUTH_DASHBOARD });
    const [socket] = await open(createClient({ platform: "truth", apiKey: API_KEY, wsPath: "truth_mine", fetchImpl, ...common }));
    expect(socket!.url).toBe("wss://truth.1322.io/truth_mine?key=truth-ws-key");
  });

  it("truth: explicit wsPath and wsKey need no REST call", async () => {
    const { fetchImpl, calls } = api({});
    const [socket] = await open(createClient({ platform: "truth", apiKey: API_KEY, wsPath: "/truth_mine", wsKey: "mine", fetchImpl, ...common }));
    expect(socket!.url).toBe("wss://truth.1322.io/truth_mine?key=mine");
    expect(calls).toEqual([]);
  });

  it("binance: ws_path plus ws_key from GET /v1/ws/status, with the key once", async () => {
    const { fetchImpl, calls } = api({ "https://binance.1322.io/v1/ws/status": BINANCE_WS_STATUS });
    const [socket] = await open(createClient({ platform: "binance", apiKey: API_KEY, fetchImpl, ...common }));
    expect(calls).toHaveLength(1);
    expect(calls[0]!.headers["X-Api-Key"]).toBe(API_KEY);
    expect(socket!.url).toBe("wss://binance.1322.io/ws/0a1b2c3d?key=ws_example");
    expect(keyParams(socket!.url)).toEqual(["ws_example"]);
    expect(socket!.options).toBeUndefined();
  });

  it("binance: ws_url of /v1/ws/status passed as wsUrl keeps its single key", async () => {
    const { fetchImpl } = api({});
    const [socket] = await open(
      createClient({ platform: "binance", apiKey: API_KEY, wsUrl: BINANCE_WS_STATUS.ws_url, wsKey: BINANCE_WS_STATUS.ws_key, fetchImpl, ...common })
    );
    expect(socket!.url).toBe(BINANCE_WS_STATUS.ws_url);
  });

  it("news: ws_url plus ws_key from GET /v1/dashboard", async () => {
    const { fetchImpl, calls } = api({ "https://newsfeed.1322.io/v1/dashboard": NEWS_DASHBOARD });
    const [socket] = await open(createClient({ platform: "news", apiKey: API_KEY, fetchImpl, ...common }));
    expect(calls).toHaveLength(1);
    expect(calls[0]!.headers["X-Api-Key"]).toBe(API_KEY);
    expect(socket!.url).toBe("wss://newsfeed.1322.io/news_0a1b2c3d?key=news-ws-key");
    expect(keyParams(socket!.url)).toEqual(["news-ws-key"]);
    expect(socket!.options).toBeUndefined();
  });

  it("youtube: the given wsUrl, with no headers and no API key", async () => {
    const wsUrl = "wss://youtube.1322.io/yt_0a1b2c?key=yt-ws-key";
    const [socket] = await open(createClient({ platform: "youtube", apiKey: API_KEY, wsUrl, ...common }));
    expect(socket!.url).toBe(wsUrl);
    expect(socket!.options).toBeUndefined();
  });

  it("tiktok: path from GET /v1/ws/status, WS key only in the X-WS-Key header", async () => {
    const { fetchImpl, calls } = api({ "https://tiktok.1322.io/v1/ws/status": { enabled: true, path: "/ws/0123456789abcdef0123456789abcdef" } });
    const [socket] = await open(createClient({ platform: "tiktok", apiKey: API_KEY, wsKey: "tt-ws-key", fetchImpl, ...common }));
    expect(calls[0]!.headers["X-API-Key"]).toBe(API_KEY);
    expect(socket!.url).toBe("wss://tiktok.1322.io/ws/0123456789abcdef0123456789abcdef");
    expect(socket!.options?.headers).toEqual({ "X-WS-Key": "tt-ws-key" });
  });

  it("fomo: ws_url plus the one key from GET /v1/dashboard", async () => {
    const { fetchImpl } = api({ "https://fomo.1322.io/v1/dashboard": { ws_url: "wss://fomo.1322.io/fomo_0a1b2c", ws_key: API_KEY, ws_enabled: true } });
    const [socket] = await open(createClient({ platform: "fomo", apiKey: API_KEY, fetchImpl, ...common }));
    expect(socket!.url).toBe(`wss://fomo.1322.io/fomo_0a1b2c?key=${API_KEY}`);
  });

  it("an account without WebSocket delivery gets a clear error and no socket", async () => {
    const off = { ws_enabled: false, ws_url: "", ws_key: "", ws_path: "" };
    const { fetchImpl } = api({
      "https://1322.io/v1/dashboard": off,
      "https://truth.1322.io/v1/dashboard": off,
      "https://newsfeed.1322.io/v1/dashboard": off,
      "https://binance.1322.io/v1/ws/status": off,
    });
    const base = { apiKey: API_KEY, fetchImpl, ...common };
    const clients: Array<{ connect(): Promise<void> }> = [
      createClient({ platform: "instagram", ...base }),
      createClient({ platform: "truth", ...base }),
      createClient({ platform: "news", ...base }),
      createClient({ platform: "binance", ...base }),
    ];
    for (const client of clients) await expect(client.connect()).rejects.toThrow(ConfigError);
    expect(FakeWebSocket.instances).toEqual([]);
  });

  it("list() returns names from the documented dashboard rows (Binance Square, News)", async () => {
    const { fetchImpl } = api({
      "https://binance.1322.io/v1/dashboard": BINANCE_DASHBOARD,
      "https://newsfeed.1322.io/v1/dashboard": NEWS_DASHBOARD,
    });
    expect(await createClient({ platform: "binance", apiKey: API_KEY, fetchImpl }).list()).toEqual(["examplecrypto"]);
    expect(await createClient({ platform: "news", apiKey: API_KEY, fetchImpl }).list()).toEqual(["BBC News"]);
  });

  it("withWsKey keeps other query parameters and never adds a second key", () => {
    expect(withWsKey("wss://example.test/a?b=1", "k&v")).toBe("wss://example.test/a?b=1&key=k%26v");
    expect(withWsKey("wss://example.test/a?key=old", "new")).toBe("wss://example.test/a?key=old");
  });
});
