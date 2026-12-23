import { beforeEach, describe, expect, it } from "vitest";
import { createClient } from "../src/create-client.js";
import type { WebSocketCtor } from "../src/ws-connection.js";
import { FakeWebSocket } from "./fixtures/fake-ws.js";
import { fullTweet, fullUser, miniTweet } from "./fixtures/x.js";

/** Waits for pending microtasks (resolveUrl/resolveWebSocketImpl awaits) to flush by yielding a real macrotask tick. */
async function waitForSocket(): Promise<FakeWebSocket> {
  for (let i = 0; i < 20; i++) {
    if (FakeWebSocket.instances.length > 0) return FakeWebSocket.latest();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error("socket was never constructed");
}

async function connectWithFakeSocket<T extends { connect(): Promise<void> }>(client: T): Promise<FakeWebSocket> {
  const connectPromise = client.connect();
  const socket = await waitForSocket();
  socket.triggerOpen();
  await connectPromise;
  return socket;
}

const WS = FakeWebSocket as unknown as WebSocketCtor;

interface RecordedFetch {
  url: string;
  method: string | undefined;
  headers: Record<string, string>;
  body: unknown;
}

/** Fake fetch that answers each request with the next scripted JSON body (status 200). */
function scriptedFetch(bodies: unknown[]) {
  const calls: RecordedFetch[] = [];
  const fetchImpl = (async (input: string | URL, init?: { method?: string; headers?: Record<string, string>; body?: string }) => {
    calls.push({
      url: String(input),
      method: init?.method,
      headers: init?.headers ?? {},
      body: init?.body === undefined ? undefined : JSON.parse(init.body),
    });
    const body = bodies.shift();
    return { ok: true, status: 200, text: async () => JSON.stringify(body) } as Response;
  }) as typeof fetch;
  return { fetchImpl, calls };
}

describe("per-platform event parsing/typing", () => {
  beforeEach(() => {
    FakeWebSocket.reset();
  });

  it("x: dispatches tweet.mini.update / tweet.update / tweet.deleted / profile.update to their typed events, and builds the merged `tweet` event", async () => {
    const client = createClient({ platform: "x", apiKey: "test-key", WebSocketImpl: WS, reconnect: { enabled: false } });
    const socket = await connectWithFakeSocket(client);

    const seenMiniUpdates: unknown[] = [];
    const seenMergedTweets: unknown[] = [];
    const seenProfileUpdates: unknown[] = [];
    const seenDeleted: unknown[] = [];
    client.on("tweetMiniUpdate", (t) => seenMiniUpdates.push(t));
    client.on("tweet", (t) => seenMergedTweets.push(t));
    client.on("profileUpdate", (info) => seenProfileUpdates.push(info));
    client.on("tweetDeleted", (info) => seenDeleted.push(info));

    const tweet = miniTweet({ id: "42", body: { text: "hello world", urls: [], mentions: [] } });
    socket.triggerMessage(JSON.stringify({ id: "evt1", type: "tweet.mini.update", source: "1322", tweet }));

    expect(seenMiniUpdates).toEqual([tweet]);
    expect(seenMergedTweets).toHaveLength(1);
    expect((seenMergedTweets[0] as { body: { text: string } }).body.text).toBe("hello world");

    const user = fullUser();
    socket.triggerMessage(JSON.stringify({ id: "evt2", type: "profile.update", source: "1322", user, before: user }));
    expect(seenProfileUpdates).toEqual([{ user, before: user }]);

    const deletedTweet = fullTweet({ id: "42" });
    socket.triggerMessage(JSON.stringify({ id: "evt3", type: "tweet.deleted", source: "1322", tweet: deletedTweet, deleted_at: 1700000999000 }));
    expect(seenDeleted).toEqual([{ tweet: deletedTweet, deletedAt: 1700000999000 }]);
    expect(client.merges?.get("42")?.deletedAt).toBe(1700000999000);
  });

  it("truth: dispatches raw TruthSocialPost payloads to the `post` event", async () => {
    const client = createClient({
      platform: "truth",
      apiKey: "test-key",
      wsPath: "/truth_abc123",
      wsKey: "truth-ws-key",
      WebSocketImpl: WS,
      reconnect: { enabled: false },
    });
    const socket = await connectWithFakeSocket(client);

    const posts: unknown[] = [];
    client.on("post", (p) => posts.push(p));

    const payload = {
      platform: "truth",
      username: "realDonaldTrump",
      display_name: "Donald J. Trump",
      user_avatar: "https://example.test/avatar.jpg",
      user_following: 10,
      user_followers: 1000,
      user_id: "107780257626128497",
      key: "109876543210",
      timestamp: "2026-07-28T12:00:00Z",
      seen_at: "2026-07-28T12:00:00.150Z",
      text: "Example Truth post",
    };
    socket.triggerMessage(JSON.stringify(payload));

    expect(posts).toEqual([payload]);
  });

  it("instagram: dispatches raw InstagramPost payloads to the `post` event", async () => {
    const client = createClient({
      platform: "instagram",
      apiKey: "test-key",
      wsUrl: "wss://1322.io/ig_abc123",
      wsKey: "ig-ws-key",
      WebSocketImpl: WS,
      reconnect: { enabled: false },
    });
    const socket = await connectWithFakeSocket(client);

    const posts: unknown[] = [];
    client.on("post", (p) => posts.push(p));

    const payload = {
      platform: "instagram",
      username: "natgeo",
      display_name: "National Geographic",
      user_avatar: "https://example.test/avatar.jpg",
      user_followers: 5_000_000,
      user_id: "1234",
      key: "post-1",
      timestamp: "2026-07-28T12:00:00Z",
      seen_at: "2026-07-28T12:00:00.200Z",
      text: "New reel",
      post_type: "reel",
    };
    socket.triggerMessage(JSON.stringify(payload));

    expect(posts).toEqual([payload]);
  });

  it("news: dispatches WebSocketNewsFeedPayload to the `article` event, using explicit wsPath/wsKey (no dashboard fetch needed)", async () => {
    const client = createClient({
      platform: "news",
      apiKey: "test-key",
      wsPath: "/news_459f182",
      wsKey: "news-ws-key",
      WebSocketImpl: WS,
      reconnect: { enabled: false },
    });
    const socket = await connectWithFakeSocket(client);
    expect(socket.url).toBe("wss://newsfeed.1322.io/news_459f182?key=news-ws-key");

    const articles: unknown[] = [];
    client.on("article", (a) => articles.push(a));

    const payload = {
      feed: "BBC News",
      guid: "https://www.bbc.com/news/articles/abc#0",
      url: "https://www.bbc.com/news/articles/abc",
      title: "Example headline",
      publish_time: "2026-07-28T04:52:35+00:00",
      primary_category: "News",
      categories: ["News", "World"],
      author: "BBC",
      keywords: ["example"],
      description: "desc",
      summary: "summary",
      media: [],
      full_text: "Full article body text here...",
      _event_type: "LIVE_POST",
      _sent_time: "2026-07-28T05:35:21.711178+00:00",
    };
    socket.triggerMessage(JSON.stringify(payload));

    expect(articles).toEqual([payload]);
  });

  it("binance: dispatches `binance.post` and `binance.pin.update` envelope frames to their typed events", async () => {
    const client = createClient({
      platform: "binance",
      apiKey: "test-key",
      wsPath: "/ws/0a1b2c3d",
      wsKey: "binance-ws-key",
      WebSocketImpl: WS,
      reconnect: { enabled: false },
    });
    const socket = await connectWithFakeSocket(client);
    expect(socket.url).toBe("wss://binance.1322.io/ws/0a1b2c3d?key=binance-ws-key");

    const posts: unknown[] = [];
    const pinUpdates: unknown[] = [];
    client.on("post", (p) => posts.push(p));
    client.on("pinUpdate", (p) => pinUpdates.push(p));

    const post = {
      id: "1",
      username: "CZ_Binance",
      is_reply: false,
      coin_pairs: ["BTCUSDT"],
      published_at: "2026-07-28T12:00:00Z",
      detected_at: "2026-07-28T12:00:00.180Z",
    };
    socket.triggerMessage(JSON.stringify({ type: "binance.post", data: post }));
    expect(posts).toEqual([post]);

    const pin = { username: "CZ_Binance", added: [post], detected_at: "2026-07-28T12:00:01Z" };
    socket.triggerMessage(JSON.stringify({ type: "binance.pin.update", data: pin }));
    expect(pinUpdates).toEqual([pin]);
  });

  it("youtube: dispatches upload / upgrade / deletion messages to their typed events", async () => {
    const client = createClient({
      platform: "youtube",
      wsUrl: "wss://example.test/youtube-stream",
      WebSocketImpl: WS,
      reconnect: { enabled: false },
    });
    const socket = await connectWithFakeSocket(client);

    const uploads: unknown[] = [];
    const upgrades: unknown[] = [];
    const deletions: unknown[] = [];
    client.on("upload", (m) => uploads.push(m));
    client.on("upgrade", (m) => upgrades.push(m));
    client.on("deletion", (m) => deletions.push(m));

    const upload = {
      type: "upload",
      subtype: "video",
      channel: { id: "UC123", name: "Example Channel", url: "https://youtube.com/channel/UC123" },
      video: { id: "vid1", url: "https://youtube.com/watch?v=vid1", title: "Example video" },
      images: { seed: "https://example.test/seed.jpg", chosen: "https://example.test/chosen.jpg" },
    };
    socket.triggerMessage(JSON.stringify(upload));
    expect(uploads).toEqual([upload]);

    const upgrade = { type: "upgrade", upgrade: { kind: "image", video_id: "vid1", url: "https://example.test/hq.jpg" } };
    socket.triggerMessage(JSON.stringify(upgrade));
    expect(upgrades).toEqual([upgrade]);

    const deletion = {
      type: "deletion",
      video: { id: "vid1", url: "https://youtube.com/watch?v=vid1" },
      channel: { id: "UC123", name: "Example Channel", url: "https://youtube.com/channel/UC123" },
    };
    socket.triggerMessage(JSON.stringify(deletion));
    expect(deletions).toEqual([deletion]);

    // YouTube REST is documented at 1322.io/docs/youtube but not wrapped by this client yet.
    expect(() => client.track()).toThrow(/not wrapped/);
    expect(() => client.untrack()).toThrow(/not wrapped/);
    expect(() => client.list()).toThrow(/not wrapped/);
  });

  it("tiktok: reads the stream path from GET /v1/ws/status, sends the WS key as a header (never the API key), and dispatches each frame type", async () => {
    const { fetchImpl, calls } = scriptedFetch([
      { enabled: true, path: "/ws/0123456789abcdef0123456789abcdef", current_connections: 0, unique_ips: 0, max_connections: 16, max_per_ip: 8 },
    ]);
    const client = createClient({
      platform: "tiktok",
      apiKey: "tt-api-key",
      wsKey: "tt-ws-key",
      fetchImpl,
      WebSocketImpl: WS,
      reconnect: { enabled: false },
    });
    const socket = await connectWithFakeSocket(client);

    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe("https://tiktok.1322.io/v1/ws/status");
    expect(calls[0]!.headers["X-API-Key"]).toBe("tt-api-key");
    expect(socket.url).toBe("wss://tiktok.1322.io/ws/0123456789abcdef0123456789abcdef");
    expect(socket.url).not.toContain("key=");
    expect(socket.options?.headers).toEqual({ "X-WS-Key": "tt-ws-key" });

    const seen: Record<string, unknown[]> = { upload: [], repost: [], liveStarted: [], liveEnded: [], mediaReady: [] };
    client.on("upload", (e) => seen.upload!.push(e));
    client.on("repost", (e) => seen.repost!.push(e));
    client.on("liveStarted", (e) => seen.liveStarted!.push(e));
    client.on("liveEnded", (e) => seen.liveEnded!.push(e));
    client.on("mediaReady", (e) => seen.mediaReady!.push(e));

    const account = { username: "examplecreator", display_name: "Example Creator", sec_uid: "MS4wLjABAAAA-example" };
    const upload = {
      schema: "1322.tiktok.event.v1",
      event_id: "01J9Z8QX4T7C2V1M0K3R5B6N7P",
      sequence: 4821,
      type: "tiktok.upload.created",
      platform: "tiktok",
      account,
      object: {
        video_id: "7300000000000000000",
        url: "https://www.tiktok.com/@examplecreator/video/7300000000000000000",
        kind: "video",
        description: "studio day @friendcreator #launch",
        hashtags: ["launch"],
        mentions: ["friendcreator"],
        duration: 27,
      },
      occurred_at: "2026-10-15T14:03:11Z",
      observed_at: "2026-10-15T14:03:12Z",
      delivery: { mode: "live_only" },
    };
    const repost = {
      ...upload,
      event_id: "01J9Z8QX4T7C2V1M0K3R5B6N7Q",
      type: "tiktok.repost.created",
      object: { video_id: "7300000000000000001", url: "https://www.tiktok.com/@other/video/7300000000000000001", original_author: { username: "othercreator" } },
      occurred_at: null,
    };
    const liveStarted = {
      ...upload,
      event_id: "01J9Z8QX4T7C2V1M0K3R5B6N7R",
      type: "tiktok.live.started",
      object: { room_id: "7400000000000000000" },
      occurred_at: null,
    };
    const liveEnded = { ...liveStarted, event_id: "01J9Z8QX4T7C2V1M0K3R5B6N7S", type: "tiktok.live.ended" };
    const mediaReady = {
      schema: "1322.tiktok.media.v1",
      event_id: upload.event_id,
      type: "tiktok.media.ready",
      platform: "tiktok",
      observed_at: "2026-10-15T14:03:20Z",
      object: { video_id: "7300000000000000000", media_url: "https://tiktok.1322.io/v1/media/7300000000000000000.mp4?exp=1&sig=example" },
    };

    for (const frame of [upload, repost, liveStarted, liveEnded, mediaReady]) {
      socket.triggerMessage(JSON.stringify(frame));
    }

    expect(seen.upload).toEqual([upload]);
    expect(seen.repost).toEqual([repost]);
    expect(seen.liveStarted).toEqual([liveStarted]);
    expect(seen.liveEnded).toEqual([liveEnded]);
    expect(seen.mediaReady).toEqual([mediaReady]);
  });

  it("tiktok: uses an explicit wsPath without a REST call, and track/untrack send the documented bodies", async () => {
    const { fetchImpl, calls } = scriptedFetch([
      { status: "ok", message: "Now tracking examplecreator", track_id: "trk_8f21", username: "examplecreator", sec_uid: "MS4wLjABAAAA", tracked: ["examplecreator"], current: 1, max_accounts: 5 },
      { status: "ok", message: "Now tracking", track_id: "trk_44c0", username: "anothercreator", sec_uid: "MS4wLjABAAAB", tracked: ["examplecreator", "anothercreator"], current: 2, max_accounts: 5 },
      { status: "ok", message: "Stopped tracking", track_id: "trk_8f21", username: "examplecreator", current: 1, max_accounts: 5 },
    ]);
    const client = createClient({
      platform: "tiktok",
      apiKey: "tt-api-key",
      wsKey: "tt-ws-key",
      wsPath: "ws/fedcba9876543210fedcba9876543210",
      fetchImpl,
      WebSocketImpl: WS,
      reconnect: { enabled: false },
    });
    const socket = await connectWithFakeSocket(client);
    expect(socket.url).toBe("wss://tiktok.1322.io/ws/fedcba9876543210fedcba9876543210");
    expect(calls).toHaveLength(0);

    await client.track("examplecreator");
    await client.track({ sec_uid: "MS4wLjABAAAB" });
    await client.untrack({ track_id: "trk_8f21" });

    expect(calls.map((c) => [c.method, c.url, c.body])).toEqual([
      ["POST", "https://tiktok.1322.io/v1/track", { username: "examplecreator" }],
      ["POST", "https://tiktok.1322.io/v1/track", { sec_uid: "MS4wLjABAAAB" }],
      ["POST", "https://tiktok.1322.io/v1/untrack", { track_id: "trk_8f21" }],
    ]);
    expect(calls.every((c) => c.headers["X-API-Key"] === "tt-api-key")).toBe(true);
  });

  it("fomo: builds ws_url?key=ws_key from GET /v1/dashboard, skips PONG, and dispatches the status frame and every op", async () => {
    const { fetchImpl, calls } = scriptedFetch([
      { ws_url: "wss://fomo.1322.io/fomo_0a1b2c", ws_key: "fomo-key", ws_enabled: true },
    ]);
    const client = createClient({ platform: "fomo", apiKey: "fomo-key", fetchImpl, WebSocketImpl: WS, reconnect: { enabled: false } });
    const socket = await connectWithFakeSocket(client);

    expect(calls[0]!.url).toBe("https://fomo.1322.io/v1/dashboard");
    expect(calls[0]!.headers["X-Api-Key"]).toBe("fomo-key");
    expect(socket.url).toBe("wss://fomo.1322.io/fomo_0a1b2c?key=fomo-key");
    expect(socket.options).toBeUndefined();

    const errors: unknown[] = [];
    const seen: Record<string, unknown[]> = {};
    const record = (name: string) => (e: unknown) => {
      (seen[name] ??= []).push(e);
    };
    client.on("error", (e) => errors.push(e));
    client.on("liveModeActivated", record("liveModeActivated"));
    client.on("thesis", record("thesis"));
    client.on("trade", record("trade"));
    client.on("tokenVerified", record("tokenVerified"));
    client.on("newAccount", record("newAccount"));
    client.on("multiUser", record("multiUser"));
    client.on("listing", record("listing"));
    client.on("milestone", record("milestone"));
    client.on("profileUpdate", record("profileUpdate"));

    const status = { status: "LIVE_MODE_ACTIVATED", platform: "fomo" };
    const coin = { networkId: 1399811149, network: "solana", address: "Exmp1eCoinMint4Fake9aBcDeFgHjKmNpQrStUvWxYz", symbol: "EXMPL" };
    const user = { id: "8b3f1d2e-4a6c-4e9b-a1d7-2f5c9e0b3a48", username: "exampletrader", displayName: "Example Trader" };
    const envelope = (op: string, id: string, d: Record<string, unknown>) => ({ v: 1, t: "account", op, id, ts: 1760537001412, d: { platform: "fomo", ...d } });
    const thesis = envelope("thesis", "fomo:thesis:1", { author: user, coin, thesis: { id: "1", text: "Adding here.", createdAt: 1760537000981 } });
    const trade = envelope("trade", "fomo:trade:1", { side: "buy", kind: "swap", user, coin, trade: { usdAmount: "2500", priceUsd: "0.00412", isFirstBuy: true } });
    const verified = envelope("token_verified", "fomo:verified:1", { coin, verifiedAt: 1760537190000 });
    const newAccount = envelope("new_account", "fomo:join:1", { user, wallets: { solana: "NewWa11etFake" }, smartFollowerCount: 12 });
    const multiUser = envelope("multi_user", "fomo:feed:1", { kind: "multi_user_buy", coin, body: {} });
    const listing = envelope("listing", "fomo:feed:2", { kind: "new_token_listing", coin, body: {} });
    const milestone = envelope("milestone", "fomo:feed:3", { kind: "user_trade_profit_milestone", user, body: {} });
    const profileUpdate = envelope("profile_update", "fomo:profile:1", {
      user: { ...user, username: "newhandle" },
      changes: { username: "newhandle" },
      previous: { username: "exampletrader" },
      observedAt: 1760537501225,
    });

    socket.triggerMessage(JSON.stringify(status));
    socket.triggerMessage("PONG");
    for (const frame of [thesis, trade, verified, newAccount, multiUser, listing, milestone, profileUpdate]) {
      socket.triggerMessage(JSON.stringify(frame));
    }

    expect(errors).toEqual([]);
    expect(seen).toEqual({
      liveModeActivated: [status],
      thesis: [thesis],
      trade: [trade],
      tokenVerified: [verified],
      newAccount: [newAccount],
      multiUser: [multiUser],
      listing: [listing],
      milestone: [milestone],
      profileUpdate: [profileUpdate],
    });
  });

  it("fomo: appends the key to an explicit wsUrl, and the REST helpers use the documented methods and bodies", async () => {
    const { fetchImpl, calls } = scriptedFetch([
      { status: "ok", user: { id: "u1", handle: "exampletrader" } },
      { removed: true },
      { status: "ok", coin: { network_id: 8453, address: "0x00000000000000000000000000000000000000b2", network: "base" } },
      { removed: true },
      { feeds: ["verified_all", "listings"], available: ["joins", "verified_all", "listings", "multi_user", "milestones", "large_trades"] },
      { filters: { min_trade_usd: 500, trade_sides: ["buy"], user_events: ["thesis", "trade"] } },
      { users: [], coins: [], feeds: [], limits: { users: 10, coins: 10 } },
    ]);
    const client = createClient({
      platform: "fomo",
      apiKey: "fomo-key",
      wsUrl: "wss://fomo.1322.io/fomo_0a1b2c",
      fetchImpl,
      WebSocketImpl: WS,
      reconnect: { enabled: false },
    });
    const socket = await connectWithFakeSocket(client);
    expect(socket.url).toBe("wss://fomo.1322.io/fomo_0a1b2c?key=fomo-key");
    expect(calls).toHaveLength(0);

    await client.trackUser("exampletrader");
    await client.untrackUser("exampletrader");
    await client.trackCoin("base:0x00000000000000000000000000000000000000b2");
    await client.untrackCoin("base:0x00000000000000000000000000000000000000b2");
    await client.setFeeds(["verified_all", "listings"]);
    await client.setFilters({ min_trade_usd: 500, trade_sides: ["buy"] });
    await client.list();

    expect(calls.map((c) => [c.method, c.url, c.body])).toEqual([
      ["POST", "https://fomo.1322.io/v1/users", { input: "exampletrader" }],
      ["DELETE", "https://fomo.1322.io/v1/users", { input: "exampletrader" }],
      ["POST", "https://fomo.1322.io/v1/coins", { input: "base:0x00000000000000000000000000000000000000b2" }],
      ["DELETE", "https://fomo.1322.io/v1/coins", { input: "base:0x00000000000000000000000000000000000000b2" }],
      ["PUT", "https://fomo.1322.io/v1/feeds", { feeds: ["verified_all", "listings"] }],
      ["PUT", "https://fomo.1322.io/v1/filters", { min_trade_usd: 500, trade_sides: ["buy"] }],
      ["GET", "https://fomo.1322.io/v1/tracked", undefined],
    ]);
  });
});
