import { BaseClient, type CommonClientOptions, type PlatformId } from "../../types.js";
import type { EventMap } from "../../emitter.js";
import { HttpClient } from "../../http.js";
import { WsConnectionEngine } from "../../ws-connection.js";
import { resolveKeyedWsUrl } from "../../ws-url.js";
import { ConfigError } from "../../errors.js";
import type {
  InstagramPost,
  InstagramDashboardResponse,
  InstagramHealthResponse,
  InstagramLimitsResponse,
  InstagramListResponse,
  InstagramTrackResponse,
  InstagramUntrackResponse,
} from "./types.js";

const DEFAULT_REST_BASE = "https://1322.io";
const DEFAULT_WS_HOST = "wss://1322.io";

export interface InstagramClientConfig extends CommonClientOptions {
  platform: "instagram";
  /** Your Instagram API key, for REST only. The WebSocket takes the WS key and refuses the API key. */
  apiKey: string;
  restBaseUrl?: string;
  /**
   * Your own WebSocket URL. Optional -- if omitted, `connect()` reads
   * `ws_url` and `ws_key` from `GET /v1/dashboard`. Pass the complete URL
   * from Copy URL on the Workspace page of your dashboard (the WS key is in
   * it), or `ws_url` together with `wsKey`.
   */
  wsUrl?: string;
  /** The separate WS key (`ws_key`). Added to `wsUrl` when that URL has no `key` parameter. */
  wsKey?: string;
}

export interface InstagramClientEvents extends EventMap {
  post: [post: InstagramPost];
}

export class InstagramClient extends BaseClient<InstagramClientEvents> {
  readonly platform: PlatformId = "instagram";

  private readonly config: InstagramClientConfig;
  private readonly http: HttpClient;
  private readonly engine: WsConnectionEngine;

  constructor(config: InstagramClientConfig) {
    super();
    if (!config.apiKey) throw new ConfigError("instagram client: `apiKey` is required.");
    this.config = config;

    this.http = new HttpClient(config.restBaseUrl ?? DEFAULT_REST_BASE, {
      fetchImpl: config.fetchImpl,
      defaultHeaders: { "X-API-Key": config.apiKey },
    });

    this.engine = new WsConnectionEngine({
      resolveUrl: () => this.resolveWsUrl(),
      WebSocketImpl: config.WebSocketImpl,
      reconnect: config.reconnect,
      onOpen: () => this.emit("open"),
      onClose: (info) => this.emit("close", info),
      onError: (error) => this.emit("error", error),
      onReconnecting: (info) => this.emit("reconnecting", info),
      onMessage: (data) => this.handleRawMessage(data),
    });
  }

  private resolveWsUrl(): Promise<string> {
    return resolveKeyedWsUrl({
      source: "Instagram",
      wsHost: DEFAULT_WS_HOST,
      wsUrl: this.config.wsUrl,
      wsKey: this.config.wsKey,
      fetchIssued: async () => {
        const dashboard = await this.dashboard();
        return { url: dashboard.ws_url, key: dashboard.ws_key };
      },
    });
  }

  private handleRawMessage(data: string): void {
    let parsed: unknown;
    try {
      parsed = JSON.parse(data);
    } catch (err) {
      this.emit("error", new Error(`Failed to parse Instagram WebSocket message as JSON: ${(err as Error).message}`));
      return;
    }
    this.emit("message", parsed);
    this.emit("post", parsed as InstagramPost);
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

  // ---- Management API ----

  /** Everything in one flat call, including `ws_url` (without the key) and `ws_key`. */
  dashboard(): Promise<InstagramDashboardResponse> {
    return this.http.get<InstagramDashboardResponse>("/v1/dashboard");
  }

  health(): Promise<InstagramHealthResponse> {
    return this.http.get<InstagramHealthResponse>("/v1/health");
  }

  limits(): Promise<InstagramLimitsResponse> {
    return this.http.get<InstagramLimitsResponse>("/v1/limits");
  }

  list(): Promise<InstagramListResponse> {
    return this.http.get<InstagramListResponse>("/v1/list");
  }

  track(username: string): Promise<InstagramTrackResponse> {
    return this.http.post<InstagramTrackResponse>("/v1/track", { username });
  }

  untrack(username: string): Promise<InstagramUntrackResponse> {
    return this.http.post<InstagramUntrackResponse>("/v1/untrack", { username });
  }
}
