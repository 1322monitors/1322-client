# Changelog

All notable changes to `1322-client` are listed here.

## 0.2.1 - 2026-12-23

Fixes the WebSocket URL and key of four sources. Please update if you stream
Instagram, Binance Square, News or Truth Social with this package.

- **Instagram.** The client connected to a shared path with the API key,
  which the stream refuses. It now reads your own `ws_url` and `ws_key` from
  `GET /v1/dashboard`. `wsUrl` still overrides it, and `wsKey` is new.
- **Binance Square.** The WebSocket path and key are now read from
  `GET /v1/ws/status` (new `wsStatus()`), not from `GET /v1/dashboard`, which
  does not return them.
- **News.** The stream URL is now built from `ws_url` and `ws_key` of
  `GET /v1/dashboard`; the `ws_path` field used before does not exist.
- **Truth Social.** The client no longer falls back to the API key, which the
  stream refuses. A missing `wsPath` or `wsKey` is read from
  `GET /v1/dashboard`, so `apiKey` alone is enough.
- **New `dashboard()`** on the Instagram and Truth Social clients.
- **Types.** `BinanceDashboardResponse`, `BinanceUntrackResponse` and
  `NewsDashboardResponse` now match the real responses. `list()` on Binance
  Square and News returns names, as its `string[]` type always said.
- **Clear error.** When an account has no WebSocket URL or key, `connect()`
  says so instead of opening a wrong URL.
- **README.** One table with the WebSocket URL and key of every source. Copy
  URL is on the Workspace page of the dashboard.

## 0.2.0 - 2026-12-05

The client now covers all eight 1322 sources.

- **TikTok** (`platform: "tiktok"`). Events `upload`, `repost`,
  `liveStarted`, `liveEnded` and `mediaReady`, typed from the documented
  `1322.tiktok.event.v1` and `1322.tiktok.media.v1` frames. The stream path
  is read from `GET /v1/ws/status` when `wsPath` is omitted. The separate
  WebSocket key (`wsKey`, required) is sent as the `X-WS-Key` header; the
  client refuses a `wsKey` equal to `apiKey`. REST: `track()`, `untrack()`
  (username, `sec_uid` or `track_id`), `list()`, `dashboard()`, `status()`,
  `limits()`, `wsStatus()` and `health()`. Types under `TikTokTypes`.
- **FOMO** (`platform: "fomo"`). Events `liveModeActivated`, `thesis`,
  `trade`, `tokenVerified`, `newAccount`, `multiUser`, `listing`,
  `milestone` and `profileUpdate`, each the whole `{ v, t, op, id, ts, d }`
  envelope. `ws_url` and `ws_key` are read from `GET /v1/dashboard` when
  `wsUrl` is omitted, and a text `PONG` is ignored. REST: `trackUser()`,
  `untrackUser()`, `trackCoin()`, `untrackCoin()`, `setFeeds()`,
  `setFilters()`, `list()` (`GET /v1/tracked`), `dashboard()` and
  `wsStatus()`. Types under `FomoTypes`.
- **WebSocket engine.** It can send handshake headers. When it does, it
  opens the socket with the `ws` package instead of a global `WebSocket`,
  because a global `WebSocket` cannot send request headers. Nothing changes
  for the six existing sources.
- **REST helper.** `HttpClient.put()`.
- **README.** It covers all eight sources, with TikTok and FOMO examples.
  It says which plans include WebSocket delivery (X, Instagram, FOMO) and
  which need the paid add-on (Truth Social, YouTube, TikTok, Binance
  Square, News), with a link to https://1322.io/pricing. News delivery is
  described as sub-second from the moment the article is publicly
  available; an outlet's own publish time can be earlier than that moment,
  so 1322 clocks News from public availability.

## 0.1.2 - 2026-11-22

No API changes.

- **Package metadata.** The author is now 1322 Monitors <support@1322.io>.
  The homepage is https://1322.io/docs, and the repository and issue links
  point to github.com/1322monitors/1322-client. The description says which
  sources the client covers, and the keywords add `truth-social-api`,
  `twitter-websocket-api` and `binance-square-api`.
- **README.**
  - It now says the client covers six of 1322's eight sources (X (Twitter),
    Truth Social, Instagram, YouTube, Binance Square and News). TikTok and
    FOMO are not in this client yet, and the README links their docs.
  - Each source has its own WebSocket feed and key. Every source section
    links its page at 1322.io/docs/<source>.
  - YouTube: the README explains how to build `wsUrl` from `GET /v1/dashboard`.
    It also says the YouTube REST endpoints are documented at
    https://1322.io/docs/youtube but not wrapped by this client yet.
  - The Truth Social example passes `wsKey`.
  - The X `tweetDeleted` example no longer assumes a unit for `deleted_at`.
  - Examples use fictional accounts, and the prices are current.
- **YouTube messages.** Two error messages used to say the YouTube endpoints
  were not published. They now point to https://1322.io/docs/youtube. This
  covers the `NotSupportedError` thrown by `track()` / `untrack()` / `list()`
  and the error for a missing `wsUrl`. Behavior is unchanged.
- **Lockfile.** `package-lock.json` is re-synced so `npm ci` works on npm 11.
  The only change is the dev-only optional dependency `@emnapi/wasi-threads`,
  from 2.0.1 to 2.2.0.
- **Package contents.** `CHANGELOG.md` is now included in the npm package.

## 0.1.1 - 2026-09-15

Tagged on GitHub only and not published to npm.

- Documentation: npm became the install path, and the README lists related
  repositories.

## 0.1.0 - 2026-07-28

The first release, published to npm.

- One TypeScript client for X (Twitter), Truth Social, Instagram, YouTube,
  Binance Square and News, with typed events and automatic reconnect.
- The X additive merge and dedupe.
- The tracked-list REST calls.
