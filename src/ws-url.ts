import { ConfigError } from "./errors.js";

/** Adds `key=<key>` to a WebSocket URL, unless the URL already has a `key` parameter. */
export function withWsKey(url: string, key: string): string {
  if (new URL(url).searchParams.has("key")) return url;
  const separator = url.includes("?") ? "&" : "?";
  return `${url}${separator}key=${encodeURIComponent(key)}`;
}

export interface KeyedWsUrlOptions {
  /** Source name for error messages, e.g. "Instagram". */
  source: string;
  /** Host that a path is joined to, e.g. "wss://truth.1322.io". */
  wsHost: string;
  wsUrl?: string | undefined;
  wsPath?: string | undefined;
  wsKey?: string | undefined;
  /** Reads the account's own WebSocket URL (or path) and WS key over REST. Called only when something is missing. */
  fetchIssued: () => Promise<{ url?: string | undefined; path?: string | undefined; key?: string | undefined }>;
}

/**
 * Final URL for the sources whose stream takes the WS key as `?key=`
 * (Truth Social, Instagram, Binance Square, News). An explicit `wsUrl` wins:
 * it is used as is, plus `wsKey` when one is given and the URL has no key
 * yet. Otherwise whatever is missing is read from the account over REST.
 * The API key is never used here: these streams refuse it.
 */
export async function resolveKeyedWsUrl(opts: KeyedWsUrlOptions): Promise<string> {
  if (opts.wsUrl) return opts.wsKey ? withWsKey(opts.wsUrl, opts.wsKey) : opts.wsUrl;

  let url = joinPath(opts.wsHost, opts.wsPath);
  let key = opts.wsKey;
  if (!url || !key) {
    const issued = await opts.fetchIssued();
    url = url || issued.url || joinPath(opts.wsHost, issued.path);
    key = key || issued.key;
  }
  if (!url || !key) {
    throw new ConfigError(
      `${opts.source}: this account has no WebSocket URL or WS key. Check that your plan includes WebSocket delivery (https://1322.io/pricing).`
    );
  }
  return withWsKey(url, key);
}

function joinPath(host: string, path: string | undefined): string | undefined {
  if (!path) return undefined;
  return `${host}${path.startsWith("/") ? path : `/${path}`}`;
}
