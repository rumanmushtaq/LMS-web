"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { LogOut, Mic, MicOff, Video, VideoOff } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * A plain video grid and control bar, for services that ship no ready-made
 * React UI for our React version (Agora, 100ms). Each tile is handed its
 * <div> and attaches the service's video to it.
 */

export interface CallTile {
  id: string;
  name: string;
  isLocal: boolean;
  hasVideo: boolean;
  /** Attach this person's video to the box; returns a detach function. */
  attach: (box: HTMLDivElement) => (() => void) | void;
}

function Tile({ tile }: { tile: CallTile }) {
  const box = useRef<HTMLDivElement>(null);
  // Tiles are rebuilt on every render; re-attach only when the person or
  // their camera state changes, or the video would flicker.
  const attach = useRef(tile.attach);
  useEffect(() => {
    attach.current = tile.attach;
  });
  useEffect(() => {
    if (!box.current || !tile.hasVideo) return;
    const detach = attach.current(box.current);
    return () => {
      if (typeof detach === "function") detach();
    };
  }, [tile.id, tile.hasVideo]);
  return (
    <div className="relative min-h-[160px] overflow-hidden rounded-2xl bg-neutral-900">
      <div ref={box} className={cn("absolute inset-0", tile.isLocal && "[&_video]:-scale-x-100")} />
      {!tile.hasVideo && (
        <div className="absolute inset-0 flex items-center justify-center text-3xl font-semibold text-white/60">
          {tile.name.slice(0, 1).toUpperCase()}
        </div>
      )}
      <span className="absolute bottom-2 left-2 rounded-full bg-black/60 px-2.5 py-0.5 text-xs">
        {tile.isLocal ? "You" : tile.name}
      </span>
    </div>
  );
}

export function SimpleCallUI({
  tiles,
  micOn,
  camOn,
  onToggleMic,
  onToggleCam,
  onLeave,
  status,
  controls = true,
}: {
  tiles: CallTile[];
  micOn: boolean;
  camOn: boolean;
  onToggleMic: () => void;
  onToggleCam: () => void;
  onLeave: () => void;
  status?: ReactNode;
  /** False on a TV, which only watches. */
  controls?: boolean;
}) {
  return (
    <div className="flex h-full flex-col">
      <div
        className={cn(
          "grid min-h-0 flex-1 auto-rows-fr gap-3 overflow-y-auto px-3",
          tiles.length <= 1 ? "grid-cols-1" : tiles.length <= 4 ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-2 lg:grid-cols-3",
        )}
      >
        {tiles.map((t) => (
          <Tile key={t.id} tile={t} />
        ))}
      </div>
      {status && <p className="py-2 text-center text-sm text-white/70">{status}</p>}
      {controls && (
        <div className="flex items-center justify-center gap-3 py-4">
          <button
            type="button"
            onClick={onToggleMic}
            aria-label={micOn ? "Turn microphone off" : "Turn microphone on"}
            className={cn("flex h-12 w-12 items-center justify-center rounded-full", micOn ? "bg-white/15 hover:bg-white/25" : "bg-red-600")}
          >
            {micOn ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}
          </button>
          <button
            type="button"
            onClick={onToggleCam}
            aria-label={camOn ? "Turn camera off" : "Turn camera on"}
            className={cn("flex h-12 w-12 items-center justify-center rounded-full", camOn ? "bg-white/15 hover:bg-white/25" : "bg-red-600")}
          >
            {camOn ? <Video className="h-5 w-5" /> : <VideoOff className="h-5 w-5" />}
          </button>
          <button
            type="button"
            onClick={onLeave}
            aria-label="Leave the class room"
            className="flex h-12 w-12 items-center justify-center rounded-full bg-red-600 hover:bg-red-700"
          >
            <LogOut className="h-5 w-5" />
          </button>
        </div>
      )}
    </div>
  );
}
