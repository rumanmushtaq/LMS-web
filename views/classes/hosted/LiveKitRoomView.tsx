"use client";

import { useRef } from "react";
import {
  CarouselLayout,
  FocusLayout,
  FocusLayoutContainer,
  GridLayout,
  LiveKitRoom,
  ParticipantTile,
  RoomAudioRenderer,
  StartAudio,
  VideoConference,
  isTrackReference,
  useTracks,
  type TrackReferenceOrPlaceholder,
} from "@livekit/components-react";
import { MediaDeviceFailure, Track } from "livekit-client";
import type { HostedRoomProps } from "./types";

/** What to tell the person when their own camera or microphone cannot start. */
const DEVICE_MESSAGES: Partial<Record<MediaDeviceFailure, string>> = {
  [MediaDeviceFailure.PermissionDenied]:
    "Your browser blocked the camera or microphone. Allow them from the icon in the address bar, then turn them on with the buttons below.",
  [MediaDeviceFailure.NotFound]: "No camera or microphone was found. Connect one, then turn it on with the buttons below.",
  [MediaDeviceFailure.DeviceInUse]:
    "Another app is using your camera or microphone. Close it, then turn them on with the buttons below.",
};

/** The message for a camera/microphone error, or undefined when the error is about the service. */
const deviceMessage = (e: unknown) => {
  const failure = MediaDeviceFailure.getFailure(e);
  return failure ? DEVICE_MESSAGES[failure] : undefined;
};

const isTutorTile = (t: TrackReferenceOrPlaceholder) => {
  try {
    return JSON.parse(t.participant.metadata || "{}").role === "tutor";
  } catch {
    return false;
  }
};

/**
 * What a TV shows: a shared screen big with the cameras beside it, else the
 * tutor's camera big with everyone else beside it.
 */
function TvStage() {
  const tracks = useTracks(
    [
      { source: Track.Source.Camera, withPlaceholder: true },
      { source: Track.Source.ScreenShare, withPlaceholder: false },
    ],
    { onlySubscribed: false },
  ).filter((t) => !t.participant.isLocal);
  const screen = tracks.find((t) => t.source === Track.Source.ScreenShare && isTrackReference(t));
  const cameras = tracks
    .filter((t) => t.source === Track.Source.Camera)
    .sort((a, b) => Number(isTutorTile(b)) - Number(isTutorTile(a)));
  const focus = screen ?? (cameras.length > 1 ? cameras[0] : undefined);
  const rest = screen ? cameras : cameras.slice(1);

  if (cameras.length === 0 && !screen) {
    return <p className="flex h-full items-center justify-center text-2xl text-white/60">Waiting for the class to start…</p>;
  }
  if (!focus) {
    return (
      <GridLayout tracks={cameras} className="h-full">
        <ParticipantTile />
      </GridLayout>
    );
  }
  return (
    <FocusLayoutContainer className="h-full">
      <CarouselLayout tracks={rest}>
        <ParticipantTile />
      </CarouselLayout>
      <FocusLayout trackRef={focus} />
    </FocusLayoutContainer>
  );
}

/** LiveKit (cloud or our own server): its ready-made conference layout. */
export default function LiveKitRoomView({
  join,
  onLeft,
  onConnected,
  onFailed,
  onDeviceProblem,
  viewOnly,
}: HostedRoomProps<"livekit_cloud" | "livekit_self">) {
  // A disconnect only means "left" once the call was up: React mounts the
  // room twice in development, and the first teardown is not a leave.
  const connected = useRef(false);
  if (viewOnly) {
    return (
      <LiveKitRoom
        serverUrl={join.url}
        token={join.token}
        connect
        audio={false}
        video={false}
        onConnected={() => {
          connected.current = true;
          onConnected();
        }}
        onDisconnected={() => {
          if (connected.current) onLeft();
        }}
        onError={(e) => onFailed(e.message)}
        data-lk-theme="default"
        className="relative h-full"
      >
        <TvStage />
        <RoomAudioRenderer />
        {/* Shown only when the TV's browser blocked sound until a key press. */}
        <StartAudio
          label="Press OK to turn the sound on"
          autoFocus
          className="absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2 rounded-2xl bg-primary px-8 py-5 text-2xl font-bold text-primary-foreground focus:outline-none focus:ring-8 focus:ring-white/60"
        />
      </LiveKitRoom>
    );
  }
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
      // LiveKit reports a blocked or missing camera through onError too. That
      // is the person's device, not the service: it must not move the class.
      onError={(e) => {
        const device = deviceMessage(e);
        if (device) onDeviceProblem(device);
        else onFailed(e.message);
      }}
      onMediaDeviceFailure={(failure) =>
        onDeviceProblem((failure && DEVICE_MESSAGES[failure]) || "Your camera or microphone could not start.")
      }
      data-lk-theme="default"
      className="h-full"
    >
      <VideoConference />
    </LiveKitRoom>
  );
}
