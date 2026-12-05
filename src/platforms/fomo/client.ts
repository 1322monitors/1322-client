import { BaseClient, type CommonClientOptions, type PlatformId } from "../../types.js";
import type { EventMap } from "../../emitter.js";
import { HttpClient } from "../../http.js";
import { WsConnectionEngine } from "../../ws-connection.js";
import { ConfigError } from "../../errors.js";
import type {
  FomoLiveModeFrame,
  FomoEvent,
  FomoThesisEvent,
  FomoTradeEvent,
  FomoTokenVerifiedEvent,
  FomoNewAccountEvent,
  FomoMultiUserEvent,
  FomoListingEvent,
  FomoMilestoneEvent,
  FomoProfileUpdateEvent,
  FomoDashboardResponse,
  FomoTrackedResponse,
  FomoTrackUserResponse,
  FomoTrackCoinResponse,
  FomoRemoveResponse,
  FomoFeed,
  FomoFeedsResponse,
  FomoFilters,
  FomoFiltersResponse,
  FomoWsStatusResponse,
} from "./types.js";

const DEFAULT_REST_BASE = "https://fomo.1322.io";

export interface FomoClientConfig extends CommonClientOptions {
  platform: "fomo";
  /** Your FOMO key. FOMO uses one key for REST (`X-Api-Key`) and the WebSocket (`?key=`). */
  apiKey: string;
  /**
   * Your stream URL. Optional -- if omitted, `connect()` reads `ws_url` and
   * `ws_key` from `GET /v1/dashboard`. Pass the dashboard `ws_url`
   * (`wss://fomo.1322.io/fomo_<hex>`, without the key) and the client adds
   * `?key=<apiKey>`; a URL that already has a `key` parameter is used as is.
   */
  wsUrl?: string;
  restBaseUrl?: string;
}

export interface FomoClientEvents extends EventMap {
  /** The first message after connecting: `{"status": "LIVE_MODE_ACTIVATED", "platform": "fomo"}`. */
  liveModeActivated: [frame: FomoLiveModeFrame];
  thesis: [event: FomoThesisEvent];
  trade: [event: FomoTradeEvent];
  tokenVerified: [event: FomoTokenVerifiedEvent];
  newAccount: [event: FomoNewAccountEvent];
  multiUser: [event: FomoMultiUserEvent];
  listing: [event: FomoListingEvent];
  milestone: [event: FomoMilestoneEvent];
  profileUpdate: [event: FomoProfileUpdateEvent];
}

export class FomoClient extends BaseClient<FomoClientEvents> {
  readonly platform: PlatformId = "fomo";

  private readonly config: FomoClientConfig;
  private readonly http: HttpClient;
  private readonly engine: WsConnectionEngine;

  constructor(config: FomoClientConfig) {
    super();
    if (!config.apiKey) throw new ConfigError("fomo client: `apiKey` is required.");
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

  private async resolveWsUrl(): Promise<string> {
    let base = this.config.wsUrl;
    let key = this.config.apiKey;
    if (!base) {
      const dashboard = await this.dashboard();
      base = dashboard.ws_url;
      key = dashboard.ws_key || key;
    }
    if (new URL(base).searchParams.has("key")) return base;
    const separator = base.includes("?") ? "&" : "?";
    return `${base}${separator}key=${encodeURIComponent(key)}`;
  }

  private handleRawMessage(data: string): void {
    // Reply to a text PING; not JSON.
    if (data === "PONG") return;

    let parsed: unknown;
    try {
      parsed = JSON.parse(data);
    } catch (err) {
      this.emit("error", new Error(`Failed to parse FOMO WebSocket message as JSON: ${(err as Error).message}`));
      return;
    }
    this.emit("message", parsed);

    if ((parsed as Partial<FomoLiveModeFrame>).status === "LIVE_MODE_ACTIVATED") {
      this.emit("liveModeActivated", parsed as FomoLiveModeFrame);
      return;
    }

    const event = parsed as FomoEvent;
    switch (event.op) {
      case "thesis":
        this.emit("thesis", event);
        return;
      case "trade":
        this.emit("trade", event);
        return;
      case "token_verified":
        this.emit("tokenVerified", event);
        return;
      case "new_account":
        this.emit("newAccount", event);
        return;
      case "multi_user":
        this.emit("multiUser", event);
        return;
      case "listing":
        this.emit("listing", event);
        return;
      case "milestone":
        this.emit("milestone", event);
        return;
      case "profile_update":
        this.emit("profileUpdate", event);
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

  // ---- Management API ----

  /** Everything in one flat call, including `ws_url` (without the key) and `ws_key`. */
  dashboard(): Promise<FomoDashboardResponse> {
    return this.http.get<FomoDashboardResponse>("/v1/dashboard");
  }

  /** `GET /v1/tracked`: tracked users, coins, enabled feeds and the two limits. */
  list(): Promise<FomoTrackedResponse> {
    return this.http.get<FomoTrackedResponse>("/v1/tracked");
  }

  /** Track a FOMO user: `@handle`, `handle`, `fomo.family/profile/<handle>` or the FOMO user id. */
  trackUser(input: string): Promise<FomoTrackUserResponse> {
    return this.http.post<FomoTrackUserResponse>("/v1/users", { input });
  }

  untrackUser(input: string): Promise<FomoRemoveResponse> {
    return this.http.delete<FomoRemoveResponse>("/v1/users", { input });
  }

  /**
   * Track a coin: a `fomo.family/tokens/<chain>/<address>` link,
   * `<chain>:<address>`, `<address>:<networkId>` or a bare Solana address.
   * An `0x` address must name its chain.
   */
  trackCoin(input: string): Promise<FomoTrackCoinResponse> {
    return this.http.post<FomoTrackCoinResponse>("/v1/coins", { input });
  }

  untrackCoin(input: string): Promise<FomoRemoveResponse> {
    return this.http.delete<FomoRemoveResponse>("/v1/coins", { input });
  }

  /** Replaces the set of global feeds you receive. Unknown ids are dropped. */
  setFeeds(feeds: FomoFeed[]): Promise<FomoFeedsResponse> {
    return this.http.put<FomoFeedsResponse>("/v1/feeds", { feeds });
  }

  /** Send only the fields you want to change. */
  setFilters(filters: Partial<FomoFilters>): Promise<FomoFiltersResponse> {
    return this.http.put<FomoFiltersResponse>("/v1/filters", filters);
  }

  wsStatus(): Promise<FomoWsStatusResponse> {
    return this.http.get<FomoWsStatusResponse>("/v1/ws/status");
  }
}
