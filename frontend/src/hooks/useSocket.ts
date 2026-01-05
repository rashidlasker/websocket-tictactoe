"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { io, Socket } from "socket.io-client";
import {
  ServerToClientEvents,
  ClientToServerEvents,
} from "../../../shared/socket";

const BACKEND_URL =
  process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:5000";

export function useSocket() {
  const socketRef = useRef<Socket<
    ServerToClientEvents,
    ClientToServerEvents
  > | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [socketId, setSocketId] = useState<string | undefined>(undefined);

  useEffect(() => {
    const socket = io(BACKEND_URL);
    socketRef.current = socket;

    socket.on("connect", () => {
      setIsConnected(true);
      setSocketId(socket.id);
    });

    socket.on("disconnect", () => {
      setIsConnected(false);
      setSocketId(undefined);
    });

    return () => {
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, []);

  const emit = useCallback(
    <K extends keyof ClientToServerEvents>(
      event: K,
      ...args: Parameters<ClientToServerEvents[K]>
    ) => {
      if (socketRef.current) {
        socketRef.current.emit(event, ...args);
      }
    },
    []
  );

  const on = useCallback(
    <K extends keyof ServerToClientEvents>(
      event: K,
      handler: ServerToClientEvents[K]
    ) => {
      if (socketRef.current) {
        socketRef.current.on(event, handler as any);
      }
    },
    []
  );

  const off = useCallback(
    <K extends keyof ServerToClientEvents>(
      event: K,
      handler?: ServerToClientEvents[K]
    ) => {
      if (socketRef.current) {
        if (handler) {
          socketRef.current.off(event, handler as any);
        } else {
          socketRef.current.off(event);
        }
      }
    },
    []
  );

  return {
    socket: socketRef.current,
    isConnected,
    socketId,
    emit,
    on,
    off,
  };
}
