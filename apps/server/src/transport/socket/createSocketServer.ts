// apps/server/src/transport/socket/createSocketServer.ts

import type { Server as HttpServer } from "node:http";
import { Server } from "socket.io";
import { EVENTS } from "@word-battle/shared";
import type { ConnectionService } from "../../application/ConnectionService";
import type { GameService } from "../../application/GameService";
import type { RoomService } from "../../application/RoomService";
import type { AppConfig } from "../../config/env";
import type { Logger } from "../../infra/logger";
import { registerGameHandlers } from "./handlers/gameHandlers";
import { registerRoomHandlers } from "./handlers/roomHandlers";
import { registerSessionHandlers } from "./handlers/sessionHandlers";
import { registerSystemHandlers } from "./handlers/systemHandlers";
import { PlayerSockets } from "./PlayerSockets";
import type { CloseRoom, Publish } from "./publish";
import type { AppServer } from "./types";

/** 끊김 감지: 10초마다 확인하고 5초 안에 응답이 없으면 끊긴 것으로 본다 (최대 약 15초). */
const PING_INTERVAL_MS = 10_000;
const PING_TIMEOUT_MS = 5_000;

/** Socket.IO 서버를 만든다. 연결 단위 핸들러는 attachHandlers 로 붙인다. */
export function createSocketServer(httpServer: HttpServer, config: AppConfig, log: Logger): AppServer {
  const io: AppServer = new Server(httpServer, {
    cors: { origin: config.clientOrigins, methods: ["GET", "POST"] },
    // 이 게임의 메시지는 매우 작으므로 비정상적으로 큰 요청은 차단한다.
    maxHttpBufferSize: 16 * 1024,
    pingInterval: PING_INTERVAL_MS,
    pingTimeout: PING_TIMEOUT_MS,
  });

  io.engine.on("connection_error", (err: { code?: number; message?: string }) => {
    log.warn({ code: err.code, message: err.message }, "소켓 연결 실패");
  });

  return io;
}

interface HandlerDeps {
  io: AppServer;
  rooms: RoomService;
  games: GameService;
  connections: ConnectionService;
  publish: Publish;
  closeRoom: CloseRoom;
  log: Logger;
}

/** 새 연결마다 시스템·재접속·방·게임 핸들러를 등록한다. */
export function attachHandlers({ io, rooms, games, connections, publish, closeRoom, log }: HandlerDeps): void {
  const playerSockets = new PlayerSockets();

  io.on("connection", (socket) => {
    log.info({ socketId: socket.id }, "소켓 연결됨");

    socket.emit(EVENTS.SYSTEM_WELCOME, { serverTime: Date.now() });
    registerSystemHandlers(socket, log);
    registerSessionHandlers({ socket, rooms, games, connections, playerSockets, log });
    registerRoomHandlers({ socket, rooms, games, connections, playerSockets, publish, closeRoom, log });
    registerGameHandlers({ socket, rooms, games, log });

    socket.on("disconnect", (reason) => {
      log.info({ socketId: socket.id, reason }, "소켓 연결 종료");
    });
  });
}
