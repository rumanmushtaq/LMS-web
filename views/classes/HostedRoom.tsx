"use client";

import { useCallback, useEffect, useRef, useState, type ComponentType } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { Loader2, PhoneOff, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  ClassRoomInfo,
  VideoJoin,
  endClassRoom,
  leaveClassRoom,
  pingClassRoom,
  switchClassVideo,
} from "@/services/classes";
import { errorMessage, type HostedRoomProps } from "./hosted/types";
import ShowOnTv from "./tv/ShowOnTv";
import { useClassBoard } from "@/hooks/useClassBoard";
import { BoardStage, BoardToggle, LiveBoardPanel } from "./board/LiveBoardPanel";
// The services' call styles load with the room page: imported from the
// lazily loaded call components, they never reached the page in development.
import "@livekit/components-styles";
import "@stream-io/video-react-sdk/dist/css/styles.css";

/** Each service's SDK only loads in the browser, and only for its own classes. */
const loading = () => (
  <div className="flex h-full items-center justify-center">
    <Loader2 className="h-8 w-8 animate-spin text-white/60" />
  </div>
);
// Each component takes its own service's join details; the provider key picks the match.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ROOMS: Record<string, ComponentType<HostedRoomProps<any>>> = {
  livekit_cloud: dynamic(() => import("./hosted/LiveKitRoomView"), { ssr: false, loading }),
  livekit_self: dynamic(() => import("./hosted/LiveKitRoomView"), { ssr: false, loading }),
  stream: dynamic(() => import("./hosted/StreamRoomView"), { ssr: false, loading }),
  hms: dynamic(() => import("./hosted/HmsRoomView"), { ssr: false, loading }),
  agora: dynamic(() => import("./hosted/AgoraRoomView"), { ssr: false, loading }),
  daily: dynamic(() => import("./hosted/DailyRoomView"), { ssr: false, loading }),
  meet: dynamic(() => import("./hosted/MeetRoomView"), { ssr: false, loading }),
};

/** One ping a minute counts one minute against the service's free allowance. */
const PING_MS = 60 * 1000;

const homeFor = (role?: string) => (role === "tutor" ? "/instructor/classes" : "/student/classes");

type Phase = "in" | "left" | "ended";

/**
 * The class room on a hosted video service (LiveKit, Stream, 100ms, Agora,
 * Daily or a Meet link). The service draws the call; this page around it
 * keeps the attendance and minute count, follows the class if it is moved to
 * another service, and gives the tutor End class and Switch service.
 */
