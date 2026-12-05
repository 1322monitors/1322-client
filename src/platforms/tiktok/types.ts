// Types transcribed from https://1322.io/docs (TikTok reference: "WS Data
// Types" and "Management API") and https://1322.io/docs/tiktok.
//
// Two frame schemas share one stream. Content events (uploads, reposts,
// LIVE start and end) are `1322.tiktok.event.v1`; the media-ready frame is
// the smaller `1322.tiktok.media.v1`. Branch on `type`.

export type TikTokEventType =
  /** The creator posted a new video, photo or carousel. */
  | "tiktok.upload.created"
  /** The creator reposted someone else's video. */
  | "tiktok.repost.created"
  /** The creator went live. */
  | "tiktok.live.started"
  /** The live session ended. Sent once the end is confirmed. */
  | "tiktok.live.ended";

/** What the post is, so you can branch without inspecting media. */
export type TikTokContentKind = "video" | "photo" | "carousel";

export interface TikTokMusicInfo {
  title?: string;
  author_name?: string;
  /** `true` only for the creator's own sound; absent otherwise. */
  original?: true;
  /** Seconds. */
  duration?: number;
}

export interface TikTokAuthor {
  /** Stable across username changes. */
  sec_uid?: string;
  username?: string;
  display_name?: string;
  avatar_url?: string;
  /** Present (as `true`) only when the creator is verified; absent otherwise. Test for presence, not for `false`. */
  verified?: true;
}

export interface TikTokAccount {
  sec_uid?: string;
  username?: string;
  display_name?: string;
  /** Present (as `true`) only when the creator is verified; absent otherwise. */
  verified?: true;
}

export interface TikTokEventObject {
  // upload / repost
  video_id?: string;
  url?: string;
  kind?: TikTokContentKind;
  title?: string;
  description?: string;
  cover_url?: string;
  avatar_url?: string;
  /** Parsed out of `description`, WITHOUT the leading `@`. */
  mentions?: string[];
  /** Parsed out of `description`, WITHOUT the leading `#`. */
  hashtags?: string[];
  /** Video length in seconds. */
  duration?: number;
  music?: TikTokMusicInfo;
  /** Photo posts and carousels carry images instead of a video. */
  image_urls?: string[];
  /**
   * The playable file. Content frames do not carry it (and there is no
   * `play_url`); it arrives on the `tiktok.media.ready` frame.
   */
  media_url?: string;
  /** On `tiktok.repost.created`: the reposted creator. An object, not a username string. */
  original_author?: TikTokAuthor;

  // live.started / live.ended
  /** The same `room_id` on the start and the end of one session. */
  room_id?: string;
  previous_state?: string;
  current_state?: string;
  session_generation?: number;
}

/** Content event: schema `1322.tiktok.event.v1`. */
export interface TikTokEvent<T extends TikTokEventType = TikTokEventType> {
  schema: "1322.tiktok.event.v1";
  /** Unique per event. Dedupe on it across reconnects. */
  event_id: string;
  /** Monotonic per stream, when present. */
  sequence?: number;
  type: T;
  platform: "tiktok";
  account: TikTokAccount;
  object?: TikTokEventObject;
  /** ISO-8601, when TikTok published it. Uploads carry it; reposts and LIVE frames send `null`. */
  occurred_at?: string | null;
  /** ISO-8601, when 1322 emitted the event. Sort on this for a total order. */
  observed_at: string;
  /** Live stream only: nothing is queued or replayed while you are disconnected. */
  delivery?: { mode: "live_only" };
}

/**
 * Media-ready frame: schema `1322.tiktok.media.v1`. No `account`, no
 * `sequence`. It repeats the `event_id` of an upload that was already
 * announced, once the file can be fetched: attach it to that upload, do not
 * render it as a second post. `object.media_url` is a short-lived signed
 * URL that needs no API key.
 */
export interface TikTokMediaReadyEvent {
  schema: "1322.tiktok.media.v1";
  event_id: string;
  type: "tiktok.media.ready";
  platform: "tiktok";
  observed_at: string;
  object: {
    video_id?: string;
    url?: string;
    media_url?: string;
  };
}

export type TikTokMessage = TikTokEvent | TikTokMediaReadyEvent;

// ---- REST (https://tiktok.1322.io, X-API-Key or Authorization: Bearer <api_key>) ----

export interface TikTokClientRecord {
  client_id: string;
  name: string;
  status: string;
  /** RFC3339. Absent (not null) on a client with no term set yet. */
  expires_at?: string;
  max_accounts: number;
  tracked_count: number;
  api_enabled: boolean;
  websocket_enabled: boolean;
  discord_enabled: boolean;
}

export interface TikTokStatusResponse {
  client: TikTokClientRecord;
  ready: boolean;
}

export interface TikTokLimitsResponse {
  accounts: { maximum: number; current: number; remaining: number };
  ws_max_connections_per_ip: number;
  ws_max_connections: number;
}

export interface TikTokTrack {
  track_id: string;
  username: string;
  sec_uid: string;
  /** e.g. ["upload", "repost", "live"] */
  events: string[];
  state: string;
  ws_delivery: boolean;
  discord_delivery: boolean;
}

export interface TikTokListResponse {
  tracks: TikTokTrack[];
  count: number;
}

export interface TikTokWsStatusResponse {
  enabled: boolean;
  /** Opaque, account-specific `/ws/<32 hex>` path. */
  path: string;
  current_connections: number;
  unique_ips: number;
  max_connections: number;
  max_per_ip: number;
}

/** `GET /v1/dashboard` is nested: `client`, `limits`, `tracks`, `websocket`. */
export interface TikTokDashboardResponse {
  client: TikTokClientRecord;
  limits: TikTokLimitsResponse;
  tracks: TikTokTrack[];
  websocket: TikTokWsStatusResponse;
}

export interface TikTokTrackResponse {
  status: string;
  message: string;
  track_id: string;
  username: string;
  sec_uid: string;
  tracked: string[];
  current: number;
  max_accounts: number;
}

export interface TikTokUntrackResponse {
  status: string;
  message: string;
  track_id: string;
  username: string;
  current: number;
  max_accounts: number;
}

/** A creator for `track()`: a username string, or `{ sec_uid }`. */
export type TikTokCreatorRef = string | { username: string } | { sec_uid: string };

/** A creator for `untrack()`: a username string, or `{ sec_uid }` or `{ track_id }`. */
export type TikTokUntrackRef = TikTokCreatorRef | { track_id: string };
