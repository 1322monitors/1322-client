import { BaseClient, type CommonClientOptions, type PlatformId } from "../../types.js";
import type { EventMap } from "../../emitter.js";
import { HttpClient } from "../../http.js";
import { WsConnectionEngine } from "../../ws-connection.js";
import { ConfigError } from "../../errors.js";
import type {
  TikTokEvent,
  TikTokMediaReadyEvent,
  TikTokMessage,
  TikTokStatusResponse,
  TikTokDashboardResponse,
  TikTokListResponse,
  TikTokLimitsResponse,
  TikTokWsStatusResponse,
  TikTokTrackResponse,
  TikTokUntrackResponse,
  TikTokCreatorRef,
  TikTokUntrackRef,
} from "./types.js";

const DEFAULT_REST_BASE = "https://tiktok.1322.io";
const DEFAULT_WS_HOST = "wss://tiktok.1322.io";

export interface TikTokClientConfig extends CommonClientOptions {
  platform: "tiktok";
  /**
   * Your TikTok REST API key, sent as `X-API-Key` on REST calls. Also used
   * to read your stream path from `GET /v1/ws/status` when `wsPath` is
   * omitted. Never sent on the WebSocket.
   */
  apiKey: string;
  /**
   * Your TikTok WebSocket key: a separate key from the API key. Reveal or
   * generate it on the API access page in your 1322 dashboard. It is sent
   * as the `X-WS-Key` header; TikTok has no query-string key, and sending
   * the API key here returns 401 (https://1322.io/docs/tiktok).
   */
  wsKey: string;
  /**
   * Your account-specific stream path (`/ws/<32 hex>`). Optional -- if
   * omitted, `connect()` reads it from `GET /v1/ws/status` (`path`) with
   * your API key before opening the socket.
   */
  wsPath?: string;
  /** Full WebSocket URL override (without any key); takes precedence over `wsPath`. The key is still sent as a header. */
  wsUrl?: string;
  restBaseUrl?: string;
}

export interface TikTokClientEvents extends EventMap {
  /** `tiktok.upload.created`: a new video, photo or carousel (`object.kind`). */
  upload: [event: TikTokEvent<"tiktok.upload.created">];
  /** `tiktok.repost.created`: `object.original_author` is the reposted creator. */
  repost: [event: TikTokEvent<"tiktok.repost.created">];
  /** `tiktok.live.started`: the creator went live (`object.room_id`). */
  liveStarted: [event: TikTokEvent<"tiktok.live.started">];
  /** `tiktok.live.ended`: sent once the end is confirmed; same `object.room_id` as the start. */
  liveEnded: [event: TikTokEvent<"tiktok.live.ended">];
  /** `tiktok.media.ready`: the signed file URL for an upload already announced under the same `event_id`. */
  mediaReady: [event: TikTokMediaReadyEvent];
}

export class TikTokClient extends BaseClient<TikTokClientEvents> {
  readonly platform: PlatformId = "tiktok";

  private readonly config: TikTokClientConfig;
  private readonly http: HttpClient;
  private readonly engine: WsConnectionEngine;

  constructor(config: TikTokClientConfig) {
    super();
    if (!config.apiKey) throw new ConfigError("tiktok client: `apiKey` is required.");
    if (!config.wsKey) {
      throw new ConfigError(
        "tiktok client: `wsKey` is required. TikTok uses a separate WebSocket key; reveal or generate it on the API access page in your 1322 dashboard (see https://1322.io/docs/tiktok)."
      );
    }
    if (config.wsKey === config.apiKey) {
      throw new ConfigError(
        "tiktok client: `wsKey` is the same as `apiKey`. TikTok uses two separate keys and the stream rejects the API key with 401; pass the WebSocket key from the API access page in your 1322 dashboard."
      );
    }
    this.config = config;

    this.http = new HttpClient(config.restBaseUrl ?? DEFAULT_REST_BASE, {
      fetchImpl: config.fetchImpl,
      defaultHeaders: { "X-API-Key": config.apiKey },
    });

    this.engine = new WsConnectionEngine({
      resolveUrl: () => this.resolveWsUrl(),
      headers: { "X-WS-Key": config.wsKey },
      WebSocketImpl: config.WebSocketImpl,
      reconnect: config.reconnect,
      onOpen: () => this.emit("open"),
      onClose: (info) => this.emit("close", info),
      onError: (error) => this.emit("error", error),
      onReconnecting: (info) => this.emit("reconnecting", info),
      onMessage: (data) => this.handleRawMessage(data),
    });
  }

