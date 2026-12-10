import api from "../utils/axiosInstance";
import type { VideoJoin } from "./classes";

// ─── Watch on TV ─────────────────────────────────────────────────────────────
// The phone (signed in) asks for a 6-digit code; the TV (signed in to
// nothing) trades it for a view-only token and joins the class to receive.

/** Phone: a new code for this class. It works once, for 10 minutes. */
export const issueTvCode = async (classId: string): Promise<{ code: string; expiresAt: string }> => {
  const response = await api.post(`/api/v1/classes/${classId}/tv`);
  return response.data?.data ?? response.data;
};

/** Phone: is a TV showing this class for me? */
export const getTvStatus = async (classId: string): Promise<{ connected: boolean; since: string | null }> => {
  const response = await api.get(`/api/v1/classes/${classId}/tv`);
  return response.data?.data ?? response.data;
};

/** Phone: Disconnect TV. */
export const disconnectTv = async (classId: string) => {
  await api.delete(`/api/v1/classes/${classId}/tv`);
};

/** How the TV shows the class. */
export type TvVideo =
  | Exclude<VideoJoin, { provider: "meet" } | { provider: "broadcast" }>
  | { provider: "meet" }
  | {
      provider: "broadcast";
      live: { status: string; provider: "self" | "youtube" | "vimeo"; embedUrl: string | null };
      hlsToken: string | null;
    };

export interface TvRoomInfo {
  classId: string;
  title: string;
  startTime: string;
  endTime: string;
  closesAt: string;
  tutor: { id: string; name: string };
  /** Who connected this TV. */
  ownerName: string;
  iceServers: RTCIceServer[];
  video: TvVideo;
}

export type TvPresence =
  | { state: "live"; provider: string | null }
  | { state: "ended"; reason: string; message: string };

export const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

/**
 * The TV's calls go around the app's HTTP client on purpose: that client
 * attaches the site login and refreshes it on a 401, and a TV has neither.
 */
async function tvFetch<T>(path: string, init: RequestInit & { token?: string } = {}): Promise<T> {
  const { token, ...rest } = init;
  const res = await fetch(`${API_URL}/api/v1${path}`, {
    ...rest,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = Array.isArray(body?.message) ? body.message[0] : body?.message;
    const err = new Error(message || "Something went wrong") as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return (body?.data ?? body) as T;
}

export const pairTv = (code: string) =>
  tvFetch<{ token: string; classId: string; expiresAt: string }>("/tv/pair", {
    method: "POST",
    body: JSON.stringify({ code }),
  });

export const getTvRoom = (token: string) => tvFetch<TvRoomInfo>("/tv/room", { token });

export const pingTv = (token: string) => tvFetch<TvPresence>("/tv/presence", { method: "POST", token });

export const leaveTv = (token: string) =>
  tvFetch<{ ok: true }>("/tv/leave", { method: "POST", token }).catch(() => undefined);
