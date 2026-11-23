// apps/server/src/__tests__/game.socket.test.ts

import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { io as createClient, type Socket } from "socket.io-client";
import type { GameView, Result, RoomEntryResult, RoomSnapshot } from "@word-battle/shared";
import { createGameServer, type GameServer } from "../app";
import { loadConfig } from "../config/env";
import { InMemoryDictionary } from "../infra/dictionary/InMemoryDictionary";
import { createLogger } from "../infra/logger";

/** 실제 소켓으로 한 판을 빠르게 돌리기 위해 단계 시간을 짧게 줄인다. */
const TIMING = { letterMs: 150, wordMs: 600, resultMs: 150, hintAfterMs: 300 };

let server: GameServer;
let baseUrl = "";
const openClients: Player[] = [];

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

class Player {
  readonly socket: Socket;
  readonly games: GameView[] = [];
  readonly rooms: RoomSnapshot[] = [];

  constructor() {
    this.socket = createClient(baseUrl, { forceNew: true, transports: ["websocket"] });
    this.socket.on("game:state", (game: GameView) => this.games.push(game));
    this.socket.on("room:state", (room: RoomSnapshot) => this.rooms.push(room));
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

  latest(): GameView | undefined {
    return this.games[this.games.length - 1];
  }

  async gameWhere(predicate: (game: GameView) => boolean, timeoutMs = 3000): Promise<GameView> {
    const startedAt = Date.now();
    while (Date.now() - startedAt < timeoutMs) {
      const found = [...this.games].reverse().find(predicate);
      if (found) return found;
      await sleep(10);
    }
    throw new Error("기다리던 game:state 를 받지 못했습니다.");
  }
}

function unwrap<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(`요청 실패: ${result.error.code} ${result.error.message}`);
  return result.data;
}

/** 방 생성 → 입장 → 준비까지 마친 두 플레이어 */
async function readyPair(targetScore = 3): Promise<{ host: Player; guest: Player }> {
  const host = await new Player().connected();
  const guest = await new Player().connected();
  const created = unwrap(
    await host.request<RoomEntryResult>("room:create", { nickname: "방장", mode: "EN", targetScore }),
  );
  unwrap(await guest.request<RoomEntryResult>("room:join", { roomCode: created.room.roomCode, nickname: "손님" }));
  unwrap(await guest.request<RoomSnapshot>("player:ready", { ready: true }));
  return { host, guest };
}

beforeAll(async () => {
  const config = loadConfig({ NODE_ENV: "test", PORT: "0", LOG_LEVEL: "silent" });
  server = createGameServer(config, createLogger(config), {
    timing: TIMING,
    dictionary: new InMemoryDictionary({ en: ["BOOK", "BANK", "BACK"], ko: ["김밥"] }),
  });
  baseUrl = `http://localhost:${await server.start()}`;
});

afterEach(() => {
  while (openClients.length > 0) {
    openClients.pop()?.socket.close();
  }
});

afterAll(async () => {
  await server.stop();
});

