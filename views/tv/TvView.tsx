"use client";

import { useCallback, useEffect, useState, useSyncExternalStore, type ComponentType } from "react";
import dynamic from "next/dynamic";
import { useQuery } from "@tanstack/react-query";
import { Loader2, LogOut, Tv } from "lucide-react";
import {
  API_URL,
  getTvRoom,
  leaveTv,
  pingTv,
  type TvRoomInfo,
  type TvVideo,
} from "@/services/classTv";
import type { HostedRoomProps } from "@/views/classes/hosted/types";
import MirroringSteps from "@/views/classes/tv/MirroringSteps";
import VimeoEmbed from "@/components/live/VimeoEmbed";
import HlsPlayer from "@/components/live/HlsPlayer";
import TvCodeEntry, { type TvPairing } from "./TvCodeEntry";
import TvP2PStage from "./TvP2PStage";
import "@livekit/components-styles";
import "@stream-io/video-react-sdk/dist/css/styles.css";

const loading = () => (
  <div className="flex h-full items-center justify-center">
    <Loader2 className="h-10 w-10 animate-spin text-white/60" />
  </div>
);
// The same service components as the class room, in their view-only mode.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const HOSTED: Record<string, ComponentType<HostedRoomProps<any>>> = {
  livekit_cloud: dynamic(() => import("@/views/classes/hosted/LiveKitRoomView"), { ssr: false, loading }),
  livekit_self: dynamic(() => import("@/views/classes/hosted/LiveKitRoomView"), { ssr: false, loading }),
  stream: dynamic(() => import("@/views/classes/hosted/StreamRoomView"), { ssr: false, loading }),
  hms: dynamic(() => import("@/views/classes/hosted/HmsRoomView"), { ssr: false, loading }),
  agora: dynamic(() => import("@/views/classes/hosted/AgoraRoomView"), { ssr: false, loading }),
  daily: dynamic(() => import("@/views/classes/hosted/DailyRoomView"), { ssr: false, loading }),
};

/** The TV pings this often; the backend ends a TV whose person left. */
const PING_MS = 30 * 1000;

/** Survives a reload of the TV page, not a closed tab. */
const STORE_KEY = "varona.tv";

const readSaved = (): TvPairing | null => {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORE_KEY) ?? "null") as TvPairing | null;
    return saved && new Date(saved.expiresAt).getTime() > Date.now() ? saved : null;
  } catch {
    return null;
  }
};

const noSubscribe = () => () => {};

/**
 * `/tv`: a TV (or a laptop on HDMI) shows a class someone connected with a
 * code. No login: the code buys a view-only token for one class.
 */
export default function TvView() {
  // undefined until this TV pairs or stops: then a reload's saved pairing.
  const [chosen, setPairing] = useState<TvPairing | null | undefined>(undefined);
  const [notice, setNotice] = useState<string | null>(null);
  // The saved pairing is only readable in the browser, after hydration.
  const ready = useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );
  const pairing = chosen === undefined ? (ready ? readSaved() : null) : chosen;

  const onPaired = useCallback((p: TvPairing) => {
    try {
      sessionStorage.setItem(STORE_KEY, JSON.stringify(p));
    } catch {
      /* private mode: a reload asks for a new code */
    }
    setNotice(null);
    setPairing(p);
  }, []);

  const onEnd = useCallback((message: string) => {
    try {
      sessionStorage.removeItem(STORE_KEY);
    } catch {
      /* nothing saved */
    }
    setPairing(null);
    setNotice(message);
  }, []);

  return (
    // Full screen over the site's header, footer and chat bubble.
    <div className="fixed inset-0 z-[100] bg-neutral-950 text-white">
      {!ready ? loading() : pairing ? <TvWatch pairing={pairing} onEnd={onEnd} /> : <TvCodeEntry onPaired={onPaired} notice={notice} />}
    </div>
  );
}

