// Types transcribed from https://1322.io/docs (News Feed section).

export interface NewsMediaAttachment {
  url: string;
  type: "image" | "video";
  caption?: string;
}

export interface WebSocketNewsFeedPayload {
  /** Provider, e.g. "BBC News" | "NYPost" | "Fox News" | ... */
  feed: string;
  /** Unique article ID (typically a URL hash). Use this for deduplication. */
  guid: string;
  url: string;
  title: string;
  publish_time: string;
  modified_time?: string;
  primary_category: string;
  categories: string[];
  author: string;
  keywords: string[];
  description: string;
  summary: string;
  media: NewsMediaAttachment[];
  /** Complete extracted article body text. */
  full_text: string;
  language?: string;
  copyright?: string | null;
  _event_type: "LIVE_POST";
  /** ISO-8601 dispatch timestamp. */
  _sent_time: string;
}

// ---- Management API (REST) ----

export interface NewsDashboardFeed {
  name: string;
  subscribed_at: string;
}

/** `GET /v1/dashboard`: the whole subscription in one flat call. */
export interface NewsDashboardResponse {
  server_id: string;
  status: string;
  is_lifetime: boolean;
  /** Unix seconds. */
  expires_at: number | null;
  days_remaining: number | null;
  max_feeds: number;
  current_feeds: number;
  remaining_slots: number;
  ws_enabled: boolean;
  /** Your own stream URL, without the key; empty when WebSocket delivery is off. */
  ws_url: string;
  /** The WebSocket key. It is not the API key. */
  ws_key: string;
  discord_enabled: boolean;
  /** The feeds you are subscribed to. */
  feeds: NewsDashboardFeed[];
  /** Every feed name that `track()` accepts. */
  available_feeds: string[];
}

export interface NewsSubscribeResponse {
  status: string;
  feed: string;
  feeds: string[];
  current: number;
  max_feeds: number;
}

export interface NewsUnsubscribeResponse {
  status: string;
  feed: string;
  feeds: string[];
  current: number;
  max_feeds: number;
}
