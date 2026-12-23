import { BaseClient, type CommonClientOptions, type PlatformId } from "../../types.js";
import type { EventMap } from "../../emitter.js";
import { HttpClient } from "../../http.js";
import { WsConnectionEngine } from "../../ws-connection.js";
import { resolveKeyedWsUrl } from "../../ws-url.js";
import { ConfigError } from "../../errors.js";
import type {
  TruthSocialPost,
  TruthDashboardResponse,
  TruthHealthResponse,
  TruthStatusResponse,
  TruthListResponse,
  TruthLimitsResponse,
  TruthTrackResponse,
  TruthUntrackResponse,
} from "./types.js";

const DEFAULT_REST_BASE = "https://truth.1322.io";
const DEFAULT_WS_HOST = "wss://truth.1322.io";

export interface TruthClientConfig extends CommonClientOptions {
  platform: "truth";
  /** Your Truth Social API key, for REST only. The WebSocket takes the WS key and refuses the API key. */
  apiKey: string;
  /**
   * WebSocket path (e.g. "/truth_abc123") and the separate WS key.
   * Optional -- whatever is omitted is read from `GET /v1/dashboard`
   * (`ws_url`, `ws_key`) before the socket opens.
   */
  wsPath?: string;
  wsKey?: string;
  /**
   * Full WebSocket URL; takes precedence over `wsPath`. Copy URL on the
   * Workspace page of your dashboard gives it with the WS key in it. When
   * the URL has no `key` parameter and `wsKey` is set, the key is added.
   */
  wsUrl?: string;
  restBaseUrl?: string;
}

export interface TruthClientEvents extends EventMap {
  post: [post: TruthSocialPost];
}

export class TruthClient extends BaseClient<TruthClientEvents> {
  readonly platform: PlatformId = "truth";

  private readonly config: TruthClientConfig;
  private readonly http: HttpClient;
  private readonly engine: WsConnectionEngine;

  constructor(config: TruthClientConfig) {
    super();
    if (!config.apiKey) throw new ConfigError("truth client: `apiKey` is required.");
    this.config = config;

    this.http = new HttpClient(config.restBaseUrl ?? DEFAULT_REST_BASE, {
      fetchImpl: config.fetchImpl,
      defaultHeaders: { "X-Api-Key": config.apiKey },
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
      source: "Truth Social",
      wsHost: DEFAULT_WS_HOST,
      wsUrl: this.config.wsUrl,
      wsPath: this.config.wsPath,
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
      this.emit("error", new Error(`Failed to parse Truth Social WebSocket message as JSON: ${(err as Error).message}`));
      return;
    }
    this.emit("message", parsed);
    this.emit("post", parsed as TruthSocialPost);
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
  dashboard(): Promise<TruthDashboardResponse> {
    return this.http.get<TruthDashboardResponse>("/v1/dashboard");
  }

  health(): Promise<TruthHealthResponse> {
    return this.http.get<TruthHealthResponse>("/health");
  }

  status(): Promise<TruthStatusResponse> {
    return this.http.get<TruthStatusResponse>("/v1/status");
  }

  list(): Promise<TruthListResponse> {
    return this.http.get<TruthListResponse>("/v1/list");
  }

  limits(): Promise<TruthLimitsResponse> {
    return this.http.get<TruthLimitsResponse>("/v1/limits");
  }

  track(handle: string): Promise<TruthTrackResponse> {
    return this.http.post<TruthTrackResponse>("/v1/track", { handle });
  }

  untrack(handle: string): Promise<TruthUntrackResponse> {
    return this.http.post<TruthUntrackResponse>("/v1/untrack", { handle });
  }
}