function TvWatch({ pairing, onEnd }: { pairing: TvPairing; onEnd: (message: string) => void }) {
  const { token } = pairing;
  const room = useQuery({
    queryKey: ["tvRoom", token],
    queryFn: () => getTvRoom(token),
    retry: (count, e) => !(e as { status?: number }).status && count < 3,
    refetchOnWindowFocus: false,
    // A broadcast that has not started yet: look again every half minute.
    refetchInterval: (q) => {
      const video = q.state.data?.video;
      return video?.provider === "broadcast" && video.live.status !== "live" ? PING_MS : false;
    },
  });

  const errorStatus = (room.error as { status?: number } | null)?.status;
  useEffect(() => {
    if (errorStatus === 401) onEnd((room.error as Error).message);
  }, [errorStatus, room.error, onEnd]);

  const provider = room.data?.video.provider;
  const { refetch } = room;
  useEffect(() => {
    let stopped = false;
    const tick = async () => {
      try {
        const presence = await pingTv(token);
        if (stopped) return;
        if (presence.state === "ended") onEnd(presence.message);
        // The tutor moved the class to another video service: follow it.
        else if (provider && presence.provider && presence.provider !== provider) refetch();
      } catch (e) {
        if (!stopped && (e as { status?: number }).status === 401) onEnd((e as Error).message);
      }
    };
    tick();
    const id = setInterval(tick, PING_MS);
    return () => {
      stopped = true;
      clearInterval(id);
    };
  }, [token, provider, refetch, onEnd]);

  const leave = async () => {
    await leaveTv(token);
    onEnd("This TV left the class.");
  };

  if (!room.data) {
    return room.isError && errorStatus !== 401 ? (
      <div className="flex h-full flex-col items-center justify-center gap-6 text-center text-3xl">
        <p>{(room.error as Error).message}</p>
        <button
          type="button"
          autoFocus
          onClick={() => refetch()}
          className="rounded-2xl bg-primary px-8 py-4 text-2xl font-bold text-primary-foreground focus:outline-none focus:ring-8 focus:ring-white/60"
        >
          Try again
        </button>
      </div>
    ) : (
      loading()
    );
  }

  const info = room.data;
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-6 px-6 py-3">
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-bold">{info.title}</h1>
          <p className="flex items-center gap-2 text-base text-white/60">
            <Tv className="h-4 w-4" /> Shown from {info.ownerName}&apos;s phone
          </p>
        </div>
        <button
          type="button"
          onClick={leave}
          className="inline-flex shrink-0 items-center gap-2 rounded-full bg-white/10 px-5 py-2.5 text-lg font-semibold hover:bg-white/20 focus:outline-none focus:ring-4 focus:ring-primary"
        >
          <LogOut className="h-5 w-5" /> Leave
        </button>
      </div>
      <div className="min-h-0 flex-1">
        <Stage key={info.video.provider} info={info} video={info.video} token={token} onEnd={onEnd} />
      </div>
    </div>
  );
}

function Stage({
  info,
  video,
  token,
  onEnd,
}: {
  info: TvRoomInfo;
  video: TvVideo;
  token: string;
  onEnd: (message: string) => void;
}) {
  const [problem, setProblem] = useState<string | null>(null);

  if (video.provider === "p2p") return <TvP2PStage info={info} token={token} onEnd={onEnd} />;

  if (video.provider === "meet") {
    return (
      <div className="mx-auto flex h-full max-w-3xl flex-col justify-center gap-6 overflow-y-auto p-8">
        <p className="text-3xl font-semibold">This class runs on Google Meet, which a TV cannot join by itself.</p>
        <p className="text-xl text-white/70">Show it from the phone with screen mirroring:</p>
        <MirroringSteps className="text-lg" />
      </div>
    );
  }

  if (video.provider === "broadcast") {
    const { live, hlsToken } = video;
    if (live.status !== "live") {
      return (
        <div className="flex h-full flex-col items-center justify-center gap-4 text-3xl text-white/60">
          <Loader2 className="h-10 w-10 animate-spin" /> Waiting for the class to go live…
        </div>
      );
    }
    return (
      <div className="h-full p-4">
        {live.provider === "self" && hlsToken ? (
          <HlsPlayer
            src={`${API_URL}/api/v1/live-hls/${info.classId}/${hlsToken}/index.m3u8`}
            title={info.title}
            className="h-full"
          />
        ) : live.embedUrl ? (
          <VimeoEmbed embedUrl={live.embedUrl} title={info.title} className="aspect-auto h-full" />
        ) : null}
      </div>
    );
  }

  const Call = HOSTED[video.provider];
  if (!Call) return <p className="p-8 text-center text-2xl text-white/70">This video service is not supported on a TV yet.</p>;
  return (
    <div className="relative h-full">
      {problem && (
        <p className="absolute inset-x-6 top-2 z-10 rounded-xl bg-red-500/20 px-4 py-2 text-xl text-red-100">{problem}</p>
      )}
      <Call
        join={video}
        name={`${info.ownerName} (TV)`}
        isTutor={false}
        viewOnly
        onLeft={() => undefined}
        onConnected={() => setProblem(null)}
        onFailed={setProblem}
        onDeviceProblem={() => undefined}
      />
    </div>
  );
}
