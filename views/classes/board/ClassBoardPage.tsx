"use client";

import { useEffect } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, ArrowLeft, Eye, Loader2 } from "lucide-react";
import { getClassBoard } from "@/services/classes";
import { useAuthStore } from "@/store/auth";
import "@excalidraw/excalidraw/index.css";

const BoardCanvas = dynamic(() => import("./BoardCanvas"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center">
      <Loader2 className="h-7 w-7 animate-spin text-neutral-400" />
    </div>
  ),
});

type ApiError = { response?: { status?: number; data?: { message?: string } }; message?: string };

/**
 * A class's saved whiteboard, read-only: for its tutor and students to look
 * back at after the class.
 */
export default function ClassBoardPage({ classId }: { classId: string }) {
  const router = useRouter();
  const isAuthed = useAuthStore((s) => !!s.accessToken);

  useEffect(() => {
    if (!isAuthed) router.replace(`/login?redirect=/classes/${classId}/board`);
  }, [classId, isAuthed, router]);

  const board = useQuery({
    queryKey: ["classBoard", classId],
    queryFn: () => getClassBoard(classId),
    enabled: isAuthed,
    staleTime: 60_000,
    retry: (count, e) => !(e as ApiError)?.response?.status && count < 3,
  });

  if (!isAuthed || board.isPending) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary/50" />
      </div>
    );
  }

  if (board.isError) {
    const e = board.error as ApiError;
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 px-6 text-center">
        <AlertCircle className="h-10 w-10 text-red-400" />
        <p className="font-semibold text-foreground">
          {e?.response?.data?.message || e?.message || "Could not open the board."}
        </p>
        <button
          onClick={() => router.back()}
          className="mt-2 inline-flex items-center gap-2 text-sm text-primary hover:underline"
        >
          <ArrowLeft className="h-4 w-4" /> Go back
        </button>
      </div>
    );
  }

  const empty = !board.data.elements.some((el) => !el.isDeleted);
  return (
    <div className="container mx-auto flex h-[calc(100dvh-8rem)] min-h-[480px] max-w-6xl flex-col px-4 py-6">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <button
          onClick={() => router.back()}
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back
        </button>
        <h1 className="text-lg font-bold text-foreground">{board.data.title} · Board</h1>
        <span className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground">
          <Eye className="h-3.5 w-3.5" /> View only
        </span>
      </div>
      <div className="relative min-h-0 flex-1 overflow-hidden rounded-2xl border border-border bg-white">
        {empty ? (
          <p className="flex h-full items-center justify-center p-6 text-center text-sm text-neutral-500">
            Nothing was drawn on the board in this class.
          </p>
        ) : (
          <BoardCanvas initialElements={board.data.elements} viewMode />
        )}
      </div>
    </div>
  );
}
