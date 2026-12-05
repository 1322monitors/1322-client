// Types transcribed from https://1322.io/docs (FOMO reference: "WS Data
// Types" and "Management API") and https://1322.io/docs/fomo.
//
// FOMO (fomo.family) is an independent social trading app; 1322 is not
// affiliated with or endorsed by FOMO.
//
// The first message after connecting is the status frame
// `{"status": "LIVE_MODE_ACTIVATED", "platform": "fomo"}`. Every later
// message is one envelope `{v, t, op, id, ts, d}`; branch on `op`. Times are
// Unix milliseconds, money and amounts are decimal strings, and a missing
// field means the value is unavailable, never zero.

export type FomoOp =
  /** A tracked user posted a thesis, or anyone posted one on a tracked coin. */
  | "thesis"
  /** A tracked user bought, sold or closed (and the `large_trades` feed). */
  | "trade"
  /** FOMO verified a tracked coin (or any token, with `verified_all`). */
  | "token_verified"
  /** A new FOMO account joined (`joins` feed). */
  | "new_account"
  /** Several traders buying or selling the same coin. */
  | "multi_user"
  /** New listing, or price since listing. */
  | "listing"
  /** A trader crossed a profit milestone. */
  | "milestone"
  /** A tracked user changed handle, display name or picture (opt-in). */
  | "profile_update";

export interface FomoLiveModeFrame {
  status: "LIVE_MODE_ACTIVATED";
  platform: "fomo";
}

export interface FomoCoin {
  /** 1399811149 solana, 8453 base, 56 bnb, 143 monad, 1 ethereum, 1337 hyperliquid, 4663 robinhood */
  networkId?: number;
  network?: string;
  address?: string;
  symbol?: string;
  name?: string;
  image?: string;
  priceUsd?: string;
  marketCapUsd?: string;
  /** fomo.family/tokens/<network>/<address> */
  url?: string;
}

export interface FomoUser {
  /** FOMO user id. */
  id?: string;
  /** FOMO handle. */
  username?: string;
  displayName?: string;
  avatar?: string;
  /** fomo.family/profile/<handle> */
  url?: string;
  /** X handle, when linked. */
  twitter?: string;
}

export interface FomoThesis {
  id?: string;
  text?: string;
  createdAt?: number;
  url?: string;
  marketCapAtCreation?: string;
  likes?: number;
  replies?: number;
  /** Set on a reply to another thesis. */
  parentId?: string;
}

/** The author's position in the coin, when FOMO provides it. */
export interface FomoPosition {
  usdValue?: string;
  unrealizedPnlUsd?: string;
  realizedPnlUsd?: string;
  unrealizedPnlPercent?: string;
  realizedPnlPercent?: string;
}

export interface FomoTrade {
  usdAmount?: string;
  tokenAmount?: string;
  priceUsd?: string;
  createdAt?: number;
  isFirstBuy?: boolean;
  positionUsd?: string;
  /** Sells and closes, when available. */
  realizedPnlUsd?: string;
  /** Sells and closes, when available. */
  pnlPercent?: string;
}

export interface FomoThesisData {
  platform: "fomo";
  author?: FomoUser;
  coin?: FomoCoin;
  thesis?: FomoThesis;
  position?: FomoPosition;
}

export interface FomoTradeData {
  platform: "fomo";
  side?: "buy" | "sell";
  kind?: "swap" | "transfer_in" | "transfer_out" | "close";
  user?: FomoUser;
  coin?: FomoCoin;
  trade?: FomoTrade;
}

export interface FomoTokenVerifiedData {
  platform: "fomo";
  coin?: FomoCoin;
  verifiedAt?: number;
}

export interface FomoNewAccountData {
  platform: "fomo";
  user?: FomoUser;
  /** e.g. { solana: "...", evm: "0x..." } */
  wallets?: Record<string, string>;
  smartFollowerCount?: number;
  createdAt?: number;
}

/**
 * FOMO's own signals, passed through as they are. `kind` names the signal:
 * multi_user: "multi_user_buy" | "multi_user_sell"; listing:
 * "new_token_listing" | "price_since_listing"; milestone:
 * "user_trade_profit_milestone". `user` is present when the signal names a
 * trader; `body` carries FOMO's details.
 */
export interface FomoSignalData {
  platform: "fomo";
  kind?: string;
  coin?: FomoCoin;
  user?: FomoUser;
  body?: Record<string, unknown>;
  createdAt?: number;
}

export type FomoProfileFields = Pick<FomoUser, "username" | "displayName" | "avatar">;

