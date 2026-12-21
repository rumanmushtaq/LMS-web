"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

export type Device = "android" | "ios" | "computer";

/** Which phone (or computer) this is, to put its steps first. */
export function detectDevice(): Device {
  if (typeof navigator === "undefined") return "computer";
  const ua = navigator.userAgent;
  if (/android/i.test(ua)) return "android";
  // iPadOS reports itself as a Mac; a touch screen gives it away.
  if (/iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
  return "computer";
}

const STEPS: Record<Device, { title: string; steps: string[]; note?: string }> = {
  android: {
    title: "Android phone",
    steps: [
      "Connect your phone and the TV to the same Wi-Fi.",
      "Swipe down twice from the top of the screen to open Quick Settings.",
      "Tap Smart View (Samsung), Cast, Screen cast or Screen mirroring.",
      "Choose your TV. Accept on the TV if it asks.",
      "Come back to the class and turn your phone sideways.",
    ],
    note: "No such button? Tap the pencil in Quick Settings and drag Smart View or Cast in.",
  },
  ios: {
    title: "iPhone or iPad",
    steps: [
      "Connect your iPhone and the TV to the same Wi-Fi.",
      "Open Control Center: swipe down from the top-right corner.",
      "Tap Screen Mirroring (two overlapping rectangles).",
      "Choose your Apple TV or AirPlay TV (most new Samsung, LG and Sony TVs).",
      "Type the code the TV shows, if it asks. Then come back to the class.",
    ],
  },
  computer: {
    title: "Laptop or computer",
    steps: [
      "Simplest: connect the laptop to the TV with an HDMI cable and pick that HDMI input on the TV.",
      "Or in Chrome: open the ⋮ menu, then Cast… (or Save and share → Cast…).",
      "Choose your TV, then under Sources pick Cast tab or Cast screen.",
    ],
  },
};

/**
 * Screen-mirroring steps, the person's own device first. The fallback for
 * a class the TV cannot join by itself (a Meet link), or a TV with no
 * browser.
 */
export default function MirroringSteps({ className }: { className?: string }) {
  // Only ever drawn in the browser (an open sheet, a TV page after load).
  const [device] = useState<Device>(detectDevice);
  const order: Device[] = [device, ...(["android", "ios", "computer"] as Device[]).filter((d) => d !== device)];

  return (
    <div className={cn("space-y-3", className)}>
      {order.map((d, i) => {
        const { title, steps, note } = STEPS[d];
        return (
          <details key={d} open={i === 0} className="rounded-xl bg-white/5 px-4 py-3 open:pb-4">
            <summary className="cursor-pointer text-sm font-semibold">
              {title}
              {i === 0 && <span className="ml-2 text-xs font-normal text-white/50">this device</span>}
            </summary>
            <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm text-white/80">
              {steps.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
            {note && <p className="mt-2 text-xs text-white/50">{note}</p>}
          </details>
        );
      })}
    </div>
  );
}
