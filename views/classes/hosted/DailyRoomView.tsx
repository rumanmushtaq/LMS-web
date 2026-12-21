"use client";

import { useEffect, useRef } from "react";
import DailyIframe from "@daily-co/daily-js";
import { errorMessage, type HostedRoomProps } from "./types";

/** Daily: its ready-made call frame, inside the room page. */
export default function DailyRoomView({ join, onLeft, onConnected, onFailed, viewOnly }: HostedRoomProps<"daily">) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!box.current) return;
    const frame = DailyIframe.createFrame(box.current, {
      iframeStyle: { width: "100%", height: "100%", border: "0" },
      // A TV's token cannot send; it leaves from the TV page instead.
      showLeaveButton: !viewOnly,
      showFullscreenButton: true,
    });
    frame.on("joined-meeting", onConnected);
    frame.on("left-meeting", onLeft);
    frame.on("error", (e) => onFailed(errorMessage(e, "Video error")));
    frame.join({ url: join.url, token: join.token }).catch((e: unknown) => onFailed(errorMessage(e, "Could not join")));
    return () => {
      frame.destroy().catch(() => {});
    };
    // Join once per mount: a refreshed token must not restart the call.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <div ref={box} className="h-full w-full" />;
}
