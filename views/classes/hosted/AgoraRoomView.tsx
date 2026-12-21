"use client";

import { useEffect, useRef, useState } from "react";
import AgoraRTC, {
  type IAgoraRTCClient,
  type IAgoraRTCRemoteUser,
  type ICameraVideoTrack,
  type IMicrophoneAudioTrack,
} from "agora-rtc-sdk-ng";
import { SimpleCallUI, type CallTile } from "./SimpleCallUI";
import { errorMessage, type HostedRoomProps } from "./types";

/** Agora: join the class channel, publish camera + mic, play everyone else. */
export default function AgoraRoomView({ join, name, onLeft, onConnected, onFailed, viewOnly }: HostedRoomProps<"agora">) {
  const client = useRef<IAgoraRTCClient | null>(null);
  const local = useRef<{ mic?: IMicrophoneAudioTrack; cam?: ICameraVideoTrack }>({});
  const [remotes, setRemotes] = useState<IAgoraRTCRemoteUser[]>([]);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [joined, setJoined] = useState(false);

  useEffect(() => {
    const c = AgoraRTC.createClient({ mode: "rtc", codec: "vp8" });
    client.current = c;
    const refresh = () => setRemotes([...c.remoteUsers]);
    c.on("user-published", async (user, mediaType) => {
      await c.subscribe(user, mediaType);
      if (mediaType === "audio") user.audioTrack?.play();
      refresh();
    });
    c.on("user-unpublished", refresh);
    c.on("user-joined", refresh);
    c.on("user-left", refresh);

    let cancelled = false;
    (async () => {
      try {
        await c.join(join.appId, join.channel, join.token, join.uid);
        if (viewOnly) {
          // A TV only watches: no camera, no microphone.
          if (cancelled) return;
          setJoined(true);
          onConnected();
          return;
        }
        // 720p like the other services; Agora's own default is only 480p.
        const [mic, cam] = await AgoraRTC.createMicrophoneAndCameraTracks(undefined, {
          encoderConfig: "720p_1",
        }).catch(async () => [
          await AgoraRTC.createMicrophoneAudioTrack(),
          undefined,
        ] as const);
        if (cancelled) return;
        local.current = { mic, cam: cam ?? undefined };
        await c.publish([mic, ...(cam ? [cam] : [])]);
        setCamOn(Boolean(cam));
        setJoined(true);
        onConnected();
      } catch (e) {
        if (!cancelled) onFailed(errorMessage(e, "Could not join the call"));
      }
    })();

    return () => {
      cancelled = true;
      local.current.mic?.close();
      local.current.cam?.close();
      c.removeAllListeners();
      c.leave().catch(() => {});
    };
    // Join once per mount: a refreshed token must not restart the call.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const localTile: CallTile = {
    id: "local",
    name,
    isLocal: true,
    hasVideo: camOn && Boolean(local.current.cam),
    attach: (box) => {
      local.current.cam?.play(box);
      return () => local.current.cam?.stop();
    },
  };
  const tiles: CallTile[] = [
    // A TV has no camera of its own to show.
    ...(viewOnly ? [] : [localTile]),
    ...remotes.map((u) => ({
      id: String(u.uid),
      name: String(u.uid),
      isLocal: false,
      hasVideo: Boolean(u.hasVideo && u.videoTrack),
      attach: (box: HTMLDivElement) => {
        u.videoTrack?.play(box);
        return () => u.videoTrack?.stop();
      },
    })),
  ];

  return (
    <SimpleCallUI
      tiles={tiles}
      micOn={micOn}
      camOn={camOn}
      status={!joined ? "Connecting…" : remotes.length === 0 ? "Waiting for others to join…" : undefined}
      controls={!viewOnly}
      onToggleMic={() => {
        const next = !micOn;
        local.current.mic?.setEnabled(next);
        setMicOn(next);
      }}
      onToggleCam={() => {
        const next = !camOn;
        local.current.cam?.setEnabled(next);
        setCamOn(next);
      }}
      onLeave={async () => {
        await client.current?.leave().catch(() => {});
        onLeft();
      }}
    />
  );
}
