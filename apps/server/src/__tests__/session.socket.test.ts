// apps/server/src/__tests__/session.socket.test.ts

import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { io as createClient, type Socket } from "socket.io-client";
import type { GameView, Result, ResumeResult, RoomEntryResult, RoomSnapshot } from "@word-battle/shared";
import { createGameServer, type GameServer } from "../app";
import { loadConfig } from "../config/env";
import { InMemoryDictionary } from "../infra/dictionary/InMemoryDictionary";
import { createLogger } from "../infra/logger";

const RECONNECT_WAIT_MS = 400;

let server: GameServer;
let baseUrl = "";
const openClients: Client[] = [];
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

class Client {
  readonly socket: Socket;
  readonly rooms: RoomSnapshot[] = [];
  readonly games: GameView[] = [];
  replaced = false;

  constructor() {
    this.socket = createClient(baseUrl, { forceNew: true, transports: ["websocket"], reconnection: false });
    this.socket.on("room:state", (room: RoomSnapshot) => this.rooms.push(room));
    this.socket.on("game:state", (game: GameView) => this.games.push(game));
    this.socket.on("session:replaced", () => {
      this.replaced = true;
    });
    openClients.push(this);
  }

  async connected(): Promise<this> {
    if (this.socket.connected) return this;
    await new Promise<void>((resolve, reject) => {
      this.socket.once("connect", () => resolve());
      this.socket.once("connect_error", reject);
    });
    return this;
  }

  async request<T>(event: string, payload: unknown): Promise<Result<T>> {
    return (await this.socket.timeout(2000).emitWithAck(event, payload)) as Result<T>;
  }

  async until<T>(pick: () => T | undefined, timeoutMs = 2000): Promise<T> {
    const startedAt = Date.now();
    while (Date.now() - startedAt < timeoutMs) {
      const value = pick();
      if (value !== undefined) return value;
      await sleep(10);
    }
    throw new Error("기다리던 상태를 받지 못했습니다.");
  }
}

function unwrap<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(`요청 실패: ${result.error.code} ${result.error.message}`);
  return result.data;
}

async function pair(): Promise<{ host: Client; guest: Client; hostEntry: RoomEntryResult; guestEntry: RoomEntryResult }> {
  const host = await new Client().connected();
  const guest = await new Client().connected();
  const hostEntry = unwrap(await host.request<RoomEntryResult>("room:create", { nickname: "방장", mode: "EN" }));
  const guestEntry = unwrap(
    await guest.request<RoomEntryResult>("room:join", { roomCode: hostEntry.room.roomCode, nickname: "손님" }),
  );
  unwrap(await guest.request("player:ready", { ready: true }));
  return { host, guest, hostEntry, guestEntry };
}

function resumePayload(entry: RoomEntryResult) {
  return { roomCode: entry.room.roomCode, playerId: entry.playerId, reconnectToken: entry.reconnectToken };
}

beforeAll(async () => {
  const config = loadConfig({ NODE_ENV: "test", PORT: "0", LOG_LEVEL: "silent" });
  server = createGameServer(config, createLogger(config), {
    reconnectWaitMs: RECONNECT_WAIT_MS,
    dictionary: new InMemoryDictionary({ en: ["BOOK"], ko: ["김밥"] }),
  });
  baseUrl = `http://localhost:${await server.start()}`;
});

afterEach(() => {
  while (openClients.length > 0) openClients.pop()?.socket.close();
});

afterAll(async () => {
  await server.stop();
});

describe("재접속 (소켓)", () => {
  it("새로고침(소켓 재생성) 후 토큰으로 같은 자리와 게임 상태를 되찾는다", async () => {
    const { host, guest, guestEntry } = await pair();
    const started = unwrap(await host.request<GameView>("game:start", {}));
    unwrap(await guest.request<GameView>("round:letter-submit", { gameId: started.gameId, roundId: started.roundId, letter: "K" }));

    guest.socket.close();
    await host.until(() => host.games.find((g) => g.paused?.waitingForPlayerIds.length === 1));

    const refreshed = await new Client().connected();
    const resumed = unwrap(await refreshed.request<ResumeResult>("session:resume", resumePayload(guestEntry)));
    expect(resumed.playerId).toBe(guestEntry.playerId);
    expect(resumed.room.players.every((p) => p.connected)).toBe(true);
    expect(resumed.game?.myLetter).toBe("K");
    expect(resumed.game?.paused).toBeNull();

    // 방장도 재개된 상태를 받는다.
    await host.until(() => {
      const latest = host.games[host.games.length - 1];
      return latest && latest.paused === null && latest.phaseEndsAt !== null ? latest : undefined;
    });
  });

  it("잘못된 토큰은 SESSION_INVALID", async () => {
    const { guestEntry } = await pair();
    const stranger = await new Client().connected();
    const result = await stranger.request<ResumeResult>("session:resume", { ...resumePayload(guestEntry), reconnectToken: "nope" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("SESSION_INVALID");
  });

  it("같은 자리로 다른 탭이 재접속하면 이전 탭은 밀려난다", async () => {
    const { guest, guestEntry } = await pair();
    const secondTab = await new Client().connected();
    unwrap(await secondTab.request<ResumeResult>("session:resume", resumePayload(guestEntry)));
    await guest.until(() => (guest.replaced ? true : undefined));
    await guest.until(() => (guest.socket.connected ? undefined : true));
  });

  it("밀려난 이전 탭의 끊김 때문에 자리가 '연결 끊김'이 되지 않는다", async () => {
    const { host, guestEntry } = await pair();
    const secondTab = await new Client().connected();
    unwrap(await secondTab.request<ResumeResult>("session:resume", resumePayload(guestEntry)));
    await sleep(RECONNECT_WAIT_MS + 100);
    const latest = host.rooms[host.rooms.length - 1];
    expect(latest?.players).toHaveLength(2);
    expect(latest?.players.every((p) => p.connected)).toBe(true);
  });

  it("게임 중 게스트가 시간 안에 돌아오지 않으면 방장이 이긴다", async () => {
    const { host, guest } = await pair();
    unwrap(await host.request<GameView>("game:start", {}));
    guest.socket.close();

    const finished = await host.until(() => host.games.find((g) => g.phase === "FINISHED"), RECONNECT_WAIT_MS + 1500);
    expect(finished.final?.reason).toBe("OPPONENT_DISCONNECTED");
    expect(finished.final?.winnerPlayerId).toBe(finished.frontPlayerId);
  });
});
