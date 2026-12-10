"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, MicOff } from "lucide-react";
import { useClassRoom, type RoomPeer } from "@/hooks/useClassRoom";
import type { TvRoomInfo } from "@/services/classTv";
import { cn } from "@/lib/utils";

function TvTile({
  peer,
  big,
  onSoundBlocked,
}: {
  peer: RoomPeer;
  big?: boolean;
  onSoundBlocked: () => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video || video.srcObject === peer.stream) return;
    video.srcObject = peer.stream;
    // A TV browser may refuse sound until a key is pressed on this page.
    video.play().catch(() => onSoundBlocked());
  }, [peer.stream, onSoundBlocked]);

  const showVideo = Boolean(peer.stream) && (peer.media.video || peer.media.screen);
  return (
    <div className={cn("relative overflow-hidden rounded-3xl bg-neutral-900", big ? "h-full" : "aspect-video")}>
      {/* Not muted: this is where the class's sound comes from. */}
      <video
        ref={ref}
        autoPlay
        playsInline
        className={cn(
          "absolute inset-0 h-full w-full",
          peer.media.screen ? "object-contain" : "object-cover",
          !showVideo && "invisible",
        )}
      />
      {!showVideo && (
        <div className="absolute inset-0 flex items-center justify-center text-6xl font-bold text-white/40">
          {peer.info.name.slice(0, 1).toUpperCase()}
        </div>
      )}
      {peer.connection !== "connected" && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/50 text-2xl">
          <Loader2 className="mr-3 h-8 w-8 animate-spin" /> Connecting…
        </div>
      )}
      <div
        className={cn(
          "absolute bottom-3 left-3 flex items-center gap-2 rounded-full bg-black/60 px-4 py-1.5 font-medium",
          big ? "text-xl" : "text-base",
        )}
      >
        {!peer.media.audio && <MicOff className="h-5 w-5 text-red-400" />}
        {peer.info.name}
        {peer.media.screen ? " · sharing screen" : peer.info.role === "tutor" ? " · Tutor" : ""}
      </div>
    </div>
  );
}

/**
 * The browser-to-browser class on a TV: the TV is one more person in the
 * room that sends nothing. A shared screen (or else the tutor) fills the
 * screen; everyone else sits beside it.
 */
export default function TvP2PStage({
  info,
  token,
  onEnd,
}: {
  info: TvRoomInfo;
  token: string;
  onEnd: (message: string) => void;
}) {
  const room = useClassRoom({
    classId: info.classId,
    iceServers: info.iceServers,
    localStream: null,
    tvToken: token,
  });
  const [soundBlocked, setSoundBlocked] = useState(false);

  const { join, status, error } = room;
  useEffect(() => {
    join();
    // Join once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (status === "ended") onEnd(error ?? "The class has ended.");
  }, [status, error, onEnd]);

  if (status === "error") {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-6 p-8 text-center">
        <p className="text-3xl">{error}</p>
        <button
          type="button"
          autoFocus
          onClick={() => window.location.reload()}
          className="rounded-2xl bg-primary px-8 py-4 text-2xl font-bold text-primary-foreground focus:outline-none focus:ring-8 focus:ring-white/60"
        >
          Try again
        </button>
      </div>
    );
  }

  const peers = room.peers.filter((p) => p.info.role !== "tv");
  const main =
    peers.find((p) => p.media.screen) ?? peers.find((p) => p.info.role === "tutor") ?? peers[0];
  const others = peers.filter((p) => p !== main);

  return (
    <div className="relative flex h-full gap-4 p-4">
      {!main ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 text-3xl text-white/60">
          <Loader2 className="h-10 w-10 animate-spin" />
          {status === "joined" ? `Waiting for ${info.tutor.name} to join…` : "Joining the class…"}
        </div>
      ) : (
        <>
          <div className="min-w-0 flex-1">
            <TvTile peer={main} big onSoundBlocked={() => setSoundBlocked(true)} />
          </div>
          {others.length > 0 && (
            <div className="flex w-1/5 min-w-[220px] flex-col gap-4 overflow-y-auto">
              {others.map((p) => (
                <TvTile key={p.info.socketId} peer={p} onSoundBlocked={() => setSoundBlocked(true)} />
              ))}
            </div>
          )}
        </>
      )}
      {soundBlocked && (
        <button
          type="button"
          autoFocus
          onClick={() => {
            document.querySelectorAll("video").forEach((v) => v.play().catch(() => {}));
            setSoundBlocked(false);
          }}
          className="absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2 rounded-2xl bg-primary px-8 py-5 text-2xl font-bold text-primary-foreground focus:outline-none focus:ring-8 focus:ring-white/60"
        >
          Press OK to turn the sound on
        </button>
      )}
    </div>
  );
}
