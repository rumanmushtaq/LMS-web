import { useCallback, useEffect, useRef, useState } from "react";
import { io, Socket } from "socket.io-client";
import { useAuthStore } from "@/store/auth";
import { refreshSession } from "@/lib/auth/session";
import type { RoomRole } from "@/services/classes";

export interface RoomPeerInfo {
  socketId: string;
  userId: string;
  name: string;
  /** "tv": someone's TV (Watch on TV). It only receives; show no tile for it. */
  role: RoomRole | "tv";
}

export interface MediaState {
  audio: boolean;
  video: boolean;
  screen: boolean;
}

export interface RoomPeer {
  info: RoomPeerInfo;
  stream: MediaStream | null;
  media: MediaState;
  /** RTCPeerConnection.connectionState, for "connecting…" / "reconnecting…". */
  connection: RTCPeerConnectionState;
}

export type RoomStatus =
  | "idle"
  | "joining"
  | "joined"
  | "left"
  | "ended"
  | "replaced"
  | "error";

interface PeerEntry extends RoomPeer {
  pc: RTCPeerConnection;
  polite: boolean;
  /**
   * May send offers. Only the person who just joined starts a connection;
   * the other side waits for that first offer and may offer only after it.
   */
  mayOffer: boolean;
  makingOffer: boolean;
  ignoreOffer: boolean;
}

interface Signal {
  description?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit | null;
}

const SOCKET_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

interface UseClassRoomArgs {
  classId: string;
  iceServers: RTCIceServer[];
  /** Camera + mic (either may be missing); null joins to watch and listen. */
  localStream: MediaStream | null;
  /** Joining as a paired TV: its view-only token instead of the login. */
  tvToken?: string;
}

/**
 * The two-way class room: every person sends their camera and mic straight
 * to every other person's browser (WebRTC). The server only passes the small
 * connection messages between them.
 *
 * The person who joins sends the first offer to everyone already inside;
 * they wait for it. After that, each pair uses the "perfect negotiation"
 * pattern: either side may change the connection (a camera added later),
 * and when both do at once the "polite" side gives way. Letting both sides
 * open with an offer at once is not safe: when the joiner is the polite
 * side, Chrome rolls back its offer and the connection never starts.
 *
 * The room owns its own socket rather than sharing the chat one: the chat
 * socket is replaced whenever the access token refreshes (every 15 minutes),
 * and replacing it here would drop every video in the class.
 */
