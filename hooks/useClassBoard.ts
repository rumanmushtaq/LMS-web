import { useCallback, useEffect, useRef, useState } from "react";
import { io, Socket } from "socket.io-client";
import { useAuthStore } from "@/store/auth";
import { refreshSession } from "@/lib/auth/session";
import type { BoardElement, RoomRole } from "@/services/classes";

const SOCKET_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

/** Changes are sent at most this often while someone draws. */
const SEND_EVERY_MS = 100;

/** Most shapes per message (the server takes up to 1000). */
const SEND_BATCH = 500;

export type BoardStatus = "connecting" | "ready" | "error";

type Ack<T = object> = ({ ok: true } & T) | { ok: false; error: string };

interface JoinAck {
  role: RoomRole;
  canDraw: boolean;
  studentsCanDraw: boolean;
  elements: BoardElement[];
}

type RemoteListener = (elements: BoardElement[]) => void;

/** True when `incoming` is a newer copy of the shape than `current`. */
export const isNewer = (incoming: BoardElement, current?: BoardElement) => {
  if (!current) return true;
  if (incoming.version !== current.version) return incoming.version > current.version;
  // Same version: the lower nonce wins, as the server and Excalidraw decide.
  return (incoming.versionNonce ?? 0) < (current.versionNonce ?? 0);
};

/**
 * Excalidraw edits its shapes in place, so this hook keeps copies of its own:
 * a kept reference would change under it and always look already sent.
 */
const copy = (el: BoardElement): BoardElement => structuredClone(el);

const sameCopy = (a: BoardElement, b?: BoardElement) =>
  Boolean(b) && a.version === b!.version && a.versionNonce === b!.versionNonce;

export interface LiveBoard {
  status: BoardStatus;
  error: string | null;
  role: RoomRole | null;
  canDraw: boolean;
  studentsCanDraw: boolean;
  /** Someone drew while this person's board was closed. */
  unseen: boolean;
  /** The person opened the board: clear the "new drawing" dot. */
  markSeen: () => void;
  /** Tutor: let students draw, or make the board view-only for them. */
  setStudentsCanDraw: (allow: boolean) => Promise<string | null>;
  /** The whole drawing as this browser knows it (to open the board with). */
  getElements: () => BoardElement[];
  /** The board's canvas reports what it shows; changed shapes are sent. */
  sendLocal: (elements: readonly BoardElement[]) => void;
  /** The canvas listens for shapes others drew. */
  onRemote: (listener: RemoteListener) => () => void;
}

/**
 * Live sync for the class whiteboard, independent of the video service.
 *
 * The board keeps its own small socket so it works the same in the
 * browser-to-browser room and on every hosted video service. It connects
 * when the person enters the class, not when they open the board, so it can
 * light up the Board button when the tutor starts drawing.
 *
 * Every shape carries a `version` that Excalidraw bumps on each edit. This
 * browser sends the shapes whose version changed (at most every 100 ms) and
 * keeps the newer copy of each shape it receives.
 */
