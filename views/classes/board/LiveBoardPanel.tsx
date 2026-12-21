"use client";

import { useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { Eye, Loader2, PenLine, X } from "lucide-react";
import type { LiveBoard } from "@/hooks/useClassBoard";
import { cn } from "@/lib/utils";
// The canvas styles load with the room page: imported from the lazily
// loaded canvas, styles never reached the page in development.
import "@excalidraw/excalidraw/index.css";

const BoardCanvas = dynamic(() => import("./BoardCanvas"), {
  ssr: false,
  loading: () => <BoardSpinner />,
});

function BoardSpinner() {
  return (
    <div className="flex h-full items-center justify-center">
      <Loader2 className="h-7 w-7 animate-spin text-neutral-400" />
    </div>
  );
}

/**
 * The live whiteboard beside the video: the tutor's "Let students draw"
 * switch, a "view only" note for students, and the shared canvas.
 */
export function LiveBoardPanel({ board, onClose }: { board: LiveBoard; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const isTutor = board.role === "tutor";

  const toggleStudents = async () => {
    setBusy(true);
    setProblem(await board.setStudentsCanDraw(!board.studentsCanDraw));
    setBusy(false);
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 border-b border-neutral-200 px-3 py-2 text-sm">
        <PenLine className="h-4 w-4 text-neutral-500" />
        <span className="font-semibold">Board</span>
        <div className="ml-auto flex items-center gap-2">
          {isTutor ? (
            <button
              type="button"
              role="switch"
              aria-checked={board.studentsCanDraw}
              onClick={toggleStudents}
              disabled={busy || board.status !== "ready"}
              className="inline-flex items-center gap-2 rounded-full px-2 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-100 disabled:opacity-50"
            >
              <span
                className={cn(
                  "relative h-5 w-9 rounded-full transition-colors",
                  board.studentsCanDraw ? "bg-primary" : "bg-neutral-300",
                )}
              >
                <span
                  className={cn(
                    "absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all",
                    board.studentsCanDraw ? "left-[18px]" : "left-0.5",
                  )}
                />
              </span>
              Let students draw
            </button>
          ) : board.role === "student" ? (
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium",
                board.canDraw ? "bg-emerald-100 text-emerald-800" : "bg-neutral-100 text-neutral-600",
              )}
            >
              {board.canDraw ? <PenLine className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              {board.canDraw ? "You can draw" : "View only"}
            </span>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            title="Close the board"
            aria-label="Close the board"
            className="rounded-full p-1 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
      {(problem || board.error) && (
        <p className="bg-red-50 px-3 py-1.5 text-xs text-red-700">{problem || board.error}</p>
      )}
      <div className="relative min-h-0 flex-1">
        {board.status === "ready" ? (
          <BoardCanvas
            initialElements={board.getElements()}
            viewMode={!board.canDraw}
            onLocalChange={board.sendLocal}
            onRemote={board.onRemote}
          />
        ) : board.status === "error" ? (
          <p className="p-6 text-center text-sm text-neutral-500">The board could not be opened.</p>
        ) : (
          <BoardSpinner />
        )}
      </div>
    </div>
  );
}

/**
 * The room's video and, when open, the board. On a phone the board fills
 * the screen with the video as a small strip on top; on wider screens they
 * sit side by side. The video stays mounted either way, so opening the
 * board never drops the call.
 */
export function BoardStage({
  open,
  video,
  board,
  className,
}: {
  open: boolean;
  video: ReactNode;
  board: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex min-h-0 flex-1 flex-col gap-3 md:flex-row", className)}>
      <div
        className={cn(
          "flex min-h-0 min-w-0 flex-col",
          open ? "h-28 shrink-0 md:h-auto md:w-[36%] md:max-w-md" : "flex-1",
        )}
      >
        {video}
      </div>
      {open && (
        <div className="min-h-0 min-w-0 flex-1 overflow-hidden rounded-2xl bg-white text-neutral-900">
          {board}
        </div>
      )}
    </div>
  );
}

/** The Board button, with a dot when someone drew while it was closed. */
export function BoardToggle({
  open,
  unseen,
  onClick,
  className,
}: {
  open: boolean;
  unseen: boolean;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={open}
      title={open ? "Close the board" : "Open the board"}
      className={cn(
        "relative inline-flex items-center gap-1.5 font-semibold transition-colors",
        open ? "bg-white text-neutral-900 hover:bg-white/90" : "bg-white/10 text-white hover:bg-white/20",
        className,
      )}
    >
      <PenLine className="h-4 w-4" />
      Board
      {unseen && !open && (
        <span className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full bg-emerald-400 ring-2 ring-neutral-950" />
      )}
    </button>
  );
}