export function useClassRoom({ classId, iceServers, localStream, tvToken }: UseClassRoomArgs) {
  const [status, setStatus] = useState<RoomStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [peers, setPeers] = useState<RoomPeer[]>([]);
  const [media, setMedia] = useState<MediaState>({ audio: false, video: false, screen: false });

  const socketRef = useRef<Socket | null>(null);
  const selfIdRef = useRef<string | null>(null);
  const peersRef = useRef(new Map<string, PeerEntry>());
  const screenTrackRef = useRef<MediaStreamTrack | null>(null);
  const mediaRef = useRef(media);
  mediaRef.current = media;
  const localStreamRef = useRef(localStream);
  localStreamRef.current = localStream;

  const publish = useCallback(() => {
    setPeers(
      Array.from(peersRef.current.values()).map(({ info, stream, media, connection }) => ({
        info,
        stream,
        media,
        connection,
      })),
    );
  }, []);

  /** The video track others should see: the shared screen, else the camera. */
  const outgoingVideo = () =>
    screenTrackRef.current ?? localStreamRef.current?.getVideoTracks()[0] ?? null;

  const closePeer = useCallback(
    (socketId: string) => {
      const entry = peersRef.current.get(socketId);
      if (!entry) return;
      entry.pc.close();
      peersRef.current.delete(socketId);
      publish();
    },
    [publish],
  );

  const closeAll = useCallback(() => {
    peersRef.current.forEach((p) => p.pc.close());
    peersRef.current.clear();
    publish();
  }, [publish]);

  const createPeer = useCallback(
    (info: RoomPeerInfo, { initiator }: { initiator: boolean }): PeerEntry => {
      const existing = peersRef.current.get(info.socketId);
      if (existing) return existing;

      const pc = new RTCPeerConnection({ iceServers });
      const entry: PeerEntry = {
        info,
        pc,
        stream: null,
        media: { audio: true, video: true, screen: false },
        connection: pc.connectionState,
        // Both sides compute this from the same two ids, so exactly one of
        // them is polite.
        polite: (selfIdRef.current ?? "") > info.socketId,
        mayOffer: initiator,
        makingOffer: false,
        ignoreOffer: false,
      };
      peersRef.current.set(info.socketId, entry);

      const send = (data: Signal) =>
        socketRef.current?.emit("classRoom:signal", { to: info.socketId, data });

      // Always one audio and one video line, even without a mic or camera,
      // so this person still receives the others' video and sound.
      const stream = localStreamRef.current;
      const audio = stream?.getAudioTracks()[0];
      const video = outgoingVideo();
      if (audio && stream) pc.addTrack(audio, stream);
      else pc.addTransceiver("audio", { direction: "recvonly" });
      if (video) pc.addTrack(video, stream ?? new MediaStream([video]));
      else pc.addTransceiver("video", { direction: "recvonly" });

      pc.onnegotiationneeded = async () => {
        // Not ours to start; the browser asks again once the first offer
        // has been answered, if anything is still left to negotiate.
        if (!entry.mayOffer) return;
        try {
          entry.makingOffer = true;
          await pc.setLocalDescription();
          send({ description: pc.localDescription!.toJSON() });
        } catch (e) {
          console.error("Class room: could not make an offer", e);
        } finally {
          entry.makingOffer = false;
        }
      };
      pc.onicecandidate = ({ candidate }) => send({ candidate: candidate?.toJSON() ?? null });
      pc.ontrack = ({ track, streams }) => {
        const remote = streams[0] ?? entry.stream ?? new MediaStream();
        if (!streams[0] && !remote.getTracks().includes(track)) remote.addTrack(track);
        entry.stream = remote;
        publish();
      };
      pc.onconnectionstatechange = () => {
        entry.connection = pc.connectionState;
        // A changed network (Wi-Fi to mobile data) needs fresh routes.
        if (pc.connectionState === "failed") pc.restartIce();
        publish();
      };

      publish();
      return entry;
    },
    // outgoingVideo reads refs only.
    [iceServers, publish],
  );

  const onSignal = useCallback(
    async ({ from, data }: { from: string; data: Signal }) => {
      const entry =
        peersRef.current.get(from) ??
        createPeer(
          { socketId: from, userId: "", name: "Participant", role: "student" },
          { initiator: false },
        );
      const { pc } = entry;
      try {
        if (data.description) {
          const description = data.description;
          const collision =
            description.type === "offer" &&
            (entry.makingOffer || pc.signalingState !== "stable");
          entry.ignoreOffer = !entry.polite && collision;
          if (entry.ignoreOffer) return;

          await pc.setRemoteDescription(description);
          entry.mayOffer = true;
          if (description.type === "offer") {
            await pc.setLocalDescription();
            socketRef.current?.emit("classRoom:signal", {
              to: from,
              data: { description: pc.localDescription!.toJSON() },
            });
          }
        } else if (data.candidate !== undefined) {
          try {
            await pc.addIceCandidate(data.candidate ?? undefined);
          } catch (e) {
            if (!entry.ignoreOffer) throw e;
          }
        }
      } catch (e) {
        console.error("Class room: signalling failed", e);
      }
    },
    [createPeer],
  );

  const announceMedia = useCallback((state: MediaState) => {
    socketRef.current?.emit("classRoom:media", state);
  }, []);

  const join = useCallback(() => {
    if (socketRef.current) return;
    setStatus("joining");
    setError(null);

    // What the person chose on the check screen is what they enter with.
    const stream = localStreamRef.current;
    const initial: MediaState = {
      audio: Boolean(stream?.getAudioTracks()[0]?.enabled),
      video: Boolean(stream?.getVideoTracks()[0]?.enabled),
      screen: false,
    };
    mediaRef.current = initial;
    setMedia(initial);

    const socket = io(SOCKET_URL, {
      // A function, so every reconnect sends the newest token rather than
      // the one this page started with.
      auth: (cb) => cb(tvToken ? { tvToken } : { token: useAuthStore.getState().accessToken }),
      transports: ["websocket"],
    });
    socketRef.current = socket;

    const enterRoom = () => {
      socket.emit(
        "classRoom:join",
        { classId },
        (ack: { ok: true; selfId: string; peers: RoomPeerInfo[] } | { ok: false; error: string }) => {
          if (!ack?.ok) {
            setError(ack && "error" in ack ? ack.error : "Could not join the class room");
            setStatus("error");
            socket.disconnect();
            socketRef.current = null;
            return;
          }
          selfIdRef.current = ack.selfId;
          // A reconnect gets a new id, so connections from before are dead.
          closeAll();
          ack.peers.forEach((p) => createPeer(p, { initiator: true }));
          announceMedia(mediaRef.current);
          setStatus("joined");
        },
      );
    };

    socket.on("connect", enterRoom);
    socket.on("connect_error", async (err: Error) => {
      if (tvToken) {
        // A TV has no login to refresh: its token is over.
        if (err.message.includes("Unauthorized")) {
          setError("This TV is not connected any more. Enter a new code.");
          setStatus("error");
          socket.disconnect();
          socketRef.current = null;
        }
        return;
      }
      if (err.message.includes("jwt expired") || err.message.includes("Unauthorized")) {
        const result = await refreshSession();
        if (result.status === "expired") {
          setError("Your session has expired. Please sign in again.");
          setStatus("error");
          socket.disconnect();
          socketRef.current = null;
        } else {
          // Refreshed, or the network blipped: try again (the auth callback
          // picks up the new token).
          setTimeout(() => socket.connect(), result.status === "refreshed" ? 0 : 3000);
        }
      }
    });
    socket.on("classRoom:peer-joined", (info: RoomPeerInfo) => {
      closePeer(info.socketId);
      createPeer(info, { initiator: false });
      announceMedia(mediaRef.current);
    });
    socket.on("classRoom:peer-left", ({ socketId }: { socketId: string }) => closePeer(socketId));
    socket.on("classRoom:signal", onSignal);
    socket.on("classRoom:media", ({ socketId, ...state }: MediaState & { socketId: string }) => {
      const entry = peersRef.current.get(socketId);
      if (!entry) return;
      entry.media = state;
      publish();
    });
    socket.on("classRoom:ended", () => {
      closeAll();
      setStatus("ended");
      socket.disconnect();
      socketRef.current = null;
    });
    // This TV was disconnected from the phone, or its person left.
    socket.on("classRoom:tv-ended", ({ message }: { message?: string }) => {
      closeAll();
      setError(message ?? "The TV was disconnected.");
      setStatus("ended");
      socket.disconnect();
      socketRef.current = null;
    });
    socket.on("classRoom:replaced", () => {
      closeAll();
      setStatus("replaced");
      socket.disconnect();
      socketRef.current = null;
    });
  }, [announceMedia, classId, closeAll, closePeer, createPeer, onSignal, publish, tvToken]);

  const leave = useCallback(() => {
    socketRef.current?.emit("classRoom:leave");
    socketRef.current?.disconnect();
    socketRef.current = null;
    closeAll();
    setStatus("left");
  }, [closeAll]);

  /** Tutor only. Resolves with an error message, or null on success. */
  const endClass = useCallback(
    () =>
      new Promise<string | null>((resolve) => {
        const socket = socketRef.current;
        if (!socket) return resolve("You are not in the class room");
        socket.emit("classRoom:end", (ack: { ok: boolean; error?: string }) =>
          resolve(ack?.ok ? null : ack?.error ?? "Could not end the class"),
        );
      }),
    [],
  );

  const setMediaState = useCallback(
    (next: MediaState) => {
      setMedia(next);
      announceMedia(next);
    },
    [announceMedia],
  );

  const toggleAudio = useCallback(() => {
    const track = localStreamRef.current?.getAudioTracks()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    setMediaState({ ...mediaRef.current, audio: track.enabled });
  }, [setMediaState]);

  const toggleVideo = useCallback(() => {
    const track = localStreamRef.current?.getVideoTracks()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    setMediaState({ ...mediaRef.current, video: track.enabled });
  }, [setMediaState]);

  /** Swap the video everyone receives, without renegotiating where possible. */
  const sendVideo = useCallback((track: MediaStreamTrack | null) => {
    peersRef.current.forEach(({ pc }) => {
      const sender = pc
        .getTransceivers()
        .find((t) => t.receiver.track.kind === "video")?.sender;
      if (!sender) return;
      if (sender.track || !track) {
        sender.replaceTrack(track);
      } else {
        // This person joined without a camera: the video line was receive
        // only, so it has to be renegotiated to start sending.
        pc.addTrack(track, new MediaStream([track]));
      }
    });
  }, []);

  const stopScreenShare = useCallback(() => {
    const screen = screenTrackRef.current;
    if (!screen) return;
    screenTrackRef.current = null;
    screen.stop();
    sendVideo(localStreamRef.current?.getVideoTracks()[0] ?? null);
    setMediaState({ ...mediaRef.current, screen: false });
  }, [sendVideo, setMediaState]);

  const startScreenShare = useCallback(async () => {
    if (screenTrackRef.current) return;
    try {
      const display = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const track = display.getVideoTracks()[0];
      screenTrackRef.current = track;
      // The browser's own "Stop sharing" bar ends the track.
      track.onended = () => stopScreenShare();
      sendVideo(track);
      setMediaState({ ...mediaRef.current, screen: true });
      return track;
    } catch {
      // Cancelled in the browser's picker: nothing to do.
      return undefined;
    }
  }, [sendVideo, setMediaState, stopScreenShare]);

  // Leaving the page leaves the room.
  useEffect(
    () => () => {
      socketRef.current?.emit("classRoom:leave");
      socketRef.current?.disconnect();
      socketRef.current = null;
      peersRef.current.forEach((p) => p.pc.close());
      peersRef.current.clear();
      screenTrackRef.current?.stop();
    },
    [],
  );

  return {
    status,
    error,
    peers,
    media,
    screenTrack: screenTrackRef.current,
    join,
    leave,
    endClass,
    toggleAudio,
    toggleVideo,
    startScreenShare,
    stopScreenShare,
  };
}