  private async resolveWsUrl(): Promise<string> {
    if (this.config.wsUrl) return this.config.wsUrl;

    let path = this.config.wsPath;
    if (!path) {
      path = (await this.wsStatus()).path;
    }
    const normalizedPath = path.startsWith("/") ? path : `/${path}`;
    return `${DEFAULT_WS_HOST}${normalizedPath}`;
  }

  private handleRawMessage(data: string): void {
    let parsed: unknown;
    try {
      parsed = JSON.parse(data);
    } catch (err) {
      this.emit("error", new Error(`Failed to parse TikTok WebSocket message as JSON: ${(err as Error).message}`));
      return;
    }
    this.emit("message", parsed);

    const message = parsed as TikTokMessage;
    switch (message.type) {
      case "tiktok.upload.created":
        this.emit("upload", message as TikTokEvent<"tiktok.upload.created">);
        return;
      case "tiktok.repost.created":
        this.emit("repost", message as TikTokEvent<"tiktok.repost.created">);
        return;
      case "tiktok.live.started":
        this.emit("liveStarted", message as TikTokEvent<"tiktok.live.started">);
        return;
      case "tiktok.live.ended":
        this.emit("liveEnded", message as TikTokEvent<"tiktok.live.ended">);
        return;
      case "tiktok.media.ready":
        this.emit("mediaReady", message);
        return;
      default:
        return;
    }
  }

  async connect(): Promise<void> {
    await this.engine.connect();
  }

  disconnect(): void {
    this.engine.disconnect();
  }

  isConnected(): boolean {
    return this.engine.isConnected();
  }

  // ---- Management API (REST key; the WebSocket key is never sent here) ----

  /** `GET /v1/health` (authenticated). The public probes `/healthz` and `/readyz` take no key. */
  health(): Promise<unknown> {
    return this.http.get<unknown>("/v1/health");
  }

  status(): Promise<TikTokStatusResponse> {
    return this.http.get<TikTokStatusResponse>("/v1/status");
  }

  /** Nested: `client`, `limits`, `tracks`, `websocket`. */
  dashboard(): Promise<TikTokDashboardResponse> {
    return this.http.get<TikTokDashboardResponse>("/v1/dashboard");
  }

  list(): Promise<TikTokListResponse> {
    return this.http.get<TikTokListResponse>("/v1/list");
  }

  limits(): Promise<TikTokLimitsResponse> {
    return this.http.get<TikTokLimitsResponse>("/v1/limits");
  }

  wsStatus(): Promise<TikTokWsStatusResponse> {
    return this.http.get<TikTokWsStatusResponse>("/v1/ws/status");
  }

  /** Add a creator by username (string or `{ username }`) or `{ sec_uid }`. */
  track(creator: TikTokCreatorRef): Promise<TikTokTrackResponse> {
    const body = typeof creator === "string" ? { username: creator } : creator;
    return this.http.post<TikTokTrackResponse>("/v1/track", body);
  }

  /** Remove a creator by username (string or `{ username }`), `{ sec_uid }` or `{ track_id }`. */
  untrack(creator: TikTokUntrackRef): Promise<TikTokUntrackResponse> {
    const body = typeof creator === "string" ? { username: creator } : creator;
    return this.http.post<TikTokUntrackResponse>("/v1/untrack", body);
  }
}
