"use client";

import { useRef } from "react";
import { LiveKitRoom, VideoConference } from "@livekit/components-react";
import { MediaDeviceFailure } from "livekit-client";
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

/** LiveKit (cloud or our own server): its ready-made conference layout. */
export default function LiveKitRoomView({
  join,
  onLeft,
  onConnected,
  onFailed,
  onDeviceProblem,
}: HostedRoomProps<"livekit_cloud" | "livekit_self">) {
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
