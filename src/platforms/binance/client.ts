import { BaseClient, type CommonClientOptions, type PlatformId } from "../../types.js";
import type { EventMap } from "../../emitter.js";
import { HttpClient } from "../../http.js";
import { WsConnectionEngine } from "../../ws-connection.js";
import { resolveKeyedWsUrl } from "../../ws-url.js";
import { ConfigError } from "../../errors.js";
import type {
  BinancePost,
  PinUpdate,
  WsEnvelope,
  BinanceDashboardResponse,
  BinanceTrackResponse,
  BinanceUntrackResponse,
  BinanceWsStatusResponse,
} from "./types.js";

const DEFAULT_REST_BASE = "https://binance.1322.io";
const DEFAULT_WS_HOST = "wss://binance.1322.io";

export interface BinanceClientConfig extends CommonClientOptions {
  platform: "binance";
  /** Your Binance Square API key, for REST only. The WebSocket takes the WS key and refuses the API key. */
  apiKey: string;
  /**
   * WebSocket path (e.g. "/ws/<id>") and the separate WS key ("ws_...").
   * Optional -- whatever is omitted is read from `GET /v1/ws/status`
   * (`ws_path`, `ws_key`) before the socket opens.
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

export interface BinanceClientEvents extends EventMap {
  post: [post: BinancePost];
  pinUpdate: [update: PinUpdate];
}

export class BinanceClient extends BaseClient<BinanceClientEvents> {
  readonly platform: PlatformId = "binance";

  private readonly config: BinanceClientConfig;
  private readonly http: HttpClient;
  private readonly engine: WsConnectionEngine;

  constructor(config: BinanceClientConfig) {
    super();
    if (!config.apiKey) throw new ConfigError("binance client: `apiKey` is required.");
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
      source: "Binance Square",
      wsHost: DEFAULT_WS_HOST,
      wsUrl: this.config.wsUrl,
      wsPath: this.config.wsPath,
      wsKey: this.config.wsKey,
      fetchIssued: async () => {
        const status = await this.wsStatus();
        return { path: status.ws_path, key: status.ws_key };
      },
    });
  }

  private handleRawMessage(data: string): void {
    let parsed: unknown;
    try {
      parsed = JSON.parse(data);
    } catch (err) {
      this.emit("error", new Error(`Failed to parse Binance Square WebSocket message as JSON: ${(err as Error).message}`));
      return;
    }
    this.emit("message", parsed);

    const envelope = parsed as WsEnvelope;
    if (envelope.type === "binance.post") {
      this.emit("post", envelope.data as BinancePost);
    } else if (envelope.type === "binance.pin.update") {
      this.emit("pinUpdate", envelope.data as PinUpdate);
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

  // ---- Management API ----

  dashboard(): Promise<BinanceDashboardResponse> {
    return this.http.get<BinanceDashboardResponse>("/v1/dashboard");
  }

  /** Your WebSocket path and WS key. Its `ws_url` already carries the key. */
  wsStatus(): Promise<BinanceWsStatusResponse> {
    return this.http.get<BinanceWsStatusResponse>("/v1/ws/status");
  }

  /** Usernames on your tracked list. `dashboard()` returns the full rows. */
  async list(): Promise<string[]> {
    return (await this.dashboard()).tracked.map((account) => account.username);
  }

  track(username: string): Promise<BinanceTrackResponse> {
    return this.http.post<BinanceTrackResponse>("/v1/track", { username });
  }

  untrack(username: string): Promise<BinanceUntrackResponse> {
    return this.http.post<BinanceUntrackResponse>("/v1/untrack", { username });
  }
}
