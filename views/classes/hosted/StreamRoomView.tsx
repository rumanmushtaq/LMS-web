"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import {
  CallControls,
  SpeakerLayout,
  StreamCall,
  StreamTheme,
  StreamVideo,
  StreamVideoClient,
  type Call,
} from "@stream-io/video-react-sdk";
import { errorMessage, type HostedRoomProps } from "./types";

/** Stream: one call per class, joined (and created on first join). */
export default function StreamRoomView({ join, onLeft, onConnected, onFailed, viewOnly }: HostedRoomProps<"stream">) {
  const [client, setClient] = useState<StreamVideoClient | null>(null);
  const [call, setCall] = useState<Call | null>(null);

  useEffect(() => {
    const c = new StreamVideoClient({ apiKey: join.apiKey, user: join.user, token: join.token });
    const room = c.call(join.callType, join.callId);
    let cancelled = false;
    // A TV only watches: camera and microphone stay off, and it never
    // creates the call.
    const ready = viewOnly
      ? Promise.all([room.camera.disable(), room.microphone.disable()]).then(() => room.join({ create: false }))
      : room.join({ create: true });
    ready
      .then(() => {
        if (cancelled) return;
        setClient(c);
        setCall(room);
        onConnected();
      })
      .catch((e: unknown) => onFailed(errorMessage(e, "Could not join the call")));
    return () => {
      cancelled = true;
      room.leave().catch(() => {});
      c.disconnectUser().catch(() => {});
    };
    // Join once per mount: a refreshed token must not restart the call.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!client || !call) {
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-white/60" />
      </div>
    );
  }

  return (
    <StreamVideo client={client}>
      <StreamCall call={call}>
        <StreamTheme className="flex h-full flex-col">
          <div className="min-h-0 flex-1">
            <SpeakerLayout />
          </div>
          {!viewOnly && <CallControls onLeave={onLeft} />}
        </StreamTheme>
      </StreamCall>
    </StreamVideo>
  );
}