export default function HostedRoom({ info }: { info: ClassRoomInfo }) {
  const router = useRouter();
  // Keep the first join details: the room info is refreshed every few
  // minutes, and a new token must not reconnect the call.
  const [join] = useState(info.video as Exclude<VideoJoin, { provider: "p2p" | "broadcast" }>);
  const [phase, setPhase] = useState<Phase>("in");
  const [problem, setProblem] = useState<string | null>(null);
  const [deviceProblem, setDeviceProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState<null | "end" | "switch">(null);
  const isTutor = info.role === "tutor";
  // The board syncs over its own socket, so it works on every service.
  const [boardOpen, setBoardOpen] = useState(false);
  const board = useClassBoard({ classId: info.classId, open: boardOpen, enabled: phase === "in" });
  const switched = useRef(false);
  const connected = useRef(false);
  const onConnected = useCallback(() => {
    connected.current = true;
    setProblem(null);
  }, []);

  const ping = useCallback(async () => {
    try {
      const { provider } = await pingClassRoom(info.classId);
      // The tutor moved the class to another service: follow it.
      if (provider && provider !== join.provider && !switched.current) {
        switched.current = true;
        window.location.reload();
      }
    } catch (e) {
      if (/ended/i.test(errorMessage(e, ""))) setPhase("ended");
    }
  }, [info.classId, join.provider]);

  useEffect(() => {
    if (phase !== "in") return;
    ping();
    const id = setInterval(ping, PING_MS);
    return () => clearInterval(id);
  }, [phase, ping]);

  const leave = useCallback(async () => {
    setPhase("left");
    await leaveClassRoom(info.classId).catch(() => {});
  }, [info.classId]);

  const endClass = async () => {
    if (!window.confirm("End the class for everyone? It will be marked completed.")) return;
    setBusy("end");
    try {
      await endClassRoom(info.classId);
      setPhase("ended");
    } catch (e) {
      window.alert(errorMessage(e, "Could not end the class"));
    } finally {
      setBusy(null);
    }
  };

  const switchService = useCallback(async () => {
    setBusy("switch");
    try {
      await switchClassVideo(info.classId);
      switched.current = true;
      window.location.reload();
    } catch (e) {
      setBusy(null);
      setProblem(errorMessage(e, "Could not switch the video service"));
    }
  }, [info.classId]);

  const onFailed = useCallback(
    (message: string) => {
      setProblem(message);
      // When the tutor cannot connect at all, the service is the likely
      // cause: move the whole class to the next one. A drop after the call
      // was up is more likely the network; the service tries to reconnect
      // and the tutor can still switch by hand.
      if (isTutor && !connected.current && !switched.current) switchService();
    },
    [isTutor, switchService],
  );

  if (phase !== "in") {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="text-lg font-semibold text-foreground">
          {phase === "ended" ? "The class has ended. Thank you!" : "You left the class room."}
        </p>
        <div className="flex gap-3">
          {phase === "left" && (
            <button
              onClick={() => window.location.reload()}
              className="rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:opacity-90"
            >
              Rejoin
            </button>
          )}
          <button
            onClick={() => router.push(homeFor(info.role))}
            className="rounded-xl border border-border px-5 py-2.5 text-sm font-semibold text-foreground hover:bg-muted"
          >
            Back to my classes
          </button>
        </div>
      </div>
    );
  }

  const Call = ROOMS[join.provider];
  return (
    <div className="fixed inset-0 z-[100] flex flex-col bg-neutral-950 text-white">
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <h1 className="truncate text-sm font-semibold sm:text-base">{info.title}</h1>
        <div className="flex shrink-0 items-center gap-2">
          <ShowOnTv classId={info.classId} provider={join.provider} />
          <BoardToggle
            open={boardOpen}
            unseen={board.unseen}
            onClick={() => {
              board.markSeen();
              setBoardOpen((o) => !o);
            }}
            className="rounded-full px-3 py-1.5 text-xs [&_svg]:h-3.5 [&_svg]:w-3.5"
          />
          {isTutor && (
            <>
              <button
                type="button"
                onClick={switchService}
                disabled={busy !== null}
                title="Move the class to the next video service"
                className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold hover:bg-white/20 disabled:opacity-50"
              >
                <RefreshCw className={busy === "switch" ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} />
                Video not working?
              </button>
              <button
                type="button"
                onClick={endClass}
                disabled={busy !== null}
                className="inline-flex items-center gap-1.5 rounded-full bg-red-600 px-3 py-1.5 text-xs font-semibold hover:bg-red-700 disabled:opacity-50"
              >
                <PhoneOff className="h-3.5 w-3.5" /> End class
              </button>
            </>
          )}
        </div>
      </div>
      {problem && (
        <p className="mx-4 mb-2 rounded-lg bg-red-500/15 px-3 py-2 text-sm text-red-200">
          {problem}
          {!isTutor && " — try Rejoin, or ask your tutor to switch the video service."}
        </p>
      )}
      {deviceProblem && (
        <p className="mx-4 mb-2 rounded-lg bg-amber-500/15 px-3 py-2 text-sm text-amber-100">{deviceProblem}</p>
      )}
      <BoardStage
        open={boardOpen}
        className={boardOpen ? "px-3 pb-3" : undefined}
        board={<LiveBoardPanel board={board} onClose={() => setBoardOpen(false)} />}
        video={
          <div className={cn("min-h-0 flex-1", boardOpen && "overflow-hidden rounded-2xl")}>
            {Call ? (
              <Call join={join} name={isTutor ? info.tutor.name : "You"} isTutor={isTutor} onLeft={leave} onConnected={onConnected} onFailed={onFailed} onDeviceProblem={setDeviceProblem} />
            ) : (
              <p className="p-6 text-center text-white/70">This video service is not supported yet.</p>
            )}
          </div>
        }
      />
    </div>
  );
}
