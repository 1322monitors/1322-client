import { BaseClient, type CommonClientOptions, type PlatformId } from "../../types.js";
import type { EventMap } from "../../emitter.js";
import { HttpClient } from "../../http.js";
import { WsConnectionEngine } from "../../ws-connection.js";
import { resolveKeyedWsUrl } from "../../ws-url.js";
import { ConfigError } from "../../errors.js";
import type { WebSocketNewsFeedPayload, NewsDashboardResponse, NewsSubscribeResponse, NewsUnsubscribeResponse } from "./types.js";

const DEFAULT_REST_BASE = "https://newsfeed.1322.io";
const DEFAULT_WS_HOST = "wss://newsfeed.1322.io";

export interface NewsClientConfig extends CommonClientOptions {
  platform: "news";
  /** Your News API key, for REST only. The WebSocket takes the WS key and refuses the API key. */
  apiKey: string;
  /**
   * WebSocket path (e.g. "/news_<hex>") and the separate WS key. Optional --
   * whatever is omitted is read from `GET /v1/dashboard` (`ws_url`,
   * `ws_key`) before the socket opens.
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

export interface NewsClientEvents extends EventMap {
  article: [article: WebSocketNewsFeedPayload];
}

export class NewsClient extends BaseClient<NewsClientEvents> {
  readonly platform: PlatformId = "news";

  private readonly config: NewsClientConfig;
  private readonly http: HttpClient;
  private readonly engine: WsConnectionEngine;

  constructor(config: NewsClientConfig) {
    super();
    if (!config.apiKey) throw new ConfigError("news client: `apiKey` is required.");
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
      source: "News",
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
      this.emit("error", new Error(`Failed to parse News WebSocket message as JSON: ${(err as Error).message}`));
      return;
    }
    this.emit("message", parsed);
    this.emit("article", parsed as WebSocketNewsFeedPayload);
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
  dashboard(): Promise<NewsDashboardResponse> {
    return this.http.get<NewsDashboardResponse>("/v1/dashboard");
  }

  /** Names of the feeds you are subscribed to. `dashboard()` returns the full rows. */
  async list(): Promise<string[]> {
    return (await this.dashboard()).feeds.map((feed) => feed.name);
  }

  track(feed: string): Promise<NewsSubscribeResponse> {
    return this.http.post<NewsSubscribeResponse>("/v1/subscribe", { feed });
  }

  untrack(feed: string): Promise<NewsUnsubscribeResponse> {
    return this.http.post<NewsUnsubscribeResponse>("/v1/unsubscribe", { feed });
  }
}
