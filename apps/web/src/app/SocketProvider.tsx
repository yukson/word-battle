// apps/web/src/app/SocketProvider.tsx

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { createAppSocket, type AppClientSocket } from "../lib/socket";

export type ConnectionStatus = "connecting" | "connected" | "disconnected" | "error";

interface SocketContextValue {
  socket: AppClientSocket;
  status: ConnectionStatus;
  lastError: string | null;
}

const SocketContext = createContext<SocketContextValue | null>(null);

interface Props {
  serverUrl: string;
  children: ReactNode;
}

/** 앱 전체가 하나의 소켓 연결을 공유하도록 제공한다. */
export function SocketProvider({ serverUrl, children }: Props) {
  const [socket] = useState(() => createAppSocket(serverUrl));
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const [lastError, setLastError] = useState<string | null>(null);

  useEffect(() => {
    const onConnect = (): void => {
      setStatus("connected");
      setLastError(null);
    };
    const onDisconnect = (reason: string): void => {
      setStatus("disconnected");
      // 서버가 먼저 끊은 경우 socket.io는 자동으로 재연결하지 않으므로 직접 다시 연결한다.
      if (reason === "io server disconnect") {
        socket.connect();
      }
    };
    const onConnectError = (err: Error): void => {
      setStatus("error");
      setLastError(err.message || "서버에 연결할 수 없습니다.");
    };

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("connect_error", onConnectError);

    if (socket.connected) {
      setStatus("connected");
    } else {
      socket.connect();
    }

    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("connect_error", onConnectError);
      socket.disconnect();
    };
  }, [socket]);

  return (
    <SocketContext.Provider value={{ socket, status, lastError }}>{children}</SocketContext.Provider>
  );
}

export function useSocket(): SocketContextValue {
  const value = useContext(SocketContext);
  if (!value) {
    throw new Error("useSocket 은 SocketProvider 안에서만 사용할 수 있습니다.");
  }
  return value;
}