describe("게임 진행 (소켓)", () => {
  it("게스트는 게임을 시작할 수 없다", async () => {
    const { guest } = await readyPair();
    const result = await guest.request<GameView>("game:start", {});
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("NOT_ALLOWED");
  });

  it("한 라운드: 글자 비공개 → 동시 공개 → 먼저 맞힌 사람 1점 → 다음 라운드 역할 교대", async () => {
    const { host, guest } = await readyPair();

    const started = unwrap(await host.request<GameView>("game:start", {}));
    expect(started.phase).toBe("LETTER_INPUT");
    const guestStart = await guest.gameWhere((g) => g.gameId === started.gameId);
    expect(guestStart.myRole).toBe("BACK");
    const ids = { gameId: started.gameId, roundId: started.roundId };

    unwrap(await host.request<GameView>("round:letter-submit", { ...ids, letter: "b" }));
    const guestSeesHost = await guest.gameWhere((g) => g.opponentLetterSubmitted);
    expect(guestSeesHost.letters).toBeNull();
    expect(JSON.stringify(guestSeesHost)).not.toContain('"B"');

    unwrap(await guest.request<GameView>("round:letter-submit", { ...ids, letter: "K" }));
    const revealed = await guest.gameWhere((g) => g.phase === "WORD_INPUT");
    expect(revealed.letters).toMatchObject({ front: "B", back: "K" });
    await host.gameWhere((g) => g.phase === "WORD_INPUT");

    // 오답은 제출한 사람에게만 오류로 돌아가고, 상대에게는 시도 횟수만 보인다.
    const wrong = await host.request<GameView>("round:word-submit", { ...ids, word: "BOAT" });
    expect(wrong.ok).toBe(false);
    if (!wrong.ok) expect(wrong.error.code).toBe("WORD_LETTER_MISMATCH");
    await guest.gameWhere((g) => g.opponentAttempts === 1);

    // 거의 동시에 제출해도 승자는 한 명이다.
    const [fromGuest, fromHost] = await Promise.all([
      guest.request<GameView>("round:word-submit", { ...ids, word: "book" }),
      host.request<GameView>("round:word-submit", { ...ids, word: "bank" }),
    ]);
    const winners = [fromGuest, fromHost].filter((r) => r.ok);
    expect(winners).toHaveLength(1);

    const result = await host.gameWhere((g) => g.phase === "ROUND_RESULT");
    expect(result.lastResult?.outcome).toBe("WIN");
    expect(Object.values(result.scores).sort()).toEqual([0, 1]);

    const round2 = await host.gameWhere((g) => g.roundNumber === 2);
    expect(round2.myRole).toBe("BACK");
    expect(round2.phase).toBe("LETTER_INPUT");
  });

  it("아무도 맞히지 못하면 무승부로 넘어간다", async () => {
    const { host, guest } = await readyPair();
    const started = unwrap(await host.request<GameView>("game:start", {}));
    const ids = { gameId: started.gameId, roundId: started.roundId };
    unwrap(await host.request<GameView>("round:letter-submit", { ...ids, letter: "B" }));
    unwrap(await guest.request<GameView>("round:letter-submit", { ...ids, letter: "K" }));

    const draw = await guest.gameWhere((g) => g.phase === "ROUND_RESULT");
    expect(draw.lastResult?.outcome).toBe("DRAW");
    expect(draw.consecutiveDraws).toBe(1);
  });

  it("게임 중 게스트가 나가면 방장의 승리로 게임이 끝난다", async () => {
    const { host, guest } = await readyPair();
    unwrap(await host.request<GameView>("game:start", {}));
    unwrap(await guest.request("room:leave", {}));

    const ended = await host.gameWhere((g) => g.phase === "FINISHED");
    expect(ended.final?.reason).toBe("OPPONENT_LEFT");
    expect(ended.final?.winnerPlayerId).toBe(host.games[0]?.frontPlayerId);
    const latestRoom = host.rooms[host.rooms.length - 1];
    expect(latestRoom?.status).toBe("WAITING");
    expect(latestRoom?.players).toHaveLength(1);
  });

  it("게임 중 방장이 나가면 게스트가 승리 결과를 먼저 받고, 그 다음 방이 닫힌다", async () => {
    const { host, guest } = await readyPair();
    unwrap(await host.request<GameView>("game:start", {}));
    const closed: string[] = [];
    guest.socket.on("room:closed", () => closed.push(`closed-after-${guest.games.length}`));
    unwrap(await host.request("room:leave", {}));

    const ended = await guest.gameWhere((g) => g.phase === "FINISHED");
    expect(ended.final?.reason).toBe("OPPONENT_LEFT");
    expect(ended.final?.winnerPlayerId).toBe(ended.backPlayerId);
    await sleep(50);
    expect(closed).toHaveLength(1);
    expect(guest.games.indexOf(ended)).toBeLessThan(Number(closed[0]?.split("-")[2]));
  });

  it("잘못된 제출 형식은 INVALID_PAYLOAD 로 거부한다", async () => {
    const { host } = await readyPair();
    unwrap(await host.request<GameView>("game:start", {}));
    const result = await host.request<GameView>("round:letter-submit", { letter: "B" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("INVALID_PAYLOAD");
  });
});
