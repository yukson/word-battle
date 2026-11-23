// apps/server/src/app.ts

import { createServer, type Server as HttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import { RECONNECT_WAIT_MS } from "@word-battle/shared";
import { ConnectionService } from "./application/ConnectionService";
import { DEFAULT_TIMING, GameService, type GameTiming } from "./application/GameService";
import { RoomService } from "./application/RoomService";
import type { AppConfig } from "./config/env";
import type { Dictionary } from "./domain/dictionary/Dictionary";
import { cryptoRandom, systemScheduler, type RandomSource } from "./infra/clock";
import { loadDictionary } from "./infra/dictionary/loadDictionary";
import { cryptoIdGenerator } from "./infra/ids";
import type { Logger } from "./infra/logger";
import { InMemoryRoomStore } from "./infra/store/InMemoryRoomStore";
import { createHttpApp } from "./transport/http/createHttpApp";
import { attachHandlers, createSocketServer } from "./transport/socket/createSocketServer";
import { createPublisher, createRoomCloser, type CloseRoom, type Publish } from "./transport/socket/publish";
import type { AppServer } from "./transport/socket/types";

export interface GameServer {
  httpServer: HttpServer;
  io: AppServer;
  rooms: RoomService;
  games: GameService;
  connections: ConnectionService;
  /** 서버를 시작하고 실제로 열린 포트를 반환한다. (PORT=0이면 임의 포트) */
  start: () => Promise<number>;
  /** 모든 소켓 연결과 HTTP 서버를 닫는다. */
  stop: () => Promise<void>;
}

/** 테스트에서 시간·사전·난수를 바꿔 끼우기 위한 선택 사항 */
export interface GameServerOptions {
  timing?: Partial<GameTiming>;
  dictionary?: Dictionary;
  random?: RandomSource;
  /** 끊긴 플레이어를 기다리는 시간 (기본 30초) */
  reconnectWaitMs?: number;
}

/** HTTP + Socket.IO 서버를 조립한다. 테스트에서도 그대로 재사용한다. */
export function createGameServer(config: AppConfig, log: Logger, options: GameServerOptions = {}): GameServer {
  const store = new InMemoryRoomStore();
  const rooms = new RoomService(store, cryptoIdGenerator);

  // 발행기는 Socket.IO 서버가 만들어진 뒤 연결한다.
  let publish: Publish = () => undefined;
  const games = new GameService({
    store,
    dictionary: options.dictionary ?? loadDictionary(config, log),
    scheduler: systemScheduler,
    random: options.random ?? cryptoRandom,
    ids: cryptoIdGenerator,
    timing: { ...DEFAULT_TIMING, ...options.timing },
    onChange: (roomCode) => publish(roomCode),
    reportError: (err, context) => log.error({ err }, context),
  });

  let closeRoom: CloseRoom = () => undefined;
  const connections = new ConnectionService({
    store,
    rooms,
    games,
    scheduler: systemScheduler,
    waitMs: options.reconnectWaitMs ?? RECONNECT_WAIT_MS,
    effects: {
      publish: (roomCode) => publish(roomCode),
      closeRoom: (roomCode, reason) => closeRoom(roomCode, reason),
    },
  });

  const app = createHttpApp(config, log);
  const httpServer = createServer(app);
  const io = createSocketServer(httpServer, config, log);
  publish = createPublisher(io, rooms, games);
  closeRoom = createRoomCloser(io);
  attachHandlers({ io, rooms, games, connections, publish, closeRoom, log });

  const start = (): Promise<number> =>
    new Promise<number>((resolve, reject) => {
      const onError = (err: Error): void => reject(err);
      httpServer.once("error", onError);
      httpServer.listen(config.port, () => {
        httpServer.off("error", onError);
        const address = httpServer.address() as AddressInfo | null;
        resolve(address ? address.port : config.port);
      });
    });

  const stop = (): Promise<void> =>
    new Promise<void>((resolve, reject) => {
      connections.dispose();
      // io.close()는 연결된 소켓을 끊고 내부 HTTP 서버까지 닫는다.
      io.close((err) => {
        if (err && (err as NodeJS.ErrnoException).code !== "ERR_SERVER_NOT_RUNNING") {
          reject(err);
          return;
        }
        resolve();
      });
    });

  return { httpServer, io, rooms, games, connections, start, stop };
}
