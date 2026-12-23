# 1322-client

[![License: MIT](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](LICENSE) [![Built for 1322.io](https://img.shields.io/badge/built%20for-1322.io-3b82f6?style=flat-square)](https://1322.io/docs)

TypeScript/JavaScript client for the real-time feeds of 1322 Monitors ([1322.io](https://1322.io)), covering all eight sources: X (Twitter), Truth Social, Instagram, YouTube, TikTok, Binance Square, News and FOMO. It gives every source the same `createClient()` / `connect()` / `on()` shape, with typed events, automatic reconnect and the tracked-list REST calls. Install it from npm with `npm install 1322-client` (Node 18+, ESM and CommonJS). Maintained by 1322 Monitors.

Each source has its own WebSocket feed and key, managed in one dashboard. A client you create here talks to one source with that source's key; create one client per source you use. TikTok and FOMO are in version 0.2.0 and later.

The client streams over each source's WebSocket, so your plan needs WebSocket delivery on every source you connect. It is included in X, Instagram and FOMO plans. On Truth Social it is a paid add-on (+$150/month), and on YouTube, TikTok, Binance Square and News a paid add-on (+$100/month); a Pack includes it on every source. See [1322.io/pricing](https://1322.io/pricing).

Standard X delivery runs 150-250ms from publication on X, measured daily; selected X Ultimate accounts average ~100ms, measured. Truth Social's regular lanes run 150-250ms, and its @realDonaldTrump and @WhiteHouse priority lanes ~50ms average from the moment a post goes public. Instagram runs at a ~350ms median from the moment a post goes public on Instagram. YouTube uploads and Shorts, Binance Square posts, and TikTok uploads, reposts and go-lives arrive sub-second from the moment they go public or live; a TikTok live end follows once it is confirmed. FOMO events arrive within seconds. News delivery is sub-second from the moment the article is publicly available; an outlet's own publish time can be earlier than that moment, so 1322 clocks News from public availability. Plans from $79/month (FOMO Lite); X from $250/month for 100 accounts. A one-day evaluation is available on request, reviewed by the team, no card.

Full endpoint and payload reference: **[1322.io/docs](https://1322.io/docs)**.

## Install

From npm:

```bash
npm install 1322-client
```

Or straight from GitHub, if you want the unreleased `main`:

```bash
npm install git+https://github.com/1322monitors/1322-client.git
```

(The shorter `npm install github:1322monitors/1322-client` form works too, but npm
resolves it to an SSH git URL by default -- it'll fail with a confusing
`Permission denied (publickey)` error on any machine without an SSH key
registered on GitHub. The `git+https://` form above always works.)

Requires Node.js 18+. Ships both ESM and CommonJS builds with bundled
`.d.ts` types. Run it on your own server: your API key is private, and the
REST endpoints are not built for cross-origin (CORS) browser requests.

## Quick start

```ts
import { createClient } from "1322-client";

const client = createClient({ platform: "x", apiKey: "YOUR_API_KEY_HERE" });

client.on("tweet", (tweet) => {
  console.log(`@${tweet.author.handle}: ${tweet.body.text}`);
});

await client.connect();
```

`platform` selects which of the eight clients you get back, and TypeScript
narrows the config fields, event names, and payload types to match --
`client.on("tweet", ...)` only exists (and is only typed as a merged X tweet)
when `platform: "x"`.

## Sources

Every client exposes the same shape: `connect()`, `disconnect()`,
`isConnected()`, `on()` / `off()` / `once()`, and the lifecycle events `open`,
`close`, `error`, `reconnecting`, `message`. What differs per source is the
data events and the management (`track()` / `untrack()` / `list()`) methods,
because each source has its own documented API.

| Source | `platform` value | Data events | `track()` / `untrack()` / `list()` | Docs |
| --- | --- | --- | --- | --- |
| X (Twitter) | `"x"` | `tweetMiniUpdate`, `tweetUpdate`, `tweetExpanded`, `tweetFull`, `tweetDeleted`, `profileUpdate`, `profilePinned`, `profileUnpinned`, `followingUpdate`, and merged `tweet` | Yes (`GET` / `POST` / `DELETE /v1/tracked`) | [1322.io/docs/x](https://1322.io/docs/x) |
| Truth Social | `"truth"` | `post` | Yes (`POST /v1/track`, `POST /v1/untrack`, `GET /v1/list`) | [1322.io/docs/truth](https://1322.io/docs/truth) |
| Instagram | `"instagram"` | `post` | Yes (`POST /v1/track`, `POST /v1/untrack`, `GET /v1/list`) | [1322.io/docs/instagram](https://1322.io/docs/instagram) |
| YouTube | `"youtube"` | `upload`, `upgrade`, `deletion` | Not wrapped yet -- see [YouTube](#youtube) | [1322.io/docs/youtube](https://1322.io/docs/youtube) |
| Binance Square | `"binance"` | `post`, `pinUpdate` | Yes (`POST /v1/track`, `POST /v1/untrack`; `list()` returns the usernames from `GET /v1/dashboard`) | [1322.io/docs/binance](https://1322.io/docs/binance) |
| News | `"news"` | `article` | Yes, as subscribe/unsubscribe to named feeds (`POST /v1/subscribe`, `POST /v1/unsubscribe`; `list()` returns the feed names from `GET /v1/dashboard`) | [1322.io/docs/news](https://1322.io/docs/news) |
| TikTok | `"tiktok"` | `upload`, `repost`, `liveStarted`, `liveEnded`, `mediaReady` | Yes (`POST /v1/track`, `POST /v1/untrack`, `GET /v1/list`) | [1322.io/docs/tiktok](https://1322.io/docs/tiktok) |
| FOMO | `"fomo"` | `liveModeActivated`, `thesis`, `trade`, `tokenVerified`, `newAccount`, `multiUser`, `listing`, `milestone`, `profileUpdate` | Users and coins: `trackUser()` / `untrackUser()`, `trackCoin()` / `untrackCoin()` (`POST` / `DELETE /v1/users` and `/v1/coins`); `list()` reads `GET /v1/tracked` | [1322.io/docs/fomo](https://1322.io/docs/fomo) |

Extra REST helpers: X has `keys()`, `getTweet(id, { full, expanded })`,
`resolveUsername()` and `health()`; Truth Social has `dashboard()`,
`health()`, `status()` and `limits()`; Instagram has `dashboard()`,
`health()` and `limits()`; Binance Square has `dashboard()` and `wsStatus()`;
News has `dashboard()`; TikTok has `dashboard()`, `status()`, `limits()`,
`wsStatus()` and `health()`; FOMO has `dashboard()`, `setFeeds()`,
`setFilters()` and `wsStatus()`.

### WebSocket URLs and keys

Most sources give the WebSocket its own key, separate from the API key. The
client reads both the URL and the WS key for you where it can:

| Source | Final URL | WebSocket key | Where the client gets it |
| --- | --- | --- | --- |
| X | `wss://ws.normal.1322.io/ws/normal`, `wss://ws.ultimate.1322.io/ws/ultimate` | the API key of that stream | `apiKey` / `ultimateApiKey` |
| Truth Social | `wss://truth.1322.io/{ws_path}?key={ws_key}` | separate WS key | `GET /v1/dashboard` |
| Instagram | `wss://1322.io/{your path}?key={ws_key}` | separate WS key | `GET /v1/dashboard` |
| YouTube | `wss://youtube.1322.io/{ws_path}?key={ws_key}` | separate WS key | you pass `wsUrl` |
| Binance Square | `wss://binance.1322.io/{ws_path}?key={ws_key}` | separate WS key | `GET /v1/ws/status` |
| News | `wss://newsfeed.1322.io/{your path}?key={ws_key}` | separate WS key | `GET /v1/dashboard` |
| TikTok | `wss://tiktok.1322.io/ws/{id}`, key in the `X-WS-Key` header | separate WS key | you pass `wsKey`; path from `GET /v1/ws/status` |
| FOMO | `wss://fomo.1322.io/{your path}?key={key}` | the API key | `GET /v1/dashboard` |

On Truth Social, Instagram, Binance Square, News and FOMO you can skip the
REST call by passing `wsUrl`: Copy URL on the Workspace page of your
[dashboard](https://1322.io/dashboard) gives the complete URL with the key in
it. On the first four, a `wsUrl` that has no `key` parameter gets `wsKey`
added when you set it; without `wsKey` the URL is used exactly as you wrote
it.

## Examples

Every example below uses a placeholder key and fictional accounts. Never
commit a real key -- copy [`.env.example`](.env.example) to `.env` and load
your keys from environment variables instead.

### X (Twitter)

```ts
import { createClient } from "1322-client";

const client = createClient({
  platform: "x",
  apiKey: "YOUR_API_KEY_HERE",
  tier: "normal", // "normal" | "ultimate" | "hybrid" (see below)
});

// The additive-merged, deduplicated view of a tweet -- recommended for most
// consumers. Fires again every time a richer stage (mini -> update ->
// expanded -> full) arrives for the same tweet id.
client.on("tweet", (tweet) => {
  console.log(tweet.id, tweet.type, tweet.body.text, tweet.media.images);
});

// Or handle each documented stage/event individually:
client.on("tweetDeleted", ({ tweet, deletedAt }) => {
  console.log("deleted:", tweet.id, deletedAt); // deletedAt is the frame's deleted_at
});

client.on("reconnecting", ({ attempt, delayMs }) => {
  console.log(`reconnecting (attempt ${attempt}) in ${delayMs}ms`);
});

await client.connect();

// Management API
await client.track(["exampledesk", "examplefounder"]); // comma-joined, resolved server-side
await client.list();
```

Each X stream has its own key: the normal key for the normal stream, the
ultimate key for the ultimate stream (`GET /v1/keys`, wrapped as `keys()`,
lists both on a hybrid plan). `tier: "hybrid"` opens both streams at once
(pass `ultimateApiKey`) and deduplicates tweets between them by `tweet.id`,
per the "Hybrid Clients" guidance in the docs. The client sends your key as
the `X-API-Key` header on REST calls and as the `token` query parameter on
the WebSocket. The stream picks up tracked-list changes on its own, so there
is no need to reconnect after `track()` / `untrack()`.

### Truth Social

```ts
import { createClient } from "1322-client";

const client = createClient({
  platform: "truth",
  apiKey: "YOUR_API_KEY_HERE", // REST calls
  // Optional: `wsUrl`, the complete WebSocket URL from Copy URL on the
  // Workspace page of your dashboard, or `wsPath` and `wsKey`. If omitted,
  // connect() reads ws_url and ws_key from GET /v1/dashboard.
});

client.on("post", (post) => {
  const kind = post.is_retruth ? "retruth" : post.is_quote ? "quote" : "post";
  console.log(`${kind} @${post.username}: ${post.text}`);
});

await client.connect();
await client.track("examplecampaign");
```

Every Truth Social frame is a post object; dedupe on `post.key`. On a
retruth or quote, `username` is the outer account, `retruth_of` holds the
original author and `quoted` holds the quoted post. The WebSocket uses its own
key, `ws_key`; the API key is refused there.

No Truth API contract is needed: Trump Media's interim CEO said Truth API
contracts generally run $60,000-$100,000 a month (CBS News), while 1322 tracks
any public Truth Social account from $300 a month. Trump Media's Truth API
(live to institutions since August 1, 2026) is a licensed feed limited to
certain top Truth Social accounts, with no public sign-up. 1322 is not
affiliated with Trump Media and neither sells nor resells the Truth API; this
client uses 1322's Truth Social feed, which covers any public account on your
tracked list.

### Instagram

```ts
import { createClient } from "1322-client";

// connect() reads your own ws_url and ws_key from GET /v1/dashboard. To skip
// that call, pass wsUrl and wsKey yourself.
const client = createClient({ platform: "instagram", apiKey: "YOUR_API_KEY_HERE" });

client.on("post", (post) => {
  console.log(`${post.post_type} from @${post.username}: ${post.text}`);
});

await client.connect();
await client.track("examplebrand");
```

The WebSocket uses its own key, `ws_key`; the API key is refused there.
`post_type` is `post`, `reel`, `story` or `carousel`; dedupe on `post.key`.
Fields such as `is_collab`, `collab_with`, `is_pinned`,
`is_paid_partnership` and `location` appear only when the post has that
context.

Meta's Instagram Graph API covers accounts that authorize your app, plus
limited on-request lookups of other Business and Creator accounts, and returns
no other account's Stories; 1322's Instagram feed covers any public
account, Stories included, with no Meta app, from $300/month for 5 accounts
with the WebSocket included.

### News

```ts
import { createClient } from "1322-client";

const client = createClient({ platform: "news", apiKey: "YOUR_API_KEY_HERE" });

client.on("article", (article) => {
  console.log(`[${article.feed}] ${article.title} ${article.url}`);
});

// connect() reads ws_url and ws_key from GET /v1/dashboard before opening the
// socket. Pass wsUrl, or wsPath and wsKey, to skip that call.
await client.connect();
await client.track("BBC News"); // subscribes to the named feed
```

Feed names must match the available feeds list at
[1322.io/docs/news](https://1322.io/docs/news) exactly. Dedupe on
`article.guid`.

### Binance Square

```ts
import { createClient } from "1322-client";

const client = createClient({ platform: "binance", apiKey: "YOUR_API_KEY_HERE" });

client.on("post", (post) => {
  console.log(`@${post.username}: ${post.text ?? post.title ?? ""} ${post.coin_pairs?.join(",") ?? ""}`);
});

client.on("pinUpdate", (update) => {
  console.log(`pin change for @${update.username}`);
});

await client.connect(); // ws_path and ws_key are read from GET /v1/ws/status if omitted
await client.track("examplecrypto");
```

Every Binance Square frame is `{ type, data }`; the client emits `data` as
`post` for `binance.post` and as `pinUpdate` for `binance.pin.update`. On a
reply, `is_reply` is true and the parent post is under `reply_to`.

### YouTube

```ts
import { createClient } from "1322-client";

const client = createClient({
  platform: "youtube",
  // ws_url + "?key=" + ws_key, both from GET /v1/dashboard on
  // https://youtube.1322.io. Copy URL on the Workspace page of your
  // dashboard gives the same complete URL.
  wsUrl: "YOUR_YOUTUBE_WS_URL_HERE",
});

client.on("upload", (msg) => console.log(`new ${msg.subtype}: ${msg.video.title ?? msg.video.url}`));
client.on("upgrade", (msg) => console.log(`new image for ${msg.upgrade.video_id}: ${msg.upgrade.url}`));
client.on("deletion", (msg) => console.log(`removed: ${msg.video.id}`));

await client.connect();
```

This client wraps the YouTube WebSocket only. YouTube REST (track/untrack/list,
plus `GET /v1/dashboard`) is documented at
[1322.io/docs/youtube](https://1322.io/docs/youtube) and not wrapped yet:
`track()`, `untrack()` and `list()` on the YouTube client throw a
`NotSupportedError`. Call those endpoints directly with your API key, or
manage channels in the dashboard.

`upload` (subtype `video` or `short`) is the primary event. `upgrade` is
conditional and most videos never produce one; match it to an upload by
`upgrade.video_id`. `deletion` is an independent, later event.

### TikTok

```ts
import { createClient } from "1322-client";

const client = createClient({
  platform: "tiktok",
  apiKey: "YOUR_API_KEY_HERE", // REST only
  wsKey: "YOUR_WS_KEY_HERE", // the separate WebSocket key, sent as the X-WS-Key header
});

client.on("upload", (e) => console.log(`${e.object?.kind} @${e.account.username}: ${e.object?.url}`));
client.on("repost", (e) => console.log(`repost @${e.account.username} of @${e.object?.original_author?.username}`));
client.on("liveStarted", (e) => console.log(`LIVE @${e.account.username}, room ${e.object?.room_id}`));
client.on("liveEnded", (e) => console.log(`LIVE ended @${e.account.username}, room ${e.object?.room_id}`));
client.on("mediaReady", (e) => console.log(`file for ${e.event_id}: ${e.object.media_url}`));

await client.connect(); // reads your /ws/<32 hex> path from GET /v1/ws/status if wsPath is omitted
await client.track("examplecreator"); // or { sec_uid: "..." }
```

The TikTok stream needs the TikTok WebSocket add-on (+$100/month on a
TikTok plan, included in a Pack; see [pricing](https://1322.io/pricing)).
The REST calls work without it.

TikTok uses two separate keys: the API key for REST and a WebSocket key for
the stream, both on the API access page in your dashboard. The client sends
the WebSocket key as the `X-WS-Key` header (there is no query-string key), so
on Node it opens the stream with the `ws` package; it does not run in a
browser. Sending the API key on the stream returns 401.

Uploads, reposts and go-lives arrive sub-second from the moment they go
public or live. A live end follows once it is confirmed and carries the same
`object.room_id` as its start, so you can close the alert you opened.
`mediaReady` repeats the `event_id` of an upload you already have: attach its
signed `object.media_url` to that upload instead of posting again. Dedupe on
`event_id`; `verified` is present only when a creator is verified.

### FOMO

```ts
import { createClient } from "1322-client";

// One key for REST and the WebSocket.
const client = createClient({ platform: "fomo", apiKey: "YOUR_API_KEY_HERE" });

client.on("thesis", (e) => console.log(`[${e.d.author?.username}] ${e.d.coin?.symbol}: ${e.d.thesis?.text}`));
client.on("trade", (e) => console.log(`[${e.d.user?.username}] ${e.d.side} ${e.d.coin?.symbol} $${e.d.trade?.usdAmount}`));
client.on("tokenVerified", (e) => console.log(`verified: ${e.d.coin?.symbol}`));

await client.connect(); // ws_url and ws_key read from GET /v1/dashboard if wsUrl is omitted
await client.trackUser("exampletrader");
await client.trackCoin("solana:Exmp1eCoinMint4Fake9aBcDeFgHjKmNpQrStUvWxYz");
await client.setFilters({ min_trade_usd: 500, trade_sides: ["buy"] });
```

Every FOMO event is an envelope `{ v, t, op, id, ts, d }`; the client emits
it whole under the event named for its `op`. Dedupe on `id`. Times are Unix
milliseconds and money is a decimal string. One plan limit N covers N users
and N coins; global feeds (`setFeeds(["joins", "verified_all", ...])`) do
not use a slot. WebSocket delivery is included in every FOMO plan. FOMO
events arrive within seconds. FOMO is an independent
social trading app; 1322 is not affiliated with or endorsed by FOMO.

## Reconnect behavior

Every client reconnects automatically after an unexpected disconnect, using
the exponential backoff documented at
[1322.io/docs](https://1322.io/docs): **1s, 2s, 4s, 8s, 16s, capped at 30s.**
No events are queued while disconnected -- you may miss events while offline,
same as the raw WebSocket. `connect()` resolves once the socket has opened
for the first time; later drops reconnect in the background and emit
`reconnecting` / `open` / `close`, without needing you to await anything
again.

```ts
const client = createClient({
  platform: "x",
  apiKey: "YOUR_API_KEY_HERE",
  reconnect: {
    enabled: true, // set false to disable auto-reconnect entirely
    initialDelayMs: 1000,
    maxDelayMs: 30000,
    factor: 2,
    jitter: 0, // e.g. 0.2 for +/-20% jitter, useful when running many instances
  },
});
```

Call `client.disconnect()` to close the connection and stop reconnecting.

## X additive merge and dedup

The X WebSocket sends a tweet in progressively richer stages
(`tweet.mini.update` -> `tweet.update` -> `tweet.update.expanded` ->
`tweet.full`), each one enriching the last, per the docs' "Additive Merge"
guidance. This package implements that merge for you: every stage for the
same tweet id is combined into one `MergedTweet` record --

- the longest `body.text` wins
- media arrays are unioned
- the deepest `subtweet` chain is kept
- metrics take the highest value seen
- a populated field is never overwritten with `null`

-- and emitted as the `tweet` event. The merge is order-tolerant (useful for
`tier: "hybrid"`, where the same tweet id can arrive on both streams) and
runs against a bounded, TTL-expiring cache (`merge: { maxSize, ttlMs }` in
the config; defaults to 200 entries / 5 minutes) so long-running processes
don't leak memory. Disable it with `merge: { enabled: false }` if you'd
rather handle the raw per-stage events yourself.

```ts
import { TweetMergeCache, mergeIncomingTweet } from "1322-client";

// Both are exported directly if you want the merge logic without the WebSocket client.
```

## Status

Published on npm as the unscoped `1322-client`. Changes are listed in
[CHANGELOG.md](CHANGELOG.md).

## Development

```bash
npm ci
npm run build      # tsup -> dist/ (ESM + CJS + .d.ts)
npm run typecheck   # tsc --noEmit
npm test            # vitest run
```

Tests cover reconnect backoff math, the WebSocket reconnect engine (fake
socket + fake timers, no network), the X additive-merge/dedup logic,
per-source event parsing against doc-derived payload shapes, the final
WebSocket URL and headers of every source, the REST helper, and config
validation. They intentionally do not hit the live 1322 API, so live-network behavior isn't covered by this suite.

## Related

- [1322.io/docs](https://1322.io/docs) -- full endpoint and payload reference for all eight sources
- [1322-python](https://github.com/1322monitors/1322-python) -- the async Python client
- [social-monitor-examples](https://github.com/1322monitors/social-monitor-examples) -- minimal per-source consumers, including TikTok and FOMO
- [twitter-websocket-client](https://github.com/1322monitors/twitter-websocket-client) -- the raw-WebSocket X example
- [truthsocial-stream](https://github.com/1322monitors/truthsocial-stream) -- Truth Social example
- [instagram-realtime](https://github.com/1322monitors/instagram-realtime) -- Instagram example
- [binance-square-realtime](https://github.com/1322monitors/binance-square-realtime) -- Binance Square example
- [1322-signal-observatory](https://github.com/1322monitors/1322-signal-observatory) -- zero-dependency Node and Python Twitter Snowflake latency verifiers
- [1322 Public Sandbox](https://1322.io/sandbox) -- keyless 60s-delayed SSE and JSON stream across all 8 sources (`curl -N "https://1322.io/api/v1/sandbox/stream"`)
- [1322 Coding Agent Setup & MCP](https://1322.io/agents) -- public read-only MCP server (`https://1322.io/mcp`, `io.1322/docs`)

## License

MIT, see [LICENSE](LICENSE).
