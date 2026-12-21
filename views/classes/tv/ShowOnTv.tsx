"use client";

import { useCallback, useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2, RefreshCw, Tv, X } from "lucide-react";
import { disconnectTv, getTvStatus, issueTvCode } from "@/services/classTv";
import { cn } from "@/lib/utils";
import MirroringSteps from "./MirroringSteps";

type ApiError = { response?: { data?: { message?: string } }; message?: string };
const apiError = (e: unknown, fallback: string) =>
  (e as ApiError)?.response?.data?.message || (e as ApiError)?.message || fallback;

/** "123 456": easier to read across a room and to type on a remote. */
const spaced = (code: string) => `${code.slice(0, 3)} ${code.slice(3)}`;

/** Seconds left until `iso`, ticking. */
function useSecondsLeft(iso: string | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!iso) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [iso]);
  return iso ? Math.max(0, Math.round((new Date(iso).getTime() - now) / 1000)) : 0;
}

/**
 * "Show on TV" for the class room top bar: a code for the TV's browser, or
 * screen-mirroring steps. Once a TV is connected the button says so, and the
 * sheet offers Disconnect TV. The phone stays the person's camera and mic.
 */
export default function ShowOnTv({
  classId,
  provider,
  className,
}: {
  classId: string;
  /** The class's video service: a TV cannot join a Meet link. */
  provider?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"code" | "mirror">("code");
  const [issued, setCode] = useState<{ code: string; expiresAt: string } | null>(null);
  const queryClient = useQueryClient();
  const canJoin = provider !== "meet";

  const status = useQuery({
    queryKey: ["classTv", classId],
    queryFn: () => getTvStatus(classId),
    enabled: canJoin,
    // Quick while a code is on screen, so "Connected" shows the moment the
    // TV joins; slow otherwise, to notice a TV that was closed.
    refetchInterval: open && issued ? 3000 : 20_000,
    staleTime: 2000,
  });
  const connected = Boolean(status.data?.connected);
  // The code has done its job once the TV is in.
  const code = connected ? null : issued;

  const issue = useMutation({
    mutationFn: () => issueTvCode(classId),
    onSuccess: setCode,
  });
  const disconnect = useMutation({
    mutationFn: () => disconnectTv(classId),
    onSuccess: () => {
      setCode(null);
      queryClient.setQueryData(["classTv", classId], { connected: false, since: null });
    },
  });

  const secondsLeft = useSecondsLeft(code?.expiresAt ?? null);
  const expired = Boolean(code) && secondsLeft === 0;

  const { mutate: newCode } = issue;
  const show = useCallback(() => {
    setOpen(true);
    setTab(canJoin ? "code" : "mirror");
    if (canJoin && !connected && !code) newCode();
  }, [canJoin, code, connected, newCode]);

  const site = typeof window === "undefined" ? "" : window.location.host;

  return (
    <>
      <button
        type="button"
        onClick={show}
        title={connected ? "A TV is showing this class" : "Show this class on a TV"}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold",
          connected ? "bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30" : "bg-white/10 hover:bg-white/20",
          className,
        )}
      >
        <Tv className="h-3.5 w-3.5" />
        {connected ? "Connected to TV" : "Show on TV"}
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[130] flex items-end justify-center bg-black/60 sm:items-center"
          onClick={() => setOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Show on TV"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-neutral-900 p-5 text-white shadow-2xl sm:rounded-3xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-lg font-bold">
                <Tv className="h-5 w-5" /> Show on TV
              </h2>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close"
                className="rounded-full p-1.5 hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {canJoin && (
              <div className="mb-4 grid grid-cols-2 gap-1 rounded-full bg-white/5 p-1 text-sm">
                {(["code", "mirror"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTab(t)}
                    className={cn("rounded-full py-1.5 font-semibold", tab === t ? "bg-white/15" : "text-white/60")}
                  >
                    {t === "code" ? "TV browser" : "Screen mirroring"}
                  </button>
                ))}
              </div>
            )}

            {!canJoin && (
              <p className="mb-4 rounded-xl bg-amber-500/15 px-3 py-2 text-sm text-amber-100">
                This class runs on Google Meet, which a TV cannot join by itself. Show it with screen
                mirroring instead:
              </p>
            )}

            {tab === "code" && canJoin ? (
              connected ? (
                <div className="space-y-4 text-center">
                  <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-400" />
                  <p className="text-lg font-semibold">Connected to TV</p>
                  <p className="text-sm text-white/70">
                    The TV shows the class with its sound. Keep this phone in the class: it is still your
                    camera and microphone.
                  </p>
                  <button
                    type="button"
                    onClick={() => disconnect.mutate()}
                    disabled={disconnect.isPending}
                    className="w-full rounded-xl bg-red-600 py-3 text-sm font-semibold hover:bg-red-700 disabled:opacity-50"
                  >
                    {disconnect.isPending ? "Disconnecting…" : "Disconnect TV"}
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  <ol className="list-decimal space-y-1 pl-5 text-sm text-white/80">
                    <li>
                      On the TV, open its web browser and go to{" "}
                      <span className="font-mono font-semibold text-white">{site}/tv</span>
                    </li>
                    <li>Type this code with the remote:</li>
                  </ol>
                  <div className="rounded-2xl bg-black/40 py-5 text-center">
                    {issue.isPending ? (
                      <Loader2 className="mx-auto h-8 w-8 animate-spin text-white/60" />
                    ) : code && !expired ? (
                      <>
                        <p className="font-mono text-5xl font-bold tracking-[0.2em]" aria-live="polite">
                          {spaced(code.code)}
                        </p>
                        <p className="mt-2 text-xs text-white/50">
                          Works once · {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, "0")} left
                        </p>
                      </>
                    ) : (
                      <p className="text-sm text-white/60">
                        {issue.isError ? apiError(issue.error, "Could not get a code") : "The code has expired."}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => newCode()}
                    disabled={issue.isPending}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 py-2.5 text-sm font-semibold hover:bg-white/10 disabled:opacity-50"
                  >
                    <RefreshCw className="h-4 w-4" /> New code
                  </button>
                  <p className="text-xs text-white/50">
                    The TV only watches and listens; your phone stays your camera and microphone. A laptop
                    on HDMI works too.
                  </p>
                </div>
              )
            ) : (
              <MirroringSteps />
            )}
          </div>
        </div>
      )}
    </>
  );
}
