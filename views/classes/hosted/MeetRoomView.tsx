"use client";

import { useEffect } from "react";
import { ExternalLink, Video } from "lucide-react";
import type { HostedRoomProps } from "./types";

/**
 * The tutor's Google Meet link: the last fallback when no built-in video
 * service is free. The call opens in a new tab; this page stays open so the
 * attendance is still recorded.
 */
export default function MeetRoomView({ join, onConnected }: HostedRoomProps<"meet">) {
  useEffect(onConnected, [onConnected]);
  return (
    <div className="flex h-full flex-col items-center justify-center gap-5 px-6 text-center">
      <Video className="h-12 w-12 text-white/70" />
      <div className="max-w-md space-y-2">
        <p className="text-lg font-semibold">This class meets on Google Meet today</p>
        <p className="text-sm text-white/70">
          Open the call in a new tab and keep this page open during the class, so your attendance is recorded.
        </p>
      </div>
      <a
        href={join.url}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-semibold text-neutral-900 hover:bg-white/90"
      >
        Open Google Meet <ExternalLink className="h-4 w-4" />
      </a>
    </div>
  );
}
