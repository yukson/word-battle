// apps/server/src/transport/socket/types.ts

import type { Server, Socket } from "socket.io";
import type {
  ClientToServerEvents,
  InterServerEvents,
  ServerToClientEvents,
} from "@word-battle/shared";

/** 소켓에 연결된 플레이어 세션. 서버가 방 입장 시점에 기록하며 클라이언트가 보낸 값은 쓰지 않는다. */
export interface PlayerSession {
  roomCode: string;
  playerId: string;
}

export interface ServerSocketData {
  session?: PlayerSession;
}

export type AppServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  ServerSocketData
>;

export type AppSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  ServerSocketData
>;
