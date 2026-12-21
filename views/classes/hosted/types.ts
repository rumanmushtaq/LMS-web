import type { VideoJoin } from "@/services/classes";

/** What every hosted video service's room component receives. */
export interface HostedRoomProps<P extends VideoJoin["provider"]> {
  join: Extract<VideoJoin, { provider: P }>;
  /** The person's name, for services that show it. */
  name: string;
  isTutor: boolean;
  /** The person left the call from the service's own controls. */
  onLeft: () => void;
  /** The call is up (the person is in the room). */
  onConnected: () => void;
  /** Report that the service could not connect, or dropped. */
  onFailed: (message: string) => void;
  /**
   * The person's camera or microphone could not start (blocked, missing or
   * in use by another app). The service itself works, so the class stays on it.
   */
  onDeviceProblem: (message: string) => void;
  /**
   * A paired TV (Watch on TV): join to watch and listen only. No camera,
   * microphone or call controls; the class is shown big for a TV.
   */
  viewOnly?: boolean;
}

/** The message from an SDK or API error, or `fallback`. */
export const errorMessage = (e: unknown, fallback: string): string => {
  const err = e as { response?: { data?: { message?: string } }; errorMsg?: string; message?: string } | null;
  return err?.response?.data?.message || err?.errorMsg || err?.message || fallback;
};