export interface FomoProfileUpdateData {
  platform: "fomo";
  /** The profile as it is now. */
  user?: FomoUser;
  /** New values, only for the fields that changed. */
  changes?: FomoProfileFields;
  /** Old values, only for the fields that changed. */
  previous?: FomoProfileFields;
  /** When 1322 saw the change, not when the user made it. */
  observedAt?: number;
  receivedAt?: number;
}

export interface FomoEnvelope<Op extends FomoOp, D> {
  v: 1;
  t: "account";
  op: Op;
  /** Stable per event: dedupe on it across reconnects. */
  id: string;
  /** Unix ms, when 1322 sent the event. */
  ts: number;
  d: D;
}

export type FomoThesisEvent = FomoEnvelope<"thesis", FomoThesisData>;
export type FomoTradeEvent = FomoEnvelope<"trade", FomoTradeData>;
export type FomoTokenVerifiedEvent = FomoEnvelope<"token_verified", FomoTokenVerifiedData>;
export type FomoNewAccountEvent = FomoEnvelope<"new_account", FomoNewAccountData>;
export type FomoMultiUserEvent = FomoEnvelope<"multi_user", FomoSignalData>;
export type FomoListingEvent = FomoEnvelope<"listing", FomoSignalData>;
export type FomoMilestoneEvent = FomoEnvelope<"milestone", FomoSignalData>;
export type FomoProfileUpdateEvent = FomoEnvelope<"profile_update", FomoProfileUpdateData>;

export type FomoEvent =
  | FomoThesisEvent
  | FomoTradeEvent
  | FomoTokenVerifiedEvent
  | FomoNewAccountEvent
  | FomoMultiUserEvent
  | FomoListingEvent
  | FomoMilestoneEvent
  | FomoProfileUpdateEvent;

// ---- REST (https://fomo.1322.io, X-Api-Key or Authorization: Bearer <key>) ----

/** Global feed ids for `PUT /v1/feeds`. Feeds do not use a user or coin slot. */
export type FomoFeed = "joins" | "verified_all" | "large_trades" | "multi_user" | "listings" | "milestones";

/** What tracked users send. Default ["thesis", "trade"]; `profile_update` is off until added. */
export type FomoUserEvent = "thesis" | "trade" | "profile_update";

export interface FomoFilters {
  /** Drops smaller trades. Default 0. */
  min_trade_usd: number;
  /** Default ["buy", "sell"]. */
  trade_sides: ("buy" | "sell")[];
  user_events: FomoUserEvent[];
}

export interface FomoTrackedUser {
  id: string;
  handle: string;
  display_name?: string;
  /** Unix seconds. */
  added_at: number;
}

export interface FomoTrackedCoin {
  network_id: number;
  address: string;
  symbol?: string;
  /** Unix seconds. */
  added_at: number;
}

/** `GET /v1/dashboard` is flat. */
export interface FomoDashboardResponse {
  server_id: string;
  status: string;
  is_lifetime: boolean;
  /** Unix seconds; `null` on a lifetime plan. */
  expires_at: number | null;
  days_remaining: number;
  max_users: number;
  users_count: number;
  users: FomoTrackedUser[];
  max_coins: number;
  coins_count: number;
  coins: FomoTrackedCoin[];
  feeds: FomoFeed[];
  filters: FomoFilters;
  ws_enabled: boolean;
  /** wss://fomo.1322.io/fomo_<hex>, without the key. */
  ws_url: string;
  /** The same key as REST. */
  ws_key: string;
  discord_enabled: boolean;
  available_feeds: FomoFeed[];
}

export interface FomoTrackedResponse {
  users: FomoTrackedUser[];
  coins: FomoTrackedCoin[];
  feeds: FomoFeed[];
  limits: { users: number; coins: number };
}

export interface FomoTrackUserResponse {
  status: string;
  user: { id: string; handle: string; display_name?: string };
}

export interface FomoTrackCoinResponse {
  status: string;
  coin: { network_id: number; address: string; symbol?: string; name?: string; network?: string };
}

export interface FomoRemoveResponse {
  removed: boolean;
}

export interface FomoFeedsResponse {
  feeds: FomoFeed[];
  available: FomoFeed[];
}

export interface FomoFiltersResponse {
  filters: FomoFilters;
}

export interface FomoWsStatusResponse {
  connections: number;
  unique_ips: number;
  ips: string[];
  /** Your connection cap; a connection over it is refused with 429 before the upgrade. */
  max_ips: number;
  ws_enabled: boolean;
}
