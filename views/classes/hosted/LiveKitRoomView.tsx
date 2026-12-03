"use client";

import { useRef } from "react";
import { LiveKitRoom, VideoConference } from "@livekit/components-react";
import type { HostedRoomProps } from "./types";

/** LiveKit (cloud or our own server): its ready-made conference layout. */
export default function LiveKitRoomView({ join, onLeft, onConnected, onFailed }: HostedRoomProps<"livekit_cloud" | "livekit_self">) {
  // A disconnect only means "left" once the call was up: React mounts the
  // room twice in development, and the first teardown is not a leave.
  const connected = useRef(false);
  return (
    <LiveKitRoom
      serverUrl={join.url}
      token={join.token}
      connect
      audio
      video
      onConnected={() => {
        connected.current = true;
        onConnected();
      }}
      onDisconnected={() => {
        if (connected.current) onLeft();
      }}
      onError={(e) => onFailed(e.message)}
      data-lk-theme="default"
      className="h-full"
    >
      <VideoConference />
    </LiveKitRoom>
  );
}
