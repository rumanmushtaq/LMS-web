"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Delete, Loader2, Tv } from "lucide-react";
import { pairTv } from "@/services/classTv";
import { cn } from "@/lib/utils";

export interface TvPairing {
  token: string;
  classId: string;
  expiresAt: string;
}

const CODE_LENGTH = 6;

/** Keypad, 3 across: digits, then delete / 0 / connect. */
const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "del", "0", "ok"] as const;
const COLS = 3;

/**
 * The TV's first screen: type the 6-digit code from the phone. Built for a
 * TV remote: big keys, the arrow keys move between them, OK presses one,
 * and a remote's number keys type straight in.
 */
export default function TvCodeEntry({
  onPaired,
  notice,
}: {
  onPaired: (pairing: TvPairing) => void;
  /** Why the last class on this TV stopped, if it did. */
  notice?: string | null;
}) {
  const [digits, setDigits] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const keys = useRef<(HTMLButtonElement | null)[]>([]);

  const submit = useCallback(
    async (code: string) => {
      if (code.length !== CODE_LENGTH || busy) return;
      setBusy(true);
      setError(null);
      try {
        onPaired(await pairTv(code));
      } catch (e) {
        setError((e as Error).message || "That code did not work.");
        setDigits("");
        keys.current[0]?.focus();
      } finally {
        setBusy(false);
      }
    },
    [busy, onPaired],
  );

  const press = useCallback(
    (key: string) => {
      if (busy) return;
      if (key === "del") return setDigits((d) => d.slice(0, -1));
      if (key === "ok") {
        if (digits.length < CODE_LENGTH) setError("Type all 6 digits of the code.");
        return void submit(digits);
      }
      setError(null);
      setDigits((d) => {
        const next = (d + key).slice(0, CODE_LENGTH);
        // The sixth digit connects: one less key press on a remote.
        if (next.length === CODE_LENGTH && d.length < CODE_LENGTH) void submit(next);
        return next;
      });
    },
    [busy, digits, submit],
  );

  // A remote's number keys, and a keyboard on a laptop.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) {
        e.preventDefault();
        press(e.key);
      } else if (e.key === "Backspace") {
        e.preventDefault();
        press("del");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [press]);

  useEffect(() => keys.current[4]?.focus(), []);

  /** Arrow keys move focus around the keypad. */
  const move = (e: React.KeyboardEvent, index: number) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -COLS, ArrowDown: COLS }[e.key];
    if (step === undefined) return;
    const next = index + step;
    if (next < 0 || next >= KEYS.length) return;
    e.preventDefault();
    keys.current[next]?.focus();
  };

  return (
    <div className="flex h-full flex-col items-center justify-center gap-8 overflow-y-auto p-8 text-center">
      <div>
        <h1 className="flex items-center justify-center gap-3 text-4xl font-bold">
          <Tv className="h-10 w-10" /> Watch your class on this TV
        </h1>
        <p className="mt-3 text-xl text-white/70">
          On your phone, in the class, tap <span className="font-semibold text-white">Show on TV</span>, then type
          the code here.
        </p>
      </div>

      {notice && <p className="rounded-2xl bg-white/10 px-6 py-3 text-xl">{notice}</p>}

      <div className="flex gap-3" aria-label={`Code: ${digits.split("").join(" ") || "empty"}`} aria-live="polite">
        {Array.from({ length: CODE_LENGTH }, (_, i) => (
          <div
            key={i}
            className={cn(
              "flex h-24 w-20 items-center justify-center rounded-2xl border-4 font-mono text-6xl font-bold",
              i === digits.length && !busy ? "border-primary" : "border-white/20",
              i === 2 && "mr-4",
            )}
          >
            {digits[i] ?? ""}
          </div>
        ))}
      </div>

      <p className={cn("min-h-[2rem] text-2xl", error ? "text-red-300" : "text-white/60")}>
        {busy ? (
          <span className="inline-flex items-center gap-2">
            <Loader2 className="h-6 w-6 animate-spin" /> Connecting…
          </span>
        ) : (
          error
        )}
      </p>

      <div className="grid grid-cols-3 gap-4">
        {KEYS.map((key, i) => (
          <button
            key={key}
            ref={(el) => {
              keys.current[i] = el;
            }}
            type="button"
            onClick={() => press(key)}
            onKeyDown={(e) => move(e, i)}
            disabled={busy}
            aria-label={key === "del" ? "Delete" : key === "ok" ? "Connect" : key}
            className={cn(
              "flex h-20 w-32 items-center justify-center rounded-2xl text-4xl font-bold outline-none transition",
              "focus:scale-110 focus:ring-8 focus:ring-primary/70 disabled:opacity-40",
              key === "ok" ? "bg-primary text-primary-foreground text-2xl" : "bg-white/10 hover:bg-white/20",
            )}
          >
            {key === "del" ? <Delete className="h-9 w-9" /> : key === "ok" ? "Connect" : key}
          </button>
        ))}
      </div>
    </div>
  );
}
