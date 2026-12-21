import { withIdempotencyKey } from "@/lib/checkout";
import api from '../utils/axiosInstance';

export enum ClassStatus {
  PENDING_APPROVAL = 'PENDING_APPROVAL',
  SCHEDULED = 'SCHEDULED',
  ONGOING = 'ONGOING',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
  MISSED = 'MISSED',
}

export interface ClassSession {
  _id: string;
  /** 'group' classes are sold by the seat; 'private' is the 1-to-1 product. */
  visibility?: 'private' | 'group';
  maxStudents?: number;
  price?: number;
  inviteToken?: string | null;
  leftStudents?: any[];
  tutorId: any;
  requestedBy?: any;
  title: string;
  description: string;
  students: any[];
  courseId?: any;
  meetingLink?: string;
  startTime: string;
  endTime: string;
  status: ClassStatus;
  declineReason?: string;
  /** Set once something was drawn on the class whiteboard. */
  boardSavedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateClassPayload {
  title: string;
  description: string;
  courseId?: string;
  meetingLink?: string;
  startTime: string;
  endTime: string;
  status?: ClassStatus;
}

export interface RequestClassPayload {
  tutorId: string;
  title: string;
  description: string;
  startTime: string;
  endTime: string;
}

export const getClasses = async () => {
  const response = await api.get('/api/v1/classes');
  return response.data;
};

export const getClassById = async (id: string) => {
  const response = await api.get(`/api/v1/classes/${id}`);
  return response.data;
};

export const createClass = async (payload: CreateClassPayload) => {
  const response = await api.post('/api/v1/classes', payload);
  return response.data;
};

/** Student: request a class from a specific tutor */
export const requestClass = async (payload: RequestClassPayload) => {
  const response = await api.post('/api/v1/classes/request', payload);
  return response.data;
};

/** Tutor: get all pending class requests for them */
export const getClassRequests = async () => {
  const response = await api.get('/api/v1/classes/requests');
  return response.data;
};

/** Tutor: approve a class request, optionally providing a meeting link */
export const approveClass = async (id: string, meetingLink?: string) => {
  const response = await api.patch(`/api/v1/classes/${id}/approve`, { meetingLink });
  return response.data;
};

/** Tutor: decline a class request with an optional reason */
export const declineClass = async (id: string, declineReason?: string) => {
  const response = await api.patch(`/api/v1/classes/${id}/decline`, { declineReason });
  return response.data;
};

export const updateClass = async (id: string, payload: Partial<CreateClassPayload>) => {
  const response = await api.patch(`/api/v1/classes/${id}`, payload);
  return response.data;
};

export const deleteClass = async (id: string) => {
  const response = await api.delete(`/api/v1/classes/${id}`);
  return response.data;
};

export const enrollInClass = async (id: string) => {
  const response = await api.post(`/api/v1/classes/${id}/enroll`);
  return response.data;
};

// ─── Live class (Vimeo broadcast + Q&A chat) ─────────────────────────────────

export enum LiveStatus {
  IDLE = "idle",
  LIVE = "live",
  ENDED = "ended",
}

export interface LiveWatchInfo {
  classId: string;
  title: string;
  status: ClassStatus;
  startTime: string;
  endTime: string;
  live: {
    status: LiveStatus;
    embedUrl: string | null;
    conversationId: string | null;
    recordingUrl: string | null;
    provider?: string;
  };
}

export interface LiveBroadcastInfo {
  classId: string;
  title: string;
  status: LiveStatus;
  startTime: string;
  endTime: string;
  provider?: string;
  rtmpUrl: string | null;
  streamKey: string | null;
  embedUrl: string | null;
  conversationId: string | null;
  vimeoEventId: string | null;
}

/** Student/tutor: get embed URL + Q&A room to watch a live class. */
export const getLiveWatchInfo = async (id: string): Promise<LiveWatchInfo> => {
  const response = await api.get(`/api/v1/classes/${id}/live/watch`);
  return response.data?.data ?? response.data;
};

/** Tutor: provision the Vimeo event + Q&A room (idempotent). */
export const setupLive = async (id: string): Promise<LiveBroadcastInfo> => {
  const response = await api.post(`/api/v1/classes/${id}/live/setup`);
  return response.data?.data ?? response.data;
};

/** Tutor: get RTMP ingest credentials for OBS. */
export const getBroadcastInfo = async (id: string): Promise<LiveBroadcastInfo> => {
  const response = await api.get(`/api/v1/classes/${id}/live/broadcast`);
  return response.data?.data ?? response.data;
};

/** Tutor: flip the broadcast live and notify students. */
export const startLive = async (id: string) => {
  const response = await api.post(`/api/v1/classes/${id}/live/start`);
  return response.data?.data ?? response.data;
};

/** Tutor: end the broadcast and complete the class. */
export const endLive = async (id: string) => {
  const response = await api.post(`/api/v1/classes/${id}/live/end`);
  return response.data?.data ?? response.data;
};

/** Self-hosted streams: short-lived, class-scoped token for the HLS player. */
export const getPlaybackToken = async (id: string): Promise<{ token: string }> => {
  const response = await api.get(`/api/v1/live-hls/${id}/token`);
  return response.data?.data ?? response.data;
};

// ─── Group classes ───────────────────────────────────────────────────────────

export interface CreateGroupClassPayload {
  title: string;
  description: string;
  /** ISO 8601 — convert from a datetime-local input before sending. */
  startTime: string;
  endTime: string;
  maxStudents: number;
  price: number;
}

/** What the invite link shows to a student who has not paid yet. */
export interface GroupClassPreview {
  classId: string;
  title: string;
  description: string;
  startTime: string;
  endTime: string;
  price: number;
  /** What `price` is denominated in — a bare number is not a price. */
  currency?: string;
  maxStudents: number;
  seatsLeft: number;
  open: boolean;
}

export interface ClassRoster {
  students: any[];
  /** Left or were removed — they cannot rejoin. */
  departed: any[];
  seatsLeft: number;
}

/**
 * Payment instructions returned when a seat purchase starts. `redirect` sends
 * the buyer to the provider; `client_secret` is confirmed in-page.
 */
export interface SeatPurchaseResult {
  paymentId: string;
  provider: string;
  grossMinor: number;
  currency: string;
  instruction:
    | { kind: "redirect"; redirectUrl: string }
    | { kind: "client_secret"; clientSecret: string; publishableKey?: string };
}

/** Tutor: open a group class. The response carries the `inviteToken`. */
export const createGroupClass = async (payload: CreateGroupClassPayload) => {
  const response = await api.post('/api/v1/classes/group', payload);
  return response.data;
};

/** Anyone with the link: the offer behind an invite token. */
export const getGroupClassInvite = async (
  token: string,
): Promise<GroupClassPreview> => {
  const response = await api.get(`/api/v1/classes/invite/${token}`);
  return response.data?.data ?? response.data;
};

/**
 * Student: pay for a seat. The seat is granted by the settled payment, not by
 * this call — there is no endpoint that enrols a student directly.
 */
export const purchaseSeat = async (
  id: string,
  paymentMethod: string,
  idempotencyKey: string,
): Promise<SeatPurchaseResult> => {
  const response = await api.post(
    `/api/v1/classes/${id}/purchase`,
    { paymentMethod },
    withIdempotencyKey(idempotencyKey),
  );
  return response.data?.data ?? response.data;
};

/** Student: leave a group class. Permanent — they cannot rejoin. */
export const leaveClass = async (id: string) => {
  const response = await api.post(`/api/v1/classes/${id}/leave`);
  return response.data;
};

/** Tutor: who is enrolled, and who has left. */
export const getClassRoster = async (id: string): Promise<ClassRoster> => {
  const response = await api.get(`/api/v1/classes/${id}/roster`);
  return response.data?.data ?? response.data;
};

/** Tutor: remove a student. Permanent, exactly like leaving. */
export const removeStudentFromClass = async (id: string, studentId: string) => {
  const response = await api.delete(`/api/v1/classes/${id}/students/${studentId}`);
  return response.data;
};

// ─── Two-way class room (video browser to browser) ──────────────────────────

export type RoomRole = 'tutor' | 'student';

export interface ClassRoomInfo {
  classId: string;
  title: string;
  status: ClassStatus;
  startTime: string;
  endTime: string;
  /** The room shuts this long after the scheduled end. */
  closesAt: string;
  role: RoomRole;
  tutor: { id: string; name: string };
  students: { id: string; name: string }[];
  maxParticipants: number;
  iceServers: RTCIceServer[];
  /** Which video service the class runs on, and how to join it. */
  video?: VideoJoin;
}

/**
 * The backend picks one video service per class and moves to the next one
 * before any free monthly limit is reached. `broadcast` means the class is
 * too big for a two-way room and uses the one-way broadcast + Q&A.
 */
export type VideoJoin =
  | { provider: 'p2p' }
  | { provider: 'livekit_cloud' | 'livekit_self'; url: string; token: string }
  | {
      provider: 'stream';
      apiKey: string;
      token: string;
      callType: string;
      callId: string;
      user: { id: string; name: string };
    }
  | { provider: 'hms'; authToken: string }
  | { provider: 'agora'; appId: string; channel: string; uid: string; token: string }
  | { provider: 'daily'; url: string; token: string }
  | { provider: 'meet'; url: string }
  | { provider: 'broadcast' };

export type VideoProvider = VideoJoin['provider'];

/** Once a minute from a hosted room: attendance + the service's minute count. */
export const pingClassRoom = async (id: string): Promise<{ provider: VideoProvider | null }> => {
  const response = await api.post(`/api/v1/classes/${id}/room/presence`);
  return response.data?.data ?? response.data;
};

export const leaveClassRoom = async (id: string) => {
  await api.post(`/api/v1/classes/${id}/room/leave`);
};

/** Tutor: end the class for everyone (hosted rooms). */
export const endClassRoom = async (id: string) => {
  await api.post(`/api/v1/classes/${id}/room/end`);
};

/** Tutor: the video is not working, move the class to the next service. */
export const switchClassVideo = async (id: string): Promise<{ provider: VideoProvider }> => {
  const response = await api.post(`/api/v1/classes/${id}/room/switch`);
  return response.data?.data ?? response.data;
};

/** Tutor or enrolled student: room details and the STUN/TURN servers. */
export const getClassRoom = async (id: string): Promise<ClassRoomInfo> => {
  const response = await api.get(`/api/v1/classes/${id}/room`);
  return response.data?.data ?? response.data;
};

/**
 * Which room a class opens in. A 1-to-1 class and groups of up to 15 meet
 * face to face (the backend picks the video service); bigger groups use the
 * one-way broadcast + Q&A. The room page also redirects to the broadcast if
 * no video service can take the class.
 */
export const usesTwoWayRoom = (cls: Pick<ClassSession, 'visibility' | 'maxStudents'>) =>
  cls.visibility !== 'group' || (cls.maxStudents ?? 0) <= 15;

/** Where the one-way broadcast lives, for each role. */
export const broadcastPathFor = (classId: string, role: RoomRole) =>
  role === 'tutor' ? `/instructor/classes/${classId}/live` : `/student/classes/${classId}/live`;

// ─── Whiteboard ──────────────────────────────────────────────────────────────

/**
 * One shape on the class whiteboard (an Excalidraw element). Only the
 * fields the sync merges on are typed; the rest travels untouched.
 */
export interface BoardElement {
  id: string;
  type: string;
  version: number;
  versionNonce?: number;
  isDeleted?: boolean;
  [key: string]: unknown;
}

export interface ClassBoard {
  classId: string;
  title: string;
  elements: BoardElement[];
  updatedAt: string | null;
}

/** The saved whiteboard, read-only: the class's tutor and students, also after the class. */
export const getClassBoard = async (id: string): Promise<ClassBoard> => {
  const response = await api.get(`/api/v1/classes/${id}/board`);
  return response.data?.data ?? response.data;
};

/** Where a class's saved whiteboard opens. */
export const boardPathFor = (classId: string) => `/classes/${classId}/board`;