export function useClassBoard({
  classId,
  open,
  enabled = true,
}: {
  classId: string;
  /** The board is on screen (no "new drawing" dot then). */
  open: boolean;
  /** Connect only while the person is in the class. */
  enabled?: boolean;
}): LiveBoard {
  const [status, setStatus] = useState<BoardStatus>("connecting");
  const [error, setError] = useState<string | null>(null);
  const [role, setRole] = useState<RoomRole | null>(null);
  const [studentsCanDraw, setAllowed] = useState(false);
  const [unseen, setUnseen] = useState(false);

  const socketRef = useRef<Socket | null>(null);
  /** The newest copy of every shape this browser knows of. */
  const sceneRef = useRef(new Map<string, BoardElement>());
  /** The copy of each shape the others have (sent by us or received). */
  const sharedRef = useRef(new Map<string, BoardElement>());
  const pendingRef = useRef(new Map<string, BoardElement>());
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const listenersRef = useRef(new Set<RemoteListener>());
  const joinedRef = useRef(false);
  const canDrawRef = useRef(false);
  const openRef = useRef(open);

  const canDraw = role === "tutor" || (role === "student" && studentsCanDraw);

  useEffect(() => {
    canDrawRef.current = canDraw;
  }, [canDraw]);

  useEffect(() => {
    openRef.current = open;
  }, [open]);

  const flush = useCallback(() => {
    timerRef.current = null;
    const socket = socketRef.current;
    if (!socket || !joinedRef.current || !canDrawRef.current) return;
    const batch = Array.from(pendingRef.current.values());
    pendingRef.current.clear();
    for (let i = 0; i < batch.length; i += SEND_BATCH) {
      const part = batch.slice(i, i + SEND_BATCH);
      part.forEach((el) => sharedRef.current.set(el.id, el));
      socket.emit("board:update", { elements: part }, (ack: Ack) => {
        if (ack && !ack.ok) setError(ack.error);
      });
    }
  }, []);

  const schedule = useCallback(() => {
    if (!timerRef.current) timerRef.current = setTimeout(flush, SEND_EVERY_MS);
  }, [flush]);

  /** Queue every shape this browser has that the others have an older copy of. */
  const queueOwnChanges = useCallback(() => {
    if (!canDrawRef.current) return;
    sceneRef.current.forEach((el) => {
      if (isNewer(el, sharedRef.current.get(el.id))) pendingRef.current.set(el.id, el);
    });
    if (pendingRef.current.size > 0) schedule();
  }, [schedule]);

  /** Keep the newer copies, tell the canvas, and return what changed. */
  const takeRemote = useCallback((elements: BoardElement[]) => {
    const changed: BoardElement[] = [];
    for (const el of elements) {
      const prev = sharedRef.current.get(el.id);
      if (!prev || isNewer(el, prev)) sharedRef.current.set(el.id, copy(el));
      if (isNewer(el, sceneRef.current.get(el.id))) {
        sceneRef.current.set(el.id, copy(el));
        changed.push(el);
      }
    }
    if (changed.length > 0) listenersRef.current.forEach((fn) => fn(changed));
    return changed;
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const socket = io(SOCKET_URL, {
      // A function, so every reconnect sends the newest token.
      auth: (cb) => cb({ token: useAuthStore.getState().accessToken }),
      transports: ["websocket"],
    });
    socketRef.current = socket;

    socket.on("connect", () => {
      joinedRef.current = false;
      socket.emit("board:join", { classId }, (ack: Ack<JoinAck>) => {
        if (!ack?.ok) {
          setError(ack && "error" in ack ? ack.error : "Could not open the board");
          setStatus("error");
          return;
        }
        joinedRef.current = true;
        // What the server has is what everyone has.
        sharedRef.current = new Map(ack.elements.map((el) => [el.id, copy(el)]));
        setRole(ack.role);
        setAllowed(ack.studentsCanDraw);
        canDrawRef.current = ack.canDraw;
        setError(null);
        setStatus("ready");
        takeRemote(ack.elements);
        // Anything drawn here while the connection was down goes out now.
        queueOwnChanges();
      });
    });
    socket.on("connect_error", async (err: Error) => {
      if (err.message.includes("jwt expired") || err.message.includes("Unauthorized")) {
        const result = await refreshSession();
        if (result.status === "expired") {
          setError("Your session has expired. Please sign in again.");
          setStatus("error");
          socket.disconnect();
        } else {
          setTimeout(() => socket.connect(), result.status === "refreshed" ? 0 : 3000);
        }
      }
    });
    socket.on("disconnect", () => {
      joinedRef.current = false;
    });
    socket.on("board:update", ({ elements }: { elements: BoardElement[] }) => {
      const changed = takeRemote(elements ?? []);
      if (changed.length > 0 && !openRef.current) setUnseen(true);
    });
    socket.on("board:access", ({ studentsCanDraw }: { studentsCanDraw: boolean }) => {
      setAllowed(studentsCanDraw);
      setError(null);
    });

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = null;
      socket.emit("board:leave");
      socket.disconnect();
      socketRef.current = null;
      joinedRef.current = false;
    };
  }, [classId, enabled, queueOwnChanges, takeRemote]);

  const sendLocal = useCallback(
    (elements: readonly BoardElement[]) => {
      for (const el of elements) {
        const known = sceneRef.current.get(el.id);
        if (sameCopy(el, known)) continue;
        const mine = copy(el);
        sceneRef.current.set(el.id, mine);
        if (canDrawRef.current && !sameCopy(el, sharedRef.current.get(el.id))) {
          pendingRef.current.set(el.id, mine);
        }
      }
      if (pendingRef.current.size > 0) schedule();
    },
    [schedule],
  );

  const setStudentsCanDraw = useCallback(
    (allow: boolean) =>
      new Promise<string | null>((resolve) => {
        const socket = socketRef.current;
        if (!socket || !joinedRef.current) return resolve("The board is not connected");
        socket.emit("board:allow", { allow }, (ack: Ack<{ studentsCanDraw: boolean }>) => {
          if (!ack?.ok) return resolve(ack && "error" in ack ? ack.error : "Could not change it");
          setAllowed(ack.studentsCanDraw);
          resolve(null);
        });
      }),
    [],
  );

  const markSeen = useCallback(() => setUnseen(false), []);

  const getElements = useCallback(() => Array.from(sceneRef.current.values(), copy), []);

  const onRemote = useCallback((listener: RemoteListener) => {
    listenersRef.current.add(listener);
    return () => {
      listenersRef.current.delete(listener);
    };
  }, []);

  return {
    status,
    error,
    role,
    canDraw,
    studentsCanDraw,
    unseen,
    markSeen,
    setStudentsCanDraw,
    getElements,
    sendLocal,
    onRemote,
  };
}
