"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowLeft,
  Clock,
  Loader2,
  LogOut,
  Mic,
  MicOff,
  MonitorUp,
  MonitorX,
  PhoneOff,
  Users,
  Video,
  VideoOff,
} from "lucide-react";
import { getClassRoom, ClassRoomInfo, broadcastPathFor } from "@/services/classes";
import HostedRoom from "./HostedRoom";
import ShowOnTv from "./tv/ShowOnTv";
import { useAuthStore } from "@/store/auth";
import { useClassRoom, RoomPeer } from "@/hooks/useClassRoom";
import { useClassBoard } from "@/hooks/useClassBoard";
import { BoardStage, BoardToggle, LiveBoardPanel } from "./board/LiveBoardPanel";
import { cn } from "@/lib/utils";

/** Each API call keeps the login alive; a class is longer than the idle limit. */
const HEARTBEAT_MS = 4 * 60 * 1000;

const homeFor = (role?: string) =>
  role === "tutor" ? "/instructor/classes" : "/student/classes";

type ApiError = { response?: { status?: number; data?: { message?: string } }; message?: string };

const apiError = (e: unknown) =>
  (e as ApiError)?.response?.data?.message ||
  (e as ApiError)?.message ||
  "Could not open the class room.";

// ─── Camera + mic ─────────────────────────────────────────────────────────────

type DeviceProblem = null | "no-camera" | "no-devices";

/**
 * Ask for camera and mic, falling back to mic only, then to nothing: a
 * student without a camera can still see and hear the class.
 */
async function openDevices(): Promise<{ stream: MediaStream | null; problem: DeviceProblem }> {
  if (!navigator.mediaDevices?.getUserMedia) return { stream: null, problem: "no-devices" };
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" },
    });
    return { stream, problem: null };
  } catch {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      return { stream, problem: "no-camera" };
    } catch {
      return { stream: null, problem: "no-devices" };
    }
  }
}

// ─── Video tile ───────────────────────────────────────────────────────────────

function VideoTile({
  stream,
  name,
  label,
  muted,
  mirror,
  showVideo,
  micOff,
  status,
  contain,
  className,
}: {
  stream: MediaStream | null;
  name: string;
  label?: string;
  muted?: boolean;
  mirror?: boolean;
  showVideo: boolean;
  micOff?: boolean;
  status?: string | null;
  /** Fit the whole picture (a shared screen) instead of filling the tile. */
  contain?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current && ref.current.srcObject !== stream) ref.current.srcObject = stream;
  }, [stream]);

  const initials = name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className={cn("relative overflow-hidden rounded-2xl bg-neutral-900", className)}>
      {/* Kept mounted even with the camera off: it also plays the sound. */}
      <video
        ref={ref}
        autoPlay
        playsInline
        muted={muted}
        className={cn(
          "absolute inset-0 h-full w-full",
          contain ? "object-contain" : "object-cover",
          mirror && "-scale-x-100",
          !showVideo && "invisible",
        )}
      />
      {!showVideo && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="flex h-20 w-20 items-center justify-center rounded-full bg-primary/30 text-2xl font-bold text-white">
            {initials || "?"}
          </div>
        </div>
      )}
      {status && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/50 text-sm text-white">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" /> {status}
        </div>
      )}
      <div className="absolute bottom-2 left-2 flex items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1 text-xs font-medium text-white">
        {micOff && <MicOff className="h-3.5 w-3.5 text-red-400" />}
        <span className="max-w-[12rem] truncate">{name}</span>
        {label && <span className="text-white/60">· {label}</span>}
      </div>
    </div>
  );
}

function ControlButton({
  on,
  onClick,
  onIcon,
  offIcon,
  label,
  disabled,
  danger,
}: {
  on: boolean;
  onClick: () => void;
  onIcon: React.ReactNode;
  offIcon: React.ReactNode;
  label: string;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      aria-pressed={on}
      className={cn(
        "flex h-12 w-12 items-center justify-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-40",
        danger
          ? "bg-red-600 text-white hover:bg-red-700"
          : on
            ? "bg-white/15 text-white hover:bg-white/25"
            : "bg-red-500/90 text-white hover:bg-red-500",
      )}
    >
      {on ? onIcon : offIcon}
    </button>
  );
}

