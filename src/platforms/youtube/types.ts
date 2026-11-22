// Types for the YouTube WebSocket frames (upload, upgrade, deletion)
// documented at https://1322.io/docs/youtube. The YouTube REST endpoints
// (GET /v1/dashboard, POST /v1/track, POST /v1/untrack, GET /v1/list on
// https://youtube.1322.io) are documented there too but are not wrapped by
// this client yet -- see `YouTubeClient` in ./client.ts.

export interface UploadMessage {
  type: "upload";
  subtype: "video" | "short";
  channel: {
    id: string | null;
    name: string;
    url: string | null;
  };
  video: {
    id: string;
    url: string;
    title: string | null;
    metadata?: {
      duration_seconds?: number;
      category?: string;
    };
  };
  images: {
    seed: string | null;
    /** Best available thumb. */
    chosen: string | null;
  };
}

export interface UpgradeMessage {
  type: "upgrade";
  upgrade: {
    kind: "image";
    video_id: string;
    /** New HQ thumbnail. */
    url: string;
  };
}

export interface DeletionMessage {
  type: "deletion";
  video: {
    /** The deleted video's ID. */
    id: string;
    /** Original video URL. */
    url: string;
  };
  channel: {
    id: string | null;
    name: string;
    url: string | null;
  };
}

export type YouTubeTrackerMessage = UploadMessage | UpgradeMessage | DeletionMessage;
