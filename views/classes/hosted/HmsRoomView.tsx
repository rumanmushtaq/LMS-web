"use client";

import { useEffect, useMemo, useState } from "react";
import {
  HMSReactiveStore,
  selectIsConnectedToRoom,
  selectIsLocalAudioEnabled,
  selectIsLocalVideoEnabled,
  selectPeers,
  type HMSPeer,
} from "@100mslive/hms-video-store";
import { SimpleCallUI, type CallTile } from "./SimpleCallUI";
import { errorMessage, type HostedRoomProps } from "./types";

/** 100ms: join with the auth token; the store tells us who is in the room. */
export default function HmsRoomView({ join, name, onLeft, onConnected, onFailed, viewOnly }: HostedRoomProps<"hms">) {
  const hms = useMemo(() => {
    const store = new HMSReactiveStore();
    store.triggerOnSubscribe();
    return store;
  }, []);
  const actions = hms.getActions();
  const store = hms.getStore();

  const [peers, setPeers] = useState<HMSPeer[]>([]);
  const [connected, setConnected] = useState(false);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);

  useEffect(() => {
    const unsubs = [
      store.subscribe(setPeers, selectPeers),
      store.subscribe((on) => {
        setConnected(Boolean(on));
        if (on) onConnected();
      }, selectIsConnectedToRoom),
      store.subscribe((on) => setMicOn(Boolean(on)), selectIsLocalAudioEnabled),
      store.subscribe((on) => setCamOn(Boolean(on)), selectIsLocalVideoEnabled),
    ];
    actions
      .join({
        userName: name,
        authToken: join.authToken,
        // A TV joins muted and, with a viewer role, cannot send at all.
        settings: { isAudioMuted: Boolean(viewOnly), isVideoMuted: Boolean(viewOnly) },
      })
      .catch((e: unknown) => onFailed(errorMessage(e, "Could not join the call")));
    const leave = () => actions.leave();
    window.addEventListener("beforeunload", leave);
    return () => {
      window.removeEventListener("beforeunload", leave);
      unsubs.forEach((u) => u());
      actions.leave().catch(() => {});
    };
    // Join once per mount: a refreshed token must not restart the call.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const tiles: CallTile[] = peers.filter((p) => !(viewOnly && p.isLocal)).map((p) => ({
    id: p.id,
    name: p.name,
    isLocal: p.isLocal,
    hasVideo: Boolean(p.videoTrack) && (p.isLocal ? camOn : true),
    attach: (box) => {
      const video = document.createElement("video");
      video.autoplay = true;
      video.playsInline = true;
      video.muted = true;
      video.className = "h-full w-full object-cover";
      box.appendChild(video);
      if (p.videoTrack) actions.attachVideo(p.videoTrack, video).catch(() => {});
      return () => {
        if (p.videoTrack) actions.detachVideo(p.videoTrack, video).catch(() => {});
        video.remove();
      };
    },
  }));

  return (
    <SimpleCallUI
      tiles={tiles}
      micOn={micOn}
      camOn={camOn}
      status={!connected ? "Connecting…" : peers.length <= 1 ? "Waiting for others to join…" : undefined}
      controls={!viewOnly}
      onToggleMic={() => actions.setLocalAudioEnabled(!micOn)}
      onToggleCam={() => actions.setLocalVideoEnabled(!camOn)}
      onLeave={async () => {
        await actions.leave().catch(() => {});
        onLeft();
      }}
    />
  );
}