const connectionLabel = (peer: RoomPeer) => {
  if (peer.connection === "connected") return null;
  if (peer.connection === "disconnected" || peer.connection === "failed") return "Reconnecting…";
  return "Connecting…";
};

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function ClassRoomView({ classId }: { classId: string }) {
  const router = useRouter();
  const isAuthed = useAuthStore((s) => !!s.accessToken);

  useEffect(() => {
    if (!isAuthed) router.replace(`/login?redirect=/classes/${classId}/room`);
  }, [classId, isAuthed, router]);

  const room = useQuery({
    queryKey: ["classRoom", classId],
    queryFn: () => getClassRoom(classId),
    enabled: isAuthed,
    refetchInterval: HEARTBEAT_MS,
    // "Not open yet" or "not your class" will not change on a retry.
    retry: (count, e) => !(e as ApiError)?.response?.status && count < 3,
  });

  if (!isAuthed || room.isPending) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary/50" />
      </div>
    );
  }

  if (room.isError && !room.data) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 px-6 text-center">
        <AlertCircle className="h-10 w-10 text-red-400" />
        <p className="font-semibold text-foreground">{apiError(room.error)}</p>
        <button
          onClick={() => router.back()}
          className="mt-2 inline-flex items-center gap-2 text-sm text-primary hover:underline"
        >
          <ArrowLeft className="h-4 w-4" /> Go back
        </button>
      </div>
    );
  }

  return <RoomForService info={room.data!} />;
}

/**
 * The backend picks the video service per class: browser to browser for
 * small classes, a hosted service when that is not possible, and the
 * broadcast for classes no two-way service can take.
 */
function RoomForService({ info }: { info: ClassRoomInfo }) {
  const router = useRouter();
  const provider = info.video?.provider ?? "p2p";
  useEffect(() => {
    if (provider === "broadcast") router.replace(broadcastPathFor(info.classId, info.role));
  }, [provider, info.classId, info.role, router]);

  if (provider === "broadcast") {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary/50" />
      </div>
    );
  }
  if (provider !== "p2p") return <HostedRoom info={info} />;
  return <Room info={info} />;
}

function Room({ info }: { info: ClassRoomInfo }) {
  const router = useRouter();
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [problem, setProblem] = useState<DeviceProblem>(null);
  const [checking, setChecking] = useState(true);
  const streamRef = useRef<MediaStream | null>(null);

  const room = useClassRoom({ classId: info.classId, iceServers: info.iceServers, localStream: stream });
  const [boardOpen, setBoardOpen] = useState(false);
  const board = useClassBoard({
    classId: info.classId,
    open: boardOpen,
    enabled: room.status === "joined",
  });

  useEffect(() => {
    let cancelled = false;
    openDevices().then(({ stream, problem }) => {
      if (cancelled) {
        stream?.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;
      setStream(stream);
      setProblem(problem);
      setChecking(false);
    });
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  // Before joining, the mic/camera buttons just flip the local tracks.
  const [preAudio, setPreAudio] = useState(true);
  const [preVideo, setPreVideo] = useState(true);
  const setTrack = (kind: "audio" | "video", on: boolean) => {
    const track = kind === "audio" ? stream?.getAudioTracks()[0] : stream?.getVideoTracks()[0];
    if (track) track.enabled = on;
    (kind === "audio" ? setPreAudio : setPreVideo)(on);
  };

  const hasMic = Boolean(stream?.getAudioTracks().length);
  const hasCam = Boolean(stream?.getVideoTracks().length);
  const myName = info.role === "tutor" ? info.tutor.name : "You";
  const others =
    info.role === "tutor"
      ? info.students.map((s) => s.name).join(", ") || "your student"
      : info.tutor.name;

  const [ending, setEnding] = useState(false);
  const endClass = useCallback(async () => {
    if (!window.confirm("End the class for everyone? It will be marked completed.")) return;
    setEnding(true);
    const err = await room.endClass();
    setEnding(false);
    if (err) window.alert(err);
  }, [room]);

  const timeLeft = useTimeLeft(info.endTime);
  const back = () => router.push(homeFor(info.role));

  // ── After the class ──
  if (room.status === "ended" || room.status === "left" || room.status === "replaced") {
    const text =
      room.status === "ended"
        ? "The class has ended. Thank you!"
        : room.status === "replaced"
          ? "You opened this class in another tab or device, so it was closed here."
          : "You left the class room.";
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="text-lg font-semibold text-foreground">{text}</p>
        <div className="flex gap-3">
          {room.status !== "ended" && (
            <button
              onClick={() => window.location.reload()}
              className="rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:opacity-90"
            >
              Rejoin
            </button>
          )}
          <button
            onClick={back}
            className="rounded-xl border border-border px-5 py-2.5 text-sm font-semibold text-foreground hover:bg-muted"
          >
            Back to my classes
          </button>
        </div>
      </div>
    );
  }

  // ── Camera check before entering ──
  if (room.status === "idle" || room.status === "joining" || room.status === "error") {
    return (
      <div className="container mx-auto max-w-5xl px-4 py-8">
        <button
          onClick={back}
          className="mb-4 inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> My Classes
        </button>
        <div className="grid items-center gap-8 lg:grid-cols-[1.4fr_1fr]">
          <div>
            <VideoTile
              stream={stream}
              name={myName}
              muted
              mirror
              showVideo={hasCam && preVideo}
              micOff={!hasMic || !preAudio}
              status={checking ? "Starting camera…" : null}
              className="aspect-video w-full"
            />
            <div className="mt-4 flex justify-center gap-3">
              <ControlButton
                on={hasMic && preAudio}
                disabled={!hasMic}
                onClick={() => setTrack("audio", !preAudio)}
                onIcon={<Mic className="h-5 w-5" />}
                offIcon={<MicOff className="h-5 w-5" />}
                label={preAudio ? "Turn microphone off" : "Turn microphone on"}
              />
              <ControlButton
                on={hasCam && preVideo}
                disabled={!hasCam}
                onClick={() => setTrack("video", !preVideo)}
                onIcon={<Video className="h-5 w-5" />}
                offIcon={<VideoOff className="h-5 w-5" />}
                label={preVideo ? "Turn camera off" : "Turn camera on"}
              />
            </div>
          </div>

          <div className="space-y-4">
            <h1 className="text-2xl font-bold text-foreground">{info.title}</h1>
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Clock className="h-4 w-4" />
              {new Date(info.startTime).toLocaleString([], {
                weekday: "short",
                month: "short",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              })}{" "}
              – {new Date(info.endTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
            </p>
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Users className="h-4 w-4" /> With {others}
            </p>

            {problem === "no-camera" && (
              <p className="rounded-xl bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-300">
                No camera found or camera blocked. You can still join with your microphone.
              </p>
            )}
            {problem === "no-devices" && (
              <p className="rounded-xl bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-300">
                Camera and microphone are blocked. Allow them in your browser&apos;s address bar and
                reload, or join to watch and listen only.
              </p>
            )}
            {room.error && (
              <p className="rounded-xl bg-red-500/10 px-3 py-2 text-sm text-red-600 dark:text-red-400">
                {room.error}
              </p>
            )}

            <button
              onClick={room.join}
              disabled={checking || room.status === "joining"}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-3 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {room.status === "joining" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Video className="h-4 w-4" />
              )}
              {room.status === "joining" ? "Joining…" : "Join class"}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ── In the class ──
  // A TV someone connected only watches: it gets no tile.
  const peers = room.peers.filter((p) => p.info.role !== "tv");
  const sharing = room.media.screen;
  return (
    // Full screen over the site header, footer and chat bubble, as a call
    // should be — and so nothing scrolls under the video on a phone.
    <div className="fixed inset-0 z-[100] flex flex-col bg-neutral-950 text-white">
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <h1 className="truncate text-sm font-semibold sm:text-base">{info.title}</h1>
        <div className="flex shrink-0 items-center gap-2">
          <ShowOnTv classId={info.classId} provider="p2p" />
          <span className="rounded-full bg-white/10 px-3 py-1 text-xs">{timeLeft ?? "Time is up"}</span>
        </div>
      </div>

      <BoardStage
        open={boardOpen}
        className="px-3"
        board={<LiveBoardPanel board={board} onClose={() => setBoardOpen(false)} />}
        video={
          <div
            className={cn(
              "grid min-h-0 flex-1 gap-3",
              boardOpen
                ? // A strip of small tiles over the board on a phone, a column beside it wider up.
                  "auto-cols-[minmax(9rem,1fr)] grid-flow-col overflow-x-auto md:auto-cols-auto md:grid-flow-row md:grid-cols-1 md:overflow-y-auto"
                : peers.length <= 1
                  ? "grid-cols-1"
                  : "grid-cols-1 sm:grid-cols-2",
            )}
          >
            {peers.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 rounded-2xl bg-neutral-900 text-center text-white/70">
                <Loader2 className="h-6 w-6 animate-spin" />
                <p>Waiting for {others} to join…</p>
              </div>
            ) : (
              peers.map((p) => (
                <VideoTile
                  key={p.info.socketId}
                  stream={p.stream}
                  name={p.info.name}
                  label={p.media.screen ? "Sharing screen" : p.info.role === "tutor" ? "Tutor" : undefined}
                  showVideo={Boolean(p.stream) && (p.media.video || p.media.screen)}
                  contain={p.media.screen}
                  micOff={!p.media.audio}
                  status={connectionLabel(p)}
                  className={boardOpen ? "min-h-0 md:min-h-[140px]" : "min-h-[180px]"}
                />
              ))
            )}
          </div>
        }
      />

      {/* Self view, picture-in-picture */}
      <div
        className={cn(
          "pointer-events-none absolute bottom-24 z-10 w-32 sm:w-48",
          // With the board open it moves off the drawing: over the video column, and not on a phone.
          boardOpen ? "left-4 hidden md:block" : "right-4",
        )}
      >
        <VideoTile
          stream={stream}
          name="You"
          label={sharing ? "Sharing screen" : undefined}
          muted
          mirror
          showVideo={hasCam && room.media.video}
          micOff={!room.media.audio}
          className="aspect-video w-full shadow-lg ring-1 ring-white/20"
        />
      </div>

      <div className="flex flex-wrap items-center justify-center gap-3 px-4 py-4">
        <ControlButton
          on={room.media.audio}
          disabled={!hasMic}
          onClick={room.toggleAudio}
          onIcon={<Mic className="h-5 w-5" />}
          offIcon={<MicOff className="h-5 w-5" />}
          label={room.media.audio ? "Turn microphone off" : "Turn microphone on"}
        />
        <ControlButton
          on={room.media.video}
          disabled={!hasCam}
          onClick={room.toggleVideo}
          onIcon={<Video className="h-5 w-5" />}
          offIcon={<VideoOff className="h-5 w-5" />}
          label={room.media.video ? "Turn camera off" : "Turn camera on"}
        />
        <ControlButton
          on={!sharing}
          onClick={sharing ? room.stopScreenShare : room.startScreenShare}
          onIcon={<MonitorUp className="h-5 w-5" />}
          offIcon={<MonitorX className="h-5 w-5" />}
          label={sharing ? "Stop sharing screen" : "Share screen"}
        />
        <BoardToggle
          open={boardOpen}
          unseen={board.unseen}
          onClick={() => {
            board.markSeen();
            setBoardOpen((o) => !o);
          }}
          className="h-12 rounded-full px-4 text-sm"
        />
        <ControlButton
          on
          danger
          onClick={room.leave}
          onIcon={<LogOut className="h-5 w-5" />}
          offIcon={<LogOut className="h-5 w-5" />}
          label="Leave the class room"
        />
        {info.role === "tutor" && (
          <button
            type="button"
            onClick={endClass}
            disabled={ending}
            className="ml-2 inline-flex h-12 items-center gap-2 rounded-full bg-red-600 px-5 text-sm font-semibold hover:bg-red-700 disabled:opacity-50"
          >
            <PhoneOff className="h-4 w-4" /> End class
          </button>
        )}
      </div>
    </div>
  );
}

/** "42 min left" until the scheduled end, refreshed every 30 seconds. */
function useTimeLeft(endTime: string) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  const ms = new Date(endTime).getTime() - now;
  if (ms <= 0) return null;
  const min = Math.ceil(ms / 60_000);
  return min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min left` : `${min} min left`;
}
